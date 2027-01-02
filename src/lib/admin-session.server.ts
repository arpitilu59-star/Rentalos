import { randomInt } from "node:crypto";
import { verify } from "otplib";
import { getAdmin } from "./whatsapp/db";
import { privateHash } from "./request-safety.server";

type Login = { userId: string; claims: { session_id?: unknown; email?: unknown } };
export async function adminChallenge(
  ctx: Login,
  action: "status" | "send" | "email" | "totp",
  code = "",
) {
  const uid = ctx.userId,
    sid = ctx.claims.session_id;
  if (typeof sid !== "string") throw Error("Login again.");
  const db = await getAdmin();
  async function gate(op: string, hash: string | null = null, valid = false) {
    const result = await db.rpc("admin_login_gate", {
      _uid: uid,
      _sid: sid,
      _op: op,
      _hash: hash,
      _valid: valid,
    });
    if (result.error || typeof result.data !== "string")
      throw Error("Cannot verify this session. Login again.");
    if (result.data === "limited")
      throw Error("Wait one minute before resending. Maximum five emails per hour.");
    if (result.data === "locked") throw Error("Too many attempts. Start a new login.");
    if (result.data === "invalid") throw Error("Incorrect code. Use the latest code.");
    if (result.data === "expired") throw Error("Code expired. Start a new login.");
    return result.data;
  }
  const state = await gate("status");
  if (state === "denied" || state === "verified") return { state, sent_to: "" };
  const user = (await db.auth.admin.getUserById(uid)).data.user;
  if (!user?.email_confirmed_at || !user.email || user.email !== ctx.claims.email)
    throw Error("Login again with your verified address.");
  const email = user.email,
    sent_to = email.replace(/(.).+(@.+)/, "$1***$2");
  if (action === "status") return { state, sent_to };
  const digest = (digits: string) => privateHash("admin-email", sid + ":" + uid + ":" + digits);
  if (action === "send") {
    const digits = String(randomInt(1000000)).padStart(6, "0");
    const proof = digest(digits);
    if ((await gate("send", proof)) !== "send") throw Error("Check your current login step.");
    const { sendSecurityMail } = await import("./account-care.server");
    await sendSecurityMail(email, digits);
    if ((await gate("delivered", proof)) !== "email") throw Error("Request a new code.");
    return { state: "email", sent_to };
  }
  if (action === "email" && state === "email")
    return { state: await gate("email", digest(code)), sent_to };
  if (action === "totp" && state === "totp") {
    const { data, error } = await db
      .from("admin_security")
      .select("totp_secret")
      .eq("user_id", uid)
      .eq("totp_enabled", true)
      .single();
    if (error || !data?.totp_secret) throw Error("Could not check Authenticator.");
    const { valid } = await verify({ token: code, secret: data.totp_secret, epochTolerance: 30 });
    return {
      state: await gate("totp", privateHash("admin-totp", uid + ":" + code), valid),
      sent_to,
    };
  }
  throw Error("Complete the current login step first.");
}
