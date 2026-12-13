import { randomUUID } from "node:crypto";
import { getAdmin } from "./whatsapp/db";
import { readSmallJson, sameSiteRequest } from "./request-safety.server";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
const reply = (message: string, status: number, code = "unexpected_failure") =>
  Response.json({ error_code: code, msg: message }, { status, headers });
const invalid = () => reply(
  "Check your email and password. After five incorrect attempts in five hours, use the email reset link or try again later.",
  400, "invalid_credentials",
);

export async function handlePasswordSignin(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply("Use POST.", 405);
  if (!sameSiteRequest(request)) return reply("Use the RentalOS sign-in page.", 403);
  let body;
  try {
    body = await readSmallJson(request, 16384) as { email?: string; password?: string; gotrue_meta_security?: { captcha_token?: string } };
  } catch { return reply("Invalid sign-in request.", 400); }
  if (!body || typeof body.email !== "string" || body.email.length > 320 ||
      typeof body.password !== "string" || !body.password.length) return invalid();

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return reply("Sign-in temporarily unavailable.", 503);
  const attemptId = randomUUID();
  try {
    const admin = await getAdmin();
    const email = body.email.trim();
    const reservation = await admin.rpc("reserve_password_attempt", { account_email: email, attempt_id: attemptId });
    if (reservation.error) return reply("Sign-in temporarily unavailable.", 503);
    if (reservation.data !== true) return invalid();
    let result: Response;
    let data;
    try {
      result = await fetch(new URL("/auth/v1/token?grant_type=password", url), {
        method: "POST", headers: { apikey: key, "content-type": "application/json" },
        body: JSON.stringify({ email, password: body.password,
          gotrue_meta_security: { captcha_token: body.gotrue_meta_security?.captcha_token } }),
        signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store",
      });
      data = await result.json();
      if (!data || typeof data !== "object") throw new Error("Unexpected auth response");
    } catch {
      await admin.rpc("release_password_attempt", { attempt_id: attemptId });
      return reply("Sign-in temporarily unavailable.", 503);
    }
    if (data.error_code === "invalid_credentials" || (!result.ok && data.msg === "Invalid login credentials")) return invalid();
    const completed = await admin.rpc("release_password_attempt", { attempt_id: attemptId });
    if (completed.error) return reply("Sign-in temporarily unavailable.", 503);
    return Response.json(data, { status: result.status, headers });
  } catch { return reply("Sign-in temporarily unavailable.", 503); }
}

