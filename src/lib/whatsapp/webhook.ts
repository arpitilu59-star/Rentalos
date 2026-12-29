import {readShortcut,learnPrompt} from "./read-shortcuts.server";
import {onboardingReply} from "../pg-owner";
import {paymentReport} from "./tenant-payment";
import {actionConfirmation} from "./partner-intents";
/**
 * Meta WhatsApp webhook handlers (GET verify + POST events).
 * Design rules:
 *  - Verify X-Hub-Signature-256 when the app secret is set; refuse unsigned
 *    traffic when live credentials are configured (fail closed).
 *  - Always answer 200 to well-formed signed deliveries, even if one message
 *    fails internally — otherwise Meta retries the whole batch forever.
 *  - Each message/status is isolated in its own try/catch.
 *  - Inbound messages are idempotent on provider message id (Meta retries).
 */
import { detectIntent, type Intent } from "./intents";
import { sendTextMessage,sendMeterPhoto,markIncomingRead } from "./meta-client";
import { verifyMetaSignature } from "./signature";
import { getAdmin } from "./db";

export type MetaMessage = {
  button?:{payload?:string;text?:string};
  id: string;
  from: string;
  timestamp?:string;
  location?: {latitude?:number;longitude?:number};
  type: string;
  text?: { body?: string };
  context?: { id?: string; forwarded?: boolean; frequently_forwarded?: boolean };
  interactive?: { type?: string; button_reply?: { id?: string } };
};
export type MetaStatus = {
  biz_opaque_callback_data?:string;
  id: string;
  status: string;
  errors?: { code?: number; title?: string; message?: string }[];
};
export type MetaChange = {
  value?: {
    metadata?: { phone_number_id?: string };
    messages?: MetaMessage[];
    statuses?: MetaStatus[];
  };
};
export type MetaPayload = { object?: string; entry?: { id?:string; changes?: MetaChange[] }[] };

const MAX_BODY_BYTES = 512 * 1024;
const text = (s: string, status: number) =>
  new Response(s, { status, headers: { "content-type": "text/plain" } });

export function handleWebhookVerify(url: URL): Response {
  const expected = process.env.META_WHATSAPP_VERIFY_TOKEN;
  if (!expected) {
    console.error("[whatsapp] webhook verify refused: META_WHATSAPP_VERIFY_TOKEN not set");
    return text("Webhook not configured", 500);
  }
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token === expected && challenge) return text(challenge, 200);
  return text("Forbidden", 403);
}

export async function handleWebhookEvent(request: Request): Promise<Response> {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return text("Payload too large", 413);

  const secret = process.env.META_APP_SECRET;
  const senderId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  if (!secret || !senderId) return text("Webhook not configured", 503);
  if (!(await verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret)))
    return text("Invalid signature", 401);

  let payload: MetaPayload;
  try {
    payload = JSON.parse(raw) as MetaPayload;
  } catch {
    return text("ignored", 200); // malformed — retrying won't help
  }
  if (payload?.object !== "whatsapp_business_account") return text("ignored", 200);

  const waba=process.env.META_WHATSAPP_WABA_ID;
  if (process.env.VERCEL_ENV==="production" && !waba) return text("Missing business account",503);
  let pgRetry=false;
  for (const entry of payload.entry ?? []) {
    if (waba && entry.id!==waba) continue;
    for (const change of entry.changes ?? []) {
      const source=change.value?.metadata?.phone_number_id;
      if (!source || (source!==senderId && source!==process.env.META_OTP_PHONE_NUMBER_ID)) continue;
      if (!change.value)continue;
      for (const msg of change.value?.messages ?? []) {
        try {
          if (source !== senderId || !msg?.id || !/^[1-9]\d{7,14}$/.test(msg.from)) continue;
          await handleIncomingMessage(msg, true);
          // Acknowledge processing, even if the reply itself was deduplicated.
          // Receipt failures must never cause a command to run again.
          await markIncomingRead(msg.id);
        } catch (e) {
          if(e instanceof Error && (e.message==="Login confirmation temporarily unavailable"||e.message==="PG delivery unavailable"||e.message==="Tenant access unavailable"))pgRetry=true;
          console.error("[whatsapp] inbound message failed:", e instanceof Error ? e.message : e);
        }
      }
      for (const st of change.value?.statuses ?? []) {
        try {
          if(source===senderId&&process.env.RENTALOS_PG_INVITES_ENABLED==="true"){
            if(!st.biz_opaque_callback_data || st.biz_opaque_callback_data.startsWith("access:"))
              await (await import("./tenant-access.server")).tenantAccessStatus(st.id,st.status,st.biz_opaque_callback_data);
            if(!st.biz_opaque_callback_data?.startsWith("access:")) await (await import("../pg-invites.server")).pgStatus(st.id,st.status,st.biz_opaque_callback_data);
          }
          await handleStatusUpdate(st);
        } catch (e) {
          if(e instanceof Error && (e.message==="PG delivery unavailable"||e.message==="Tenant access unavailable"))pgRetry=true;
          console.error("[whatsapp] status update failed:", e instanceof Error ? e.message : e);
        }
      }
    }
  }
  return pgRetry?text("Retry delivery",503):text("ok", 200);
}

