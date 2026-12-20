import { createHash, randomUUID } from "node:crypto";
import { getAdmin } from "./db";
import { isMetaConfigured, sendPairingQuestion, sendTextMessage } from "./meta-client";

const id = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const invitation = new RegExp("^Link my own RentalOS account: (" + id + ")$");
const decision = new RegExp("^rentalos:(link|cancel):(" + id + "):(" + id + ")$");

export function chatURL() {
  const digits = process.env.META_WHATSAPP_CHAT_NUMBER || "";
  return isMetaConfigured() && process.env.META_APP_SECRET && /^[1-9]\d{7,14}$/.test(digits)
    ? "https://wa.me/" + digits : null;
}

// This is only for signed-in profiles. Never log a user in from a chat message.
export async function startChatPairing(userId: string, value: unknown) {
  const base = chatURL();
  if (!base) throw new Error("WhatsApp chat is not available yet.");
  const input = typeof value === "string" ? value.trim().replace(/[\s()-]/g, "") : "";
  const phone = /^[6-9]\d{9}$/.test(input) ? "+91" + input : input;
  if (!/^\+[1-9]\d{7,14}$/.test(phone) || base.endsWith("/" + phone.slice(1)))
    throw new Error("Enter your own WhatsApp number with country code.");
  const db = await getAdmin();
  const { data: existing, error: lookupError } = await db.from("whatsapp_links")
    .select("verified").eq("user_id", userId).maybeSingle();
  if (lookupError || existing?.verified) throw new Error("Refresh WhatsApp settings and check your linked number.");
  const challenge = randomUUID();
  // Non-hex sentinel cannot be confirmed through the six-digit OTP endpoint.
  const { data, error } = await db.rpc("start_whatsapp_profile_challenge", {
    _user: userId, _phone: phone, _id: challenge, _hash: "awaiting-chat",
  });
  if (error) throw new Error("Could not prepare the WhatsApp connection.");
  if (!data) throw new Error("Wait a minute before trying again. Limit of five requests per hour.");
  return { url: base + "?text=" + encodeURIComponent("Link my own RentalOS account: " + challenge) };
}

function digest(nonce: string) {
  return "chat:" + createHash("sha256").update(nonce).digest("hex");
}

// Called only after checking the raw Meta signature and sender phone ID.
// User, number, expiry and one-time state must match at every transition.
export async function handlePairing(phone: string, text: string, button: string) {
  const request = invitation.exec(text);
  const reply = decision.exec(button);
  if (!request && !reply) return false;
  if (!chatURL()) return true;
  const challenge = request?.[1] ?? reply![2];
  const db = await getAdmin();
  const { data: row, error } = await db.from("whatsapp_profile_challenges")
    .select("user_id,code_hash").eq("challenge_id", challenge).eq("phone", phone)
    .gt("sent_at", new Date(Date.now() - 600_000).toISOString()).lt("attempts", 5).maybeSingle();
  if (error) throw new Error("Chat confirmation unavailable.");
  if (!row?.code_hash) return true;
  const replace = async (expected: string, next: string | null) => {
    const { data, error } = await db.from("whatsapp_profile_challenges")
      .update({ code_hash: next }).eq("user_id", row.user_id).eq("phone", phone)
      .eq("challenge_id", challenge).eq("code_hash", expected).select("user_id").maybeSingle();
    if (error) throw new Error("Could not update confirmation.");
    return !!data;
  };
  if (request) {
    if (row.code_hash !== "awaiting-chat") return true;
    const nonce = randomUUID();
    const hash = digest(nonce);
    if (!await replace("awaiting-chat", hash)) return true;
    const result = await sendPairingQuestion(phone, challenge, nonce);
    if (!result.ok || result.mocked) await replace(hash, "awaiting-chat");
    return true;
  }
  const hash = digest(reply![3]);
  if (hash !== row.code_hash) return true;
  if (reply![1] === "cancel") {
    if (await replace(hash, null)) await sendTextMessage(phone, "Link cancelled. No changes made.");
    return true;
  }
  const { data: result, error: confirmError } = await db.rpc("confirm_whatsapp_profile_challenge", {
    _user: row.user_id, _id: challenge, _hash: hash,
  });
  if (confirmError) throw new Error("Could not confirm this connection.");
  if (result === "verified")
    await sendTextMessage(phone, "Number verified. Send START to enable RentalOS commands and updates. Send STOP at any time to turn them off.");
  if (result === "claimed")
    await sendTextMessage(phone, "This number is already linked. Sign in to your original RentalOS profile to manage it.");
  return true;
}
