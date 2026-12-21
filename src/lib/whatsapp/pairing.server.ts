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
export async function startChatPairing(userId: string, body: Record<string,unknown>) {
  const base = chatURL();
  if (!base) throw new Error("WhatsApp chat is not available yet.");
  const { consumeActivation } = await import("./device.server");
  const { phone,role,key,version } = await consumeActivation(userId,body);
  const db = await getAdmin();
  const challenge = randomUUID();
  const { data, error } = await db.rpc("wa_pair_device_version", {
    _user:userId,_phone:phone,_id:challenge,_role:role,_key:key,_version:version,
  });
  if (error) {
    console.error("[whatsapp] pairing unavailable", error.code);
    throw new Error("Could not prepare your WhatsApp message. Please try again.");
  }
  if (!data) throw new Error("Wait one minute before connecting again. You can request up to five links per hour.");
  return {url:base+"?text="+encodeURIComponent("Link my own RentalOS account: "+challenge)};
}

function digest(nonce: string) {
  return "chat:" + createHash("sha256").update(nonce).digest("hex");
}

// Called only after checking the raw Meta signature and sender phone ID.
// User, number, expiry and one-time state must match at every transition.
export async function handlePairing(phone: string, text: string, button: string, sentAt?:string) {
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
  if (!row?.code_hash) {
    if (request) await sendTextMessage(phone,"Link nahi hua. WhatsApp se aapke number ke last digits "+phone.slice(-2)+" hain. App mein isi personal number se Connect WhatsApp karein aur 10 minute mein naya message bhejein. Doosre number ka link ya expired link kaam nahi karega.");
    return true;
  }
  const replace = async (expected: string, next: string | null) => {
    const { data, error } = await db.from("whatsapp_profile_challenges")
      .update({ code_hash:next,chat_presented_at:next?.startsWith("chat:") ? sentAt ?? new Date().toISOString() : null }).eq("user_id", row.user_id).eq("phone", phone)
      .eq("challenge_id", challenge).eq("code_hash", expected).select("user_id").maybeSingle();
    if (error) throw new Error("Could not update confirmation.");
    return !!data;
  };
  if (request) {
    if (row.code_hash !== "awaiting-chat") return true;
    const nonce = randomUUID();
    const hash = digest(nonce);
    if (!await replace("awaiting-chat", hash)) return true;
    const {data:activation,error:lookupError}=await db.from("wa_mobile_activations").select("role")
      .eq("user_id",row.user_id).eq("challenge_id",challenge).maybeSingle();
    if (lookupError) {
      await replace(hash,"awaiting-chat");
      throw Error("Could not read app activation.");
    }
    if (!activation) {
      await replace(hash,null);
      await sendTextMessage(phone,"Start a new connection from the latest signed RentalOS app.");
      return true;
    }
    const label=(activation.role==="landlord" ? "Partner" : "Tenant")+" · account …"+String(row.user_id).slice(-4);
    const result = await sendPairingQuestion(phone, challenge, nonce,label);
    if (!result.ok || result.mocked) {
      await replace(hash,"awaiting-chat");
      if (!result.ok) await sendTextMessage(phone,"Confirmation could not be delivered. Retry the prepared message, or contact support@rentalos.in.");
    }
    return true;
  }
  const hash = digest(reply![3]);
  if (hash !== row.code_hash) return true;
  if (reply![1] === "cancel") {
    if (await replace(hash, null)) await sendTextMessage(phone, "Link cancelled. No changes made.");
    return true;
  }
  const { data: result, error: confirmError } = await db.rpc("wa_confirm_device", {
    _user: row.user_id, _id: challenge, _hash: hash,
  });
  if (confirmError) throw new Error("Could not confirm this connection.");
  if (result === "verified")
    await sendTextMessage(phone, "Number verified. Send START to enable commands. Notifications are optional in your profile. Send STOP at any time to turn them off.");
  if (result === "claimed")
    await sendTextMessage(phone, "This number is already linked. Sign in to your original RentalOS profile to manage it.");
  return true;
}