const STATUS_MAP: Record<string, string> = {
  sent: "sent",
  delivered: "delivered",
  read: "read",
  failed: "failed",
};

export async function handleStatusUpdate(st: MetaStatus): Promise<void> {
  const mapped = STATUS_MAP[st.status];
  if (!st.id || !mapped) return;
  const supabaseAdmin = await getAdmin();
  const err = st.errors?.[0];
  const { error } = await supabaseAdmin
    .from("whatsapp_messages")
    .update({
      status: mapped,
      failure_reason:
        mapped === "failed"
          ? "Meta status " + (err?.code ?? "unavailable")
          : null,
      updated_at: new Date().toISOString(),
    })
    .eq("provider_message_id", st.id)
    .eq("direction", "outbound");
  if (error) throw new Error("Could not process status");
}

const HELP_TEXT =
  "Rentalos here. You can ask:\n• When is my rent due?\n• What is my rent?\n• Payment status\n• Maintenance status\n• Dashboard link";

export async function handleIncomingMessage(msg: MetaMessage, trusted = false): Promise<void> {
  if (!trusted || !msg?.id || !msg.from) return;
  const supabaseAdmin = await getAdmin();
  if (!/^[1-9]\d{7,14}$/.test(msg.from)) return;
  const phone = "+" + msg.from;
  const body = msg.type === "text" ? (msg.text?.body?.replace(/[\u200b\u200e\u200f\ufeff]/g,"").trim() ?? "") : "";
  const authReply = msg.type==="interactive" && msg.interactive?.type==="button_reply" ? msg.interactive.button_reply?.id??"" : "";
  if (body.startsWith("I am signing in to RentalOS ") || body.startsWith("I am signing up for RentalOS ") || authReply.startsWith("wa-login:")) {
    if(msg.context?.forwarded || msg.context?.frequently_forwarded)return;
    const { confirmReverseMessage } = await import("./reverse-login.server");
    await confirmReverseMessage(phone, body, msg.timestamp,authReply);
    return;
  }
  let pgStop=false;
  if(process.env.RENTALOS_PG_INVITES_ENABLED==="true"){
    const stage=await (await import("../pg-invites.server")).pgInbound(phone,msg.button?.payload||msg.button?.text||body,msg.id);
    if(stage)await (await import("./tenant-access.server")).stopTenantAccess(phone);
    if(stage==="wrong")return;
    pgStop=stage==="stop";
  }
  const replyTo = async (message:string, userId?:string, image?:string) => {
    const sent = image ? await sendMeterPhoto(phone,image,message) : await sendTextMessage(phone,message);
    if(!sent.ok||!sent.mocked){
      const {error}=await supabaseAdmin.from("whatsapp_messages").insert({
        user_id:userId??null,direction:"outbound",event_type:"chat:reply",attempts:1,
        provider_message_id:sent.ok?sent.id:null,status:sent.ok?"sent":"failed",
        failure_reason:sent.ok?null:"Service reply rejected or unavailable",
      });
      if(error && error.code!=="23505")console.warn("[whatsapp] delivery trace not saved");
    }
    return sent;
  };
  const sentAt=/^\d{10}$/.test(msg.timestamp??"")? new Date(Number(msg.timestamp)*1000).toISOString():undefined;
  const button = msg.type === "interactive" && msg.interactive?.type === "button_reply"
    ? msg.interactive.button_reply?.id ?? "" : "";
  if (trusted && (body.startsWith("Link my own RentalOS account: ") || button.startsWith("rentalos:"))) {
    const { handlePairing } = await import("./pairing.server");
    if (await handlePairing(phone, body, button, sentAt)) return;
    await replyTo("Please send the complete link message from Connect WhatsApp without editing it.");return;
  }

  const start=/^(?:start|start chat|chat start karo|chalu karo|शुरू करो|चैट शुरू करें)[.! ।]*$/iu.test(body);
  const needsHuman=/^(?:human|support|helpdesk|customer (?:care|support)|talk to (?:a )?(?:person|human|agent)|support se baat (?:karni hai|karao)|सहायता|ग्राहक सेवा)[.!? ।]*$/iu.test(body);
  const humanHelp = "RentalOS support · " + siteUrl() + "/contact\nEmail support@rentalos.in · +91 9252199283. Never share a password, PIN or code.";
  if (start && sentAt){
    const {data:outcome,error}=await supabaseAdmin.rpc("wa_start_from_chat",{_phone:phone,_sent:sentAt,_message:msg.id});
    if(error)throw Error("Could not start secure chat");
    if(outcome==="duplicate")return;
    if(outcome==="landlord"||outcome==="tenant"){
      await replyTo(outcome==="landlord"?
        "Partner chat chalu hai. ‘Room 204 ka kitna baaki hai?’, ‘Khali rooms dikhao’ ya ‘Is mahine kitna collection hua?’ likhein. STOP se pause karein.":
        "Tenant chat chalu hai. ‘Mera kitna baaki hai?’, ‘Payment status’ ya ‘Jaipur mein 7000 tak PG dikhao’ likhein. STOP se pause karein.");
      return;
    }
    if(outcome!=="none"){
      await replyTo("Please tap Link my number on the correct preview, then send START. For help, contact support@rentalos.in.");return;
    }
  }
  const { data: link, error: linkErr } = await supabaseAdmin
    .from("whatsapp_links")
    .select("user_id,verified,opted_in,chat_role,chat_started_at,chat_context,context_at,read_shortcuts")
    .eq("phone_e164", phone)
    .maybeSingle();
  if (linkErr) throw new Error(`link lookup: ${linkErr.message}`);
  const pgGuide=trusted ? onboardingReply(body):undefined;
  // Public onboarding only, never look up a lease or execute a command by number.
  if (!link?.verified) {
    if (pgStop || !body || (link && !start && !pgGuide)) return;
    const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
      direction: "inbound", event_type: "inbound:onboarding", provider_message_id: msg.id, status: "received",
    });
    if (error?.code==="23505") return;
    if (error) throw Error("Onboarding unavailable");
    if (needsHuman) { await replyTo(humanHelp); return; }
    if (pgGuide) { await replyTo(pgGuide);return; }
    if(start) {
      await replyTo("Link pending hai. Aap jis WhatsApp se message bhej rahe hain uske last digits "+phone.slice(-2)+" hain. App mein isi personal number se Connect WhatsApp karein, prepared message bhejein, phir START likhein. Link 10 minute tak valid hai.");
      return;
    }
    const tenant=/tenant|kirayedar|किरायेदार/i.test(body);
    const partner=/partner|landlord|owner|मालिक/i.test(body);
    const greeting=/[\u0900-\u097f]/.test(body)
      ? "नमस्ते! किरायेदार या मकान मालिक? सही ऐप में साइन इन करें। प्रोफ़ाइल में WhatsApp जोड़ें। अपना नंबर डालें और इसी चैट में पुष्टि के बाद START भेजें। कोड या पासवर्ड साझा न करें।"
      : "Welcome to RentalOS! In RentalOS open Profile, or in Partner open Settings → Profile. Tap Connect WhatsApp using your number ending in "+phone.slice(-2)+". Send the prepared message here, check the role and reply START within 10 minutes. Never share your password or code.";
    await replyTo([greeting,!partner&&"Tenant "+siteUrl()+"/downloads/tenant.apk",!tenant&&"Partner "+siteUrl()+"/downloads/landlord.apk","Support · support@rentalos.in"].filter(Boolean).join("\n"));
    return;
  }

  // Idempotency: Meta redelivers; the unique index rejects the second insert.
  const intent: Intent = msg.type === "text" ? detectIntent(msg.text?.body ?? "") : "UNKNOWN";
  const { error: logErr } = await supabaseAdmin.from("whatsapp_messages").insert({
    user_id: link.user_id,
    direction: "inbound",
    event_type: `inbound:${msg.type === "text" ? intent : "unsupported_type"}`,
    provider_message_id: msg.id,
    status: "received",
  });
  if (logErr) {
    if (logErr.code === "23505") return; // duplicate delivery
    throw new Error(`inbound log: ${logErr.message}`);
  }

  const uid=link.user_id;
  const setLink=async(patch:Record<string,unknown>)=>{
    const {error}=await supabaseAdmin.from("whatsapp_links")
      .update({...patch,last_inbound_at:new Date().toISOString()})
      .eq("user_id",uid).eq("phone_e164",phone).eq("verified",true);
    if(error)throw Error("Could not update chat access");
  };
  if (pgStop || /^(stop|band karo|बंद करो)[.! ]*$/iu.test(body)) {
    await setLink({chat_started_at:null,opted_in:false});
    await replyTo("Chat and notifications are paused. Send START to resume chat.",uid);
    return;
  }
  if (needsHuman) { await replyTo(humanHelp,uid); return; }
  if(pgGuide) {await setLink({});await replyTo(pgGuide,uid);return;}
  if (!start && !link.chat_started_at) return;
  const {chatRoles}=await import("./profile-link.server");
  const roles=await chatRoles(uid,phone);
  const selected=/^(?:switch to )?(tenant|partner|landlord|मालिक|किरायेदार)$/iu.exec(body)?.[1];
  const role=selected ? (/tenant|किरायेदार/iu.test(selected)?"tenant":"landlord") : link.chat_role;
  if (!role||!roles.includes(role)){
    await replyTo("Please connect this role in the correct signed RentalOS app first. For recovery, send HUMAN.",uid);
    return;
  }
  if(start||selected){
    await setLink({chat_role:role,chat_context:null,context_at:null,chat_started_at:new Date().toISOString()});
    await replyTo((role==="landlord"?"Partner chat ready. Try ‘204 ka kitna baaki hai?’, ‘Khali rooms dikhao’ or ‘Is mahine kitna collection hua?’":"Tenant chat ready. Try ‘Mera kitna baaki hai?’, ‘Jaipur mein 7000 tak PG dikhao’ or ‘Payment status’.")+
      (roles.length>1?" Send Tenant or Partner to switch roles.":"")+" Send HUMAN for support or STOP to pause. Alerts are optional in Profile.",uid);
    return;
  }
  const previousTenant = role==="landlord" && link.chat_context?.kind==="tenant_lookup" &&
    link.context_at && Date.now()-Date.parse(link.context_at)<600000
    ? link.chat_context.tenant : undefined;
  const shortcut=role==="landlord"&&body?readShortcut(uid,body,link.read_shortcuts,link.chat_context,link.context_at):undefined;
  if (shortcut?.reset) {
    await setLink({chat_context:null,context_at:null,read_shortcuts:[]});
    await replyTo("Aapke saved shortcuts hata diye.",uid);return;
  }
  if(shortcut?.expired){await replyTo("Pehle apna sawaal dobara likhein. Phir 10 minute ke andar option chunein.",uid);return;}
  await setLink({
    ...(previousTenant||link.chat_context?.kind==="teach"?{chat_context:null,context_at:null}:{}),
    ...(shortcut?.updated?{read_shortcuts:shortcut.updated}:{})
  });
  const pdf=/^(?:pdf|bill pdf)\s+#?([a-f0-9]{8})[.! ]*$/i.exec(body);
  if(pdf && roles.includes("tenant")){
    const {sendRequestedBill}=await import("./bill-delivery.server");
    const result=await sendRequestedBill(uid,phone,pdf[1].toLowerCase());
    if(!result.accepted) await replyTo(result.message,uid);
    return;
  }
  if (/^(?:hi|hello|hey|help|menu|namaste|kya kya kar sakte ho|how (?:does this work|can you help)|मदद|नमस्ते|क्या कर सकते हो)[.!? ।]*$/iu.test(body)) {
    const examples = role === "landlord"
      ? "Partner · Try these messages\n• Khali rooms dikhao\n• Room 204 ka kitna baaki hai?\n• Room 204 ka bill banao"
      : "Tenant · Try these messages\n• Mera kitna baaki hai?\n• Payment status\n• Maintenance status";
    await replyTo(examples + (roles.length>1 ? "\nSend Partner or Tenant to switch." : "") +
      "\nHUMAN for support · STOP to pause.",uid);
    return;
  }
  let teach:string|undefined;
  let focusTenant: string | undefined;
  let reply: string;
  let image: string | undefined;
  let actionId: string | undefined;
  if (msg.type==="location" && role==="landlord" && typeof msg.location?.latitude==="number" && typeof msg.location?.longitude==="number"){
    const {pgDraft}=await import("./marketplace.server");
    reply=await pgDraft(uid,"",{lat:msg.location.latitude,lng:msg.location.longitude})??"Start a PG listing draft first. Shared pins are not live GPS verification.";
  } else if (msg.type !== "text") {
    reply = "This attachment has not been saved. Use the secure upload in RentalOS. Never share identity documents in chat.";
  } else {
    try {
      const owner = role==="landlord";
      const {moneyQuestion,roomSearch}=await import("./conversation.server");
      const {tenantBooking,visibilityChange,pgDraft}=await import("./marketplace.server");
      const marketplace=owner?(await visibilityChange(uid,body) ?? await pgDraft(uid,body)):await tenantBooking(uid,phone,body);
      const search=!owner && !marketplace ? await roomSearch(uid,body):null;
      const balance=marketplace || search ? null:await moneyQuestion(link,body);
      if (marketplace || balance || search) reply=marketplace||balance||search!;
      else if (owner || paymentReport(body) || actionConfirmation(body)) {
        const { partnerChat } = await import("./partner-chat.server");
        const result = await partnerChat(link.user_id, phone, msg.id, shortcut?.query??body, msg.context?.id, !owner, previousTenant);
        focusTenant = result.focusTenant;
        reply = result.text;
        if (owner && result.unknownQuestion && shortcut?.key) {teach=shortcut.key;reply=learnPrompt;}
        if(shortcut?.updated)reply="Yaad rakh liya.\n"+reply;
        actionId = result.actionId;
        image = result.image;
      } else reply = await resolveIntent(intent, link.user_id,true);
    } catch (e) {
      console.error("[whatsapp] intent resolution failed:", e instanceof Error ? e.message : e);
      reply =
        "Sorry, I couldn't fetch that right now. Please try again or open your Rentalos dashboard.";
    }
  }
  const sent = await replyTo(reply,uid,image);
  if(teach && sent.ok && !sent.mocked)await setLink({chat_context:{kind:"teach",hash:teach},context_at:new Date().toISOString()});
  if (focusTenant && sent.ok && role==="landlord") {
    await setLink({chat_context:{kind:"tenant_lookup",tenant:focusTenant},context_at:new Date().toISOString()});
  }
  if (actionId && sent.ok && !sent.mocked) {
    const { error } = await supabaseAdmin
      .from("partner_chat_actions")
      .update({ reply_to: sent.id })
      .eq("id", actionId)
      .eq("user_id", link.user_id);
    if (error) console.warn("[whatsapp] confirmation reply reference could not be saved");
  }
  if (!sent.ok) console.error("[whatsapp] reply failed:", sent.error);
}

