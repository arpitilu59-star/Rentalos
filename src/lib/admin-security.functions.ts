import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  generateSecret as otpGenSecret,
  generateURI as otpGenURI,
  verify as otpVerify,
} from "otplib";

async function totpVerify(token: string, secret: string): Promise<boolean> {
  const r = await otpVerify({ secret, token, epochTolerance: 30 });
  return r.valid;
}

const generateSecret = (_opts?: { length?: number }) => otpGenSecret();
const generateURI = (opts: { issuer: string; label: string; secret: string }) =>
  otpGenURI({ issuer: opts.issuer, label: opts.label, secret: opts.secret });

const LOCKOUT_WINDOW_MIN = 15;
const LOCKOUT_THRESHOLD = 5;

function getIp(): string | null {
  const xf = getRequestHeader("x-forwarded-for");
  return (xf?.split(",")[0]?.trim() ?? getRequestHeader("x-real-ip") ?? null) || null;
}

async function geolocate(
  ip: string | null,
): Promise<{ city: string | null; country: string | null }> {
  if (!ip || ip === "127.0.0.1" || ip.startsWith("::")) return { city: null, country: null };
  try {
    const r = await fetch(`https://ipapi.co/${ip}/json/`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return { city: null, country: null };
    const j = (await r.json()) as { city?: string; country_name?: string };
    return { city: j.city ?? null, country: j.country_name ?? null };
  } catch {
    return { city: null, country: null };
  }
}

/** Check whether an email is currently locked out from admin login. */
export const checkAdminLockout = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email: z.string().email().max(255) }).parse(d))
  .handler(async ({ data }) => {
    const since = new Date(Date.now() - LOCKOUT_WINDOW_MIN * 60_000).toISOString();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("admin_login_events")
      .select("success,created_at")
      .eq("email", data.email)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20);
    const events = (rows ?? []) as Array<{ success: boolean; created_at: string }>;
    // Count failures since last success
    let fails = 0;
    let lastFailAt: string | null = null;
    for (const ev of events) {
      if (ev.success) break;
      fails++;
      if (!lastFailAt) lastFailAt = ev.created_at;
    }
    const locked = fails >= LOCKOUT_THRESHOLD;
    let retry = 0;
    if (locked && lastFailAt) {
      const unlockAt = new Date(lastFailAt).getTime() + LOCKOUT_WINDOW_MIN * 60_000;
      retry = Math.max(0, Math.ceil((unlockAt - Date.now()) / 1000));
    }
    return { locked, fails, retry_in_seconds: retry };
  });

/** Record admin login with IP geolocation. Public (logs failures too). */
export const recordAdminLoginGeo = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        email: z.string().email().max(255),
        success: z.boolean(),
        device_fingerprint: z.string().max(256).optional(),
        reason: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const ip = getIp();
    const ua = getRequestHeader("user-agent") ?? null;
    const geo = await geolocate(ip);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_login_events").insert({
      email: data.email,
      success: data.success,
      ip_address: ip,
      user_agent: ua,
      device_fingerprint: data.device_fingerprint ?? null,
      city: geo.city,
      country: geo.country,
      location: [geo.city, geo.country].filter(Boolean).join(", ") || null,
      reason: data.reason ?? null,
    });
    return { ok: true };
  });

export const adminLoginStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("status") }),
        z.object({ action: z.literal("send") }),
        z.object({ action: z.literal("email"), code: z.string().regex(/^\d{6}$/) }),
        z.object({ action: z.literal("totp"), code: z.string().regex(/^\d{6}$/) }),
      ])
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { adminChallenge } = await import("./admin-session.server");
    return adminChallenge(context, data.action, "code" in data ? data.code : "");
  });

async function securityClient(ctx: {
  userId: string;
  claims: { session_id?: unknown; email?: unknown };
}) {
  const { adminChallenge } = await import("./admin-session.server");
  const state = await adminChallenge(ctx, "status");
  if (state.state !== "verified") throw Error("Admin verification required.");
  return (await import("./whatsapp/db")).getAdmin();
}
/** Returns security settings for current admin (totp_enabled). */
export const getMySecurity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const supabase = await securityClient(context);
    const { data } = await supabase
      .from("admin_security")
      .select("totp_enabled,totp_verified_at")
      .eq("user_id", userId)
      .maybeSingle();
    return (
      (data as { totp_enabled: boolean; totp_verified_at: string | null } | null) ?? {
        totp_enabled: false,
        totp_verified_at: null,
      }
    );
  });

/** Begin TOTP enrollment: returns secret + otpauth URL. Not yet enabled. */
export const beginTotpEnrollment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const supabase = await securityClient(context);
    const { data: prof } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", userId)
      .maybeSingle();
    const email = (prof as { email?: string } | null)?.email ?? "admin";
    const secret = generateSecret({ length: 20 });
    const otpauth = generateURI({ issuer: "PG Smart Bill Admin", label: email, secret });

    const current = await supabase
      .from("admin_security")
      .select("totp_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (current.error || current.data?.totp_enabled)
      throw Error("Disable the current authenticator first.");
    await supabase
      .from("admin_security")
      .upsert(
        {
          user_id: userId,
          totp_secret: secret,
          totp_enabled: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      )
      .throwOnError();
    return { otpauth, secret };
  });

/** Confirm TOTP enrollment by verifying a code from the authenticator app. */
export const confirmTotpEnrollment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().regex(/^\d{6}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = await securityClient(context);
    const { data: row } = await supabase
      .from("admin_security")
      .select("totp_secret")
      .eq("user_id", userId)
      .maybeSingle();
    const secret = (row as { totp_secret?: string } | null)?.totp_secret;
    if (!secret) throw new Error("Start enrollment first.");
    if (!(await totpVerify(data.code, secret))) throw new Error("Invalid code.");
    await supabase
      .from("admin_security")
      .update({
        totp_enabled: true,
        totp_verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .throwOnError();
    return { ok: true };
  });

/** Disable TOTP after confirming the current code. */
export const disableTotp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().regex(/^\d{6}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const supabase = await securityClient(context);
    const { data: row } = await supabase
      .from("admin_security")
      .select("totp_secret,totp_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    const r = row as { totp_secret?: string; totp_enabled?: boolean } | null;
    if (!r?.totp_enabled || !r.totp_secret) throw new Error("TOTP not enabled.");
    if (!(await totpVerify(data.code, r.totp_secret))) throw new Error("Invalid code.");
    await supabase
      .from("admin_security")
      .update({
        totp_enabled: false,
        totp_secret: null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .throwOnError();
    return { ok: true };
  });
