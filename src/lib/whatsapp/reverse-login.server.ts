import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { privateHash, readSmallJson, requestIp, sameSiteRequest } from "../request-safety.server";
import { signupAddressIssue } from "../signup-address";
import { getAdmin } from "./db";
import { chatURL } from "./pairing.server";
import { sendLoginConfirmation, sendTextMessage } from "./meta-client";
const token = z.string().regex(/^[a-f0-9]{64}$/);
const uuid = z.string().uuid();
const bodySchema = z
  .object({
    action: z.enum(["start", "check", "cancel", "verify"]),
    role: z.enum(["tenant", "landlord"]),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
    signup: z.boolean(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    ref: uuid.optional(),
    secret: token.optional(),
    code: z
      .string()
      .regex(/^\d{6,10}$/)
      .optional(),
  })
  .strict();
const newSecret = () => randomBytes(32).toString("hex");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const reply = (state: string, status = 200) => Response.json({ state }, { status, headers });
const label = (role: string) => (role === "tenant" ? "Tenant" : "Partner");
const message = (role: string, ref: string, signup: boolean) =>
  (signup ? "I am signing up for RentalOS " : "I am signing in to RentalOS ") +
  label(role) +
  " on my device. Never forward this message. Ref " +
  ref;
export function reverseReady() {
  return (
    process.env.RENTALOS_REVERSE_LOGIN !== "off" &&
    Boolean(
      chatURL() &&
      process.env.SUPABASE_URL &&
      process.env.SUPABASE_PUBLISHABLE_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      (process.env.VERCEL_ENV !== "production" || process.env.META_WHATSAPP_WABA_ID),
    )
  );
}

// Called exclusively after Meta signature, WABA and business phone checks.
// The public reference never suffices for redemption. A separate confirmation
// is issued to the exact sender and an independent secret stays on the client.
export async function confirmReverseMessage(
  phone: string,
  body: string,
  timestamp?: string,
  button = "",
  messageId = "",
) {
  if (!reverseReady() || !/^\d{10}$/.test(timestamp ?? "")) return;
  const when = Number(timestamp) * 1000,
    now = Date.now();
  if (when > now + 30000 || when < now - 300000) return;
  const number = privateHash("wa-number", phone);
  const db = await getAdmin();
  const fault = () => Error("Login confirmation temporarily unavailable");
  const notify = async (text: string) => {
    if (messageId) {
      const { data, error } = await db.rpc("wa_login_receipt", { _message: hash(messageId) });
      if (error) throw fault();
      if (data !== true) return;
    }
    const result = await sendTextMessage(phone, text);
    if (!result.ok || result.mocked) {
      if (messageId)
        await db.from("wa_login_receipts").delete().eq("message_hash", hash(messageId));
      throw fault();
    }
  };
  const approved = (signup: boolean, repeat: boolean) =>
    (repeat ? "Already approved. " : "Approved. ") +
    "Return to the RentalOS app or browser where you started and tap “I approved” " +
    (signup ? "to get your email code." : "to finish login.") +
    " No need to send another message.";
  async function followUp(ref: string, question?: string) {
    const { data: a, error } = await db
      .from("wa_login_attempts")
      .select("number_hash,confirmed_at,consumed_at,chat_consumed_at,signup,expires_at,question")
      .eq("ref", ref)
      .maybeSingle();
    if (error) throw fault();
    if (!a || a.number_hash !== number)
      return notify(
        "Check your WhatsApp number. Send from the same number you entered in RentalOS. If this was not your request, ignore it.",
      );
    if (question && a.question !== question) return;
    if (a.chat_consumed_at)
      return notify(
        "Already approved and verified. Return to RentalOS to continue. No more messages are needed.",
      );
    if (a.consumed_at || Date.parse(a.expires_at) <= now)
      return notify(
        "Request closed or expired. Return to RentalOS. Start again only if you still need to log in.",
      );
    if (a.confirmed_at) return notify(approved(a.signup, true));
    return notify(
      "Use the approval button above only if you started this request. If the button is missing, start again in RentalOS.",
    );
  }
  if (button) {
    const match = /^wa-login:(yes|no):([0-9a-f-]{36}):([a-f0-9]{64})$/.exec(button);
    if (!match || !uuid.safeParse(match[2]).success) return;
    const { data: updated, error } = await db
      .from("wa_login_attempts")
      .update(
        match[1] === "yes"
          ? {
              confirmed_at: new Date(now).toISOString(),
              expires_at: new Date(now + 600000).toISOString(),
            }
          : { consumed_at: new Date(now).toISOString() },
      )
      .eq("ref", match[2])
      .eq("number_hash", number)
      .eq("question", hash(match[3]))
      .is("confirmed_at", null)
      .is("consumed_at", null)
      .gt("expires_at", new Date(now).toISOString())
      .select("signup")
      .maybeSingle();
    if (error) throw fault();
    if (!updated) return followUp(match[2], hash(match[3]));
    return notify(
      match[1] === "yes"
        ? approved(updated.signup, false)
        : "Cancelled. This request can no longer log you in.",
    );
  }
  const ref = body.slice(-36),
    signup = body.startsWith("I am signing up");
  const role =
    body === message("tenant", ref, signup)
      ? "tenant"
      : body === message("landlord", ref, signup)
        ? "landlord"
        : null;
  if (!role || !uuid.safeParse(ref).success) return;
  const nonce = newSecret();
  const { data, error } = await db
    .from("wa_login_attempts")
    .update({ question: hash(nonce), chat_offered: true })
    .eq("ref", ref)
    .eq("portal", role)
    .eq("signup", signup)
    .eq("number_hash", number)
    .is("question", null)
    .is("confirmed_at", null)
    .is("consumed_at", null)
    .lte("created_at", new Date(when + 30000).toISOString())
    .gt("expires_at", new Date(now).toISOString())
    .select("ref")
    .maybeSingle();
  if (error) throw fault();
  if (!data) return followUp(ref);
  const result = await sendLoginConfirmation(phone, ref, nonce, label(role), signup);
  if (!result.ok || result.mocked) {
    await db
      .from("wa_login_attempts")
      .update({ question: null, chat_offered: false })
      .eq("ref", ref)
      .eq("question", hash(nonce));
    throw fault();
  }
}

// Never sign the shared service client into a user's account.
function freshAuth() {
  return createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth;
}
function signedIn(
  {
    access_token,
    refresh_token,
  }: {
    access_token: string;
    refresh_token: string;
  },
  needsPassword = false,
) {
  return Response.json(
    {
      state: "signedIn",
      ...(needsPassword ? { needsPassword } : {}),
      session: { access_token, refresh_token },
    },
    { headers },
  );
}
export async function handleReverseLogin(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply("invalid", 405);
  if (!sameSiteRequest(request)) return reply("invalid", 403);
  if (!reverseReady()) return reply("unavailable", 503);
  const input = await readSmallJson(request, 4096).catch(() => null);
  // Google Play needs a repeatable sign-in without access to a customer's phone.
  // Never issue a password-only session here for any other account or portal.
  const review = z
    .object({
      action: z.literal("review"),
      role: z.enum(["tenant", "landlord"]),
      email: z.string().trim().toLowerCase().email().max(254),
      password: z.string().min(1).max(512),
    })
    .strict()
    .safeParse(input);
  if (review.success) {
    const denied = () => reply("reviewDenied", 403);
    try {
      const { email, password, role } = review.data;
      const db = await getAdmin();
      const { data: id, error } = await db.rpc("wa_play_reviewer", { _role: role, _email: email });
      if (error || !uuid.safeParse(id).success) return denied();
      const { handlePasswordSignin } = await import("../password-signin.server");
      const response = await handlePasswordSignin(
        new Request(request.url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password }),
        }),
      );
      if (!response.ok) return denied();
      const result = await response.json();
      if (result.user?.id !== id || !result.access_token || !result.refresh_token) return denied();
      return signedIn(result);
    } catch {
      return denied();
    }
  }
  const parsed = bodySchema.safeParse(input);
  if (!parsed.success) return reply("invalid", 400);
  const { action, role, phone, email, code, signup } = parsed.data;
  if (phone.slice(1) === process.env.META_WHATSAPP_CHAT_NUMBER) return reply("invalid", 400);
  if (signup ? !email || signupAddressIssue(email) : !!email) return reply("invalid", 400);
  try {
    const db = await getAdmin();
    const ref = action === "start" ? randomUUID() : parsed.data.ref;
    const secret = action === "start" ? newSecret() : parsed.data.secret;
    if (!ref || !secret) return reply("invalid", 400);
    const args = {
      _ref: ref,
      _portal: role,
      _number: privateHash("wa-number", phone),
      _proof: privateHash("wa-browser", JSON.stringify([ref, secret, role, phone, email, signup])),
    };
    if (action === "start") {
      const { data, error } = await db.rpc("wa_login_start", {
        ...args,
        _source: privateHash("wa-ip", requestIp(request)),
        _signup: signup,
        _email: email ? hash(email) : null,
      });
      if (error) return reply("unavailable", 503);
      if (!data) return reply("limited", 429);
      if (!signup) {
        const available = await db.rpc("wa_login_available", {
          _number: args._number,
          _phone: phone,
          _portal: role,
        });
        if (available.error) return reply("unavailable", 503);
        if (available.data !== true) return reply("notFound", 404);
      }
      return Response.json(
        {
          state: "waiting",
          ref,
          secret,
          url: chatURL() + "?text=" + encodeURIComponent(message(role, ref, signup)),
        },
        { headers },
      );
    }
    if (action === "verify" && (!code || !signup)) return reply("invalid", 400);
    const ticket = signup && action === "check" ? newSecret() : null;
    const step = async (op: string, uid?: string) => {
      const { data, error } = await db.rpc("wa_login_step", {
        ...args,
        _action: op,
        _phone: phone,
        _ticket: ticket ? hash(ticket) : null,
        _uid: uid ?? null,
      });
      if (error) throw Error("Login unavailable");
      return data as string;
    };
    async function connect(uid: string) {
      const { data, error } = await db.rpc("wa_login_connect", {
        ...args,
        _phone: phone,
        _uid: uid,
      });
      return !error && data === true;
    }
    const state = await step(action);
    if (["waiting", "cancelled"].includes(state)) return reply(state);
    if (state === "useEmail") return reply(state, 403);
    if (state === "email" && ticket) return Response.json({ state, ticket }, { headers });
    if (!signup && action === "check" && uuid.safeParse(state).success) {
      const account = (await db.auth.admin.getUserById(state)).data.user;
      if (
        account?.id !== state ||
        !account.email_confirmed_at ||
        !account.email ||
        account.factors?.some((f) => f.status === "verified")
      )
        return reply("useEmail", 403);
      const link = await db.auth.admin.generateLink({ type: "magiclink", email: account.email });
      if (link.error || link.data.user.id !== state || !link.data.properties.hashed_token)
        return reply("useEmail", 403);
      const { data, error } = await freshAuth().verifyOtp({
        token_hash: link.data.properties.hashed_token,
        type: "email",
      });
      if (error || !data.session || data.user?.id !== state) return reply("useEmail", 403);
      if (!(await connect(state))) return reply("useEmail", 403);
      return signedIn(data.session);
    }
    if (action !== "verify" || state !== "verify" || !email || !code) return reply("expired", 410);
    const { data, error } = await freshAuth().verifyOtp({ email, token: code, type: "email" });
    if (
      error ||
      !data.session ||
      !data.user?.email_confirmed_at ||
      data.user.email?.toLowerCase() !== email
    )
      return reply("badCode", 400);
    if (data.user.factors?.some((f) => f.status === "verified")) return reply("useEmail", 403);
    const missing = await db.rpc("wa_password_missing", { _uid: data.user.id });
    if (missing.error) return reply("unavailable", 503);
    if ((await step("finish", data.user.id)) !== "done" || !(await connect(data.user.id)))
      return reply("useEmail", 403);
    return signedIn(data.session, missing.data === true);
  } catch {
    return reply("unavailable", 503);
  }
}