const siteUrl = () => (process.env.SITE_URL || "https://www.rentalos.in").replace(/\/$/, "");
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

export async function resolveIntent(intent: Intent, userId: string, tenantOnly = false): Promise<string> {
  if (intent === "HELP") return HELP_TEXT;
  if (intent === "OPEN_DASHBOARD") return `Open your dashboard: ${siteUrl()}/login`;
  if (intent === "UNKNOWN") return `I didn't understand that. ${HELP_TEXT}`;

  const supabaseAdmin = await getAdmin();

  // Tenant scope: only tenants linked to THIS user. Landlord scope: owner_id = user.
  const { data: tenants, error: tErr } = await supabaseAdmin
    .from("tenants")
    .select("id, room_id, rent_share")
    .eq("tenant_user_id", userId)
    .eq("active", true);
  if (tErr) throw new Error(tErr.message);
  const tenantIds = (tenants ?? []).map((t) => t.id);
  const isTenant = tenantIds.length > 0;
  if (tenantOnly && !isTenant) return "You have no active tenancy linked to your profile.";

  if (intent === "GET_RENT_DUE_DATE" || intent === "GET_CURRENT_RENT") {
    if (isTenant) {
      const { data: bills, error } = await supabaseAdmin
        .from("bills")
        .select("due_date, total_amount, amount_paid")
        .eq("archived",false)
        .in("tenant_id", tenantIds)
        .in("status",["pending","partial","overdue"])
        .order("due_date", { ascending: true })
        .limit(1);
      if (error) throw new Error(error.message);
      const b = bills?.[0];
      if (b) return `Your next bill of ${inr(Math.max(0, Number(b.total_amount) - Number(b.amount_paid ?? 0)))} is due on ${b.due_date}.`;
      const t = tenants![0];
      let rent = t.rent_share != null ? Number(t.rent_share) : null;
      if (rent == null) {
        const { data: room } = await supabaseAdmin
          .from("rooms")
          .select("rent_amount")
          .eq("id", t.room_id)
          .maybeSingle();
        rent = room?.rent_amount != null ? Number(room.rent_amount) : null;
      }
      return rent != null
        ? `No pending bill right now. Your monthly rent is ${inr(rent)}.`
        : "No pending bill right now.";
    }
    const { data: bills, error } = await supabaseAdmin
      .from("bills")
      .select("id, rooms!inner(owner_id)")
      .eq("rooms.owner_id", userId)
      .eq("archived", false)
      .in("status", ["pending","partial","overdue"]);
    if (error) throw new Error(error.message);
    return `You have ${bills?.length ?? 0} pending bill(s) across your rooms.`;
  }

  if (intent === "GET_PAYMENT_STATUS") {
    const q = supabaseAdmin
      .from("bills")
      .select("status, total_amount, due_date")
      .eq("archived", false)
      .order("due_date", { ascending: false })
      .limit(1);
    const { data, error } = isTenant
      ? await q.in("tenant_id", tenantIds)
      : await q.eq("owner_id", userId);
    if (error) throw new Error(error.message);
    const b = data?.[0];
    return b
      ? `Latest bill (due ${b.due_date}, ${inr(Number(b.total_amount))}) is ${b.status}.`
      : "No bills found yet.";
  }

  if (intent === "GET_MAINTENANCE_STATUS") {
    const q = supabaseAdmin
      .from("maintenance_tickets")
      .select("title, status")
      .neq("status", "closed")
      .order("created_at", { ascending: false })
      .limit(3);
    const { data, error } = isTenant
      ? await q.in("tenant_id", tenantIds)
      : await q.eq("owner_id", userId);
    if (error) throw new Error(error.message);
    if (!data?.length) return "You have no open maintenance requests.";
    return "Open requests:\n" + data.map((d) => `• ${d.title} — ${d.status}`).join("\n");
  }
  return `I didn't understand that. ${HELP_TEXT}`;
}
