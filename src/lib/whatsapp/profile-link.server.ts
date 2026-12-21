import { createHash, randomInt, randomUUID } from "node:crypto";
import { chatURL } from "./pairing.server";
import { getAdmin } from "./db";
import { isMetaConfigured, isVerificationConfigured, sendVerificationCode } from "./meta-client";

function digest(userId: string, challenge: string, code: string) {
  return createHash("sha256").update([userId, challenge, code].join(":")).digest("hex");
}

export async function profileLinkStatus(userId: string) {
  const db = await getAdmin();
  const { data, error } = await db.from("whatsapp_links").select("phone_e164,verified,opted_in,chat_role,chat_started_at")
    .eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not load WhatsApp preferences.");
  const activeRoles=data?.verified ? await chatRoles(userId,data.phone_e164):[];
  return { link:data, activeRoles, chatUrl:chatURL(), verificationAvailable:false, liveDelivery:isMetaConfigured() };
}

export async function chatRoles(user:string,phone:string):Promise<string[]> {
  const db=await getAdmin();
  const {data,error}=await db.rpc("wa_access",{_user:user,_phone:phone});
  if(error)throw Error("Could not verify app activation.");
  return (data??[]).map((r:{scope:string})=>r.scope);
}

export async function startProfileLink(userId: string, rawPhone: unknown) {
  if (!isVerificationConfigured()) throw new Error("RentalOS is waiting for its WhatsApp OTP sender to be activated.");
  const input = typeof rawPhone === "string" ? rawPhone.trim().replace(/[\s()-]/g, "") : "";
  const phone = /^[6-9]\d{9}$/.test(input) ? "+91" + input : input;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Enter your mobile number with its country code.");
  const db = await getAdmin();
  const challenge = randomUUID();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const { data, error } = await db.rpc("start_whatsapp_profile_challenge", {
    _user: userId, _phone: phone, _id: challenge, _hash: digest(userId, challenge, code),
  });
  if (error) throw new Error("Could not prepare verification.");
  if (!data) throw new Error("Wait a minute before requesting another code. You can request five per hour.");
  const delivery = await sendVerificationCode(phone, code);
  if (!delivery.ok || delivery.mocked) {
    await db.from("whatsapp_profile_challenges").update({ code_hash: null })
      .eq("user_id", userId).eq("challenge_id", challenge);
    throw new Error("WhatsApp could not send the code. Check your number and try again.");
  }
  return { challenge, phone };
}

export async function confirmProfileLink(userId: string, challenge: unknown, code: unknown) {
  if (typeof challenge !== "string" || !/^[a-f0-9-]{36}$/i.test(challenge)
      || typeof code !== "string" || !/^\d{6}$/.test(code)) throw new Error("Enter the six-digit code.");
  const db = await getAdmin();
  const { data, error } = await db.rpc("confirm_whatsapp_profile_challenge", {
    _user: userId, _id: challenge, _hash: digest(userId, challenge, code),
  });
  if (error) throw new Error("Could not complete verification.");
  if (data === "incorrect") throw new Error("That code is incorrect.");
  if (data === "claimed") throw new Error("This number is verified on another RentalOS account.");
  if (data !== "verified") throw new Error("Request a new code and try again.");
  return { ok: true };
}

export async function setProfileLinkConsent(userId: string, enabled: unknown) {
  if (typeof enabled !== "boolean") throw new Error("Choose a WhatsApp preference.");
  const db = await getAdmin();
  if (enabled) {
    const status=await profileLinkStatus(userId);
    if (!status.activeRoles.length) throw Error("Connect from your signed RentalOS app first.");
  }
  const { data, error } = await db.from("whatsapp_links").update({ opted_in: enabled })
    .eq("user_id", userId).eq("verified", true).select("user_id").maybeSingle();
  if (error || !data) throw new Error("Verify your number before changing this preference.");
  return { ok: true };
}

export async function removeProfileLink(userId: string) {
  const db = await getAdmin();
  const { error } = await db.rpc("unlink_whatsapp_profile",{ _user: userId });
  if (error) throw new Error("Could not unlink the number.");
  return { ok: true };
}
