import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getAdmin } from "./whatsapp/db";
import { readSmallJson, sameSiteRequest } from "./request-safety.server";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");

export async function closeAccount(uid: string, permanent: boolean) {
  const db = await getAdmin();
  if (permanent) {
    const admin = await db.rpc("is_admin", { _uid: uid });
    if (admin.error || admin.data !== false) throw Error("Contact support to close this account.");
    const result = await db.auth.admin.deleteUser(uid);
    if (result.error) throw Error("Could not delete account. Contact support.");
  } else {
    const result = await db.rpc("schedule_closure", { _uid: uid });
    if (result.error || result.data !== true)
      throw Error("Could not schedule deletion. Check your verified email or contact support.");
  }
  return { ok: true };
}

export async function restoreAccount(request: Request) {
  const reply = (ok: boolean, status: number) =>
    Response.json(
      { ok },
      {
        status,
        headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" },
      },
    );
  if (request.method !== "POST" || !sameSiteRequest(request)) return reply(false, 403);
  const input = (await readSmallJson(request, 512).catch(() => null)) as { token?: unknown } | null;
  if (typeof input?.token !== "string" || !/^[a-f0-9]{64}$/.test(input.token))
    return reply(false, 400);
  const db = await getAdmin();
  const { data, error } = await db.rpc("restore_closure", { _digest: digest(input.token) });
  return error ? reply(false, 503) : data === true ? reply(true, 200) : reply(false, 410);
}

export async function accountMail(
  staff: string,
  input: { email: string; kind: "reply" | "recover"; message?: string },
) {
  const { transport, user } = await mailTransport();
  const db = await getAdmin();
  const id = randomUUID();
  const recovery = input.kind === "recover";
  const token = recovery ? randomBytes(32).toString("hex") : null;
  const { data: address, error } = await db.rpc("reserve_account_mail", {
    _staff: staff,
    _email: input.email,
    _kind: input.kind,
    _id: id,
    _digest: token ? digest(token) : null,
  });
  if (error || typeof address !== "string" || address.toLowerCase() !== input.email.toLowerCase())
    throw Error("Check the verified email, recovery window and one-minute sending limit.");
  const text = recovery
    ? "Your RentalOS account is scheduled for deletion. To cancel deletion, open the following page and confirm within 20 minutes and before the 60-day deadline.\n\nhttps://www.rentalos.in/privacy#restore=" +
      token +
      "\n\nThis link is single-use. Never share it. If you did not ask to restore your account, ignore this message."
    : input.message;
  try {
    const sent = await transport.sendMail({
      from: { name: "RentalOS Support", address: user },
      to: { name: "", address },
      subject: recovery
        ? "Confirm your RentalOS account recovery"
        : "Your RentalOS support request",
      text:
        text +
        "\n\nRentalOS Support\nWe never ask for your password, verification codes or login approvals.",
      messageId: "<case-" + id + "@rentalos.in>",
    });
    if (!sent.accepted?.length) throw Error();
  } catch {
    throw Error("Email delivery unconfirmed. Check sent mail before retrying.");
  }
  await db.from("account_support_log").update({ accepted: true }).eq("id", id);
  return { ok: true };
}

async function mailTransport() {
  const {
    SUPPORT_SMTP_HOST: host,
    SUPPORT_SMTP_USER: user,
    SUPPORT_SMTP_PASSWORD: pass,
  } = process.env;
  const port = Number(process.env.SUPPORT_SMTP_PORT || 465);
  if (!host || !user || !pass || ![465, 587].includes(port))
    throw Error("Support email is unavailable.");
  const { default: nodemailer } = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return { transport, user };
}
export async function sendSecurityMail(address: string, code: string) {
  const { transport, user } = await mailTransport();
  try {
    const result = await transport.sendMail({
      from: { name: "RentalOS Security", address: user },
      to: { name: "", address },
      subject: "Verify your RentalOS admin login",
      text:
        "Your RentalOS admin login code is " +
        code +
        ". It expires in 10 minutes. Enter it only on the RentalOS admin page. Never share it. If you did not request this, change your password.",
    });
    if (!result.accepted?.length) throw Error();
  } catch {
    throw Error("Could not send the admin email. Retry in one minute.");
  }
}
