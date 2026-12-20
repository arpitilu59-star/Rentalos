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
import { sendTextMessage,sendMeterPhoto } from "./meta-client";
import { verifyMetaSignature } from "./signature";
import { getAdmin } from "./db";

export type MetaMessage = {
  id: string;
  from: string;
  type: string;
  text?: { body?: string };
  context?: { id?: string };
  interactive?: { type?: string; button_reply?: { id?: string } };
};
export type MetaStatus = {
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
export type MetaPayload = { object?: string; entry?: { changes?: MetaChange[] }[] };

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

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.value?.metadata?.phone_number_id !== senderId) continue;
      for (const msg of change.value?.messages ?? []) {
        try {
          await handleIncomingMessage(msg, true);
        } catch (e) {
          console.error("[whatsapp] inbound message failed:", e instanceof Error ? e.message : e);
        }
      }
      for (const st of change.value?.statuses ?? []) {
        try {
          await handleStatusUpdate(st);
        } catch (e) {
          console.error("[whatsapp] status update failed:", e instanceof Error ? e.message : e);
        }
      }
    }
  }
  return text("ok", 200);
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
          ? (err?.message ?? err?.title ?? "delivery failed").slice(0, 300)
          : null,
      updated_at: new Date().toISOString(),
    })
    .eq("provider_message_id", st.id)
    .eq("direction", "outbound");
  if (error) throw new Error(error.message);
}

const HELP_TEXT =
  "Rentalos here. You can ask:\n• When is my rent due?\n• What is my rent?\n• Payment status\n• Maintenance status\n• Dashboard link";

export async function handleIncomingMessage(msg: MetaMessage, trusted = false): Promise<void> {
  if (!trusted || !msg?.id || !msg.from) return;
  const supabaseAdmin = await getAdmin();
  if (!/^[1-9]\d{7,14}$/.test(msg.from)) return;
  const phone = "+" + msg.from;
  const body = msg.type === "text" ? (msg.text?.body?.trim() ?? "") : "";
  const button = msg.type === "interactive" && msg.interactive?.type === "button_reply"
    ? msg.interactive.button_reply?.id ?? "" : "";
  if (trusted && (body.startsWith("Link my own RentalOS account: ") || button.startsWith("rentalos:"))) {
    const { handlePairing } = await import("./pairing.server");
    if (await handlePairing(phone, body, button)) return;
  }

  const { data: link, error: linkErr } = await supabaseAdmin
    .from("whatsapp_links")
    .select("user_id, verified, opted_in")
    .eq("phone_e164", phone)
    .maybeSingle();
  if (linkErr) throw new Error(`link lookup: ${linkErr.message}`);
  // Public onboarding only, never look up a lease or execute a command by number.
  if (!link?.verified) {
    if (!trusted || link || !/^(hi+|hello|hey|start|help|namaste|नमस्ते|हेलो|मदद)[.! ]*$/iu.test(body)) return;
    const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
      direction: "inbound", event_type: "inbound:onboarding", provider_message_id: msg.id, status: "received",
    });
    if (error) return;
    const welcome = /[\u0900-\u097f]/.test(body)
      ? "नमस्ते! अपना खाता जोड़ने के लिए RentalOS में साइन इन करें। प्रोफ़ाइल में WhatsApp चुनें। अपना अनुरोध भेजें और इसी चैट में पुष्टि करें। अपना पासवर्ड या कोड किसी से साझा न करें।"
      : "Welcome to RentalOS! Sign in, open WhatsApp in your profile and tap Connect WhatsApp. Send the prepared message, then confirm in this chat. Never share a password or code.";
    await sendTextMessage(phone, welcome + "\n" + siteUrl() + "/login");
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

  if (trusted && /^(start|stop|chalu karo|band karo)$/i.test(body)) {
    const optedIn = /^(start|chalu karo)$/i.test(body);
    const { error } = await supabaseAdmin
      .from("whatsapp_links")
      .update({ opted_in: optedIn })
      .eq("user_id", link.user_id)
      .eq("phone_e164", phone)
      .eq("verified", true);
    if (error) throw new Error("Could not update WhatsApp preference.");
    await sendTextMessage(
      phone,
      optedIn
        ? "RentalOS WhatsApp chalu hai. Help likhkar kaam dekhein. Band karne ke liye STOP likhein."
        : "RentalOS WhatsApp band ho gaya.",
    );
    return;
  }
  if (!link.opted_in) return;

  let reply: string;
  let image: string | undefined;
  let actionId: string | undefined;
  if (msg.type !== "text") {
    reply = "I can only read text messages for now. Send “help” to see what you can ask.";
  } else {
    try {
      const owner =
        trusted &&
        (await (await import("../mobile-landlord.server")).isLandlord(supabaseAdmin, link.user_id));
      const tenantQuestion = /^(?:my |mera |meri |mere |as a tenant |tenant |मेरा |मेरी |मेरे |किरायेदार )/iu.test(body)
        && ["GET_CURRENT_RENT", "GET_RENT_DUE_DATE", "GET_PAYMENT_STATUS", "GET_MAINTENANCE_STATUS"].includes(intent);
      if (owner && tenantQuestion && !paymentReport(body)) {
        reply = await resolveIntent(intent, link.user_id, true);
      } else if (owner || (trusted && (paymentReport(body) || actionConfirmation(body)))) {
        const { partnerChat } = await import("./partner-chat.server");
        const result = await partnerChat(link.user_id, phone, msg.id, body, msg.context?.id, !owner);
        reply = result.text;
        actionId = result.actionId;
        image = result.image;
      } else reply = await resolveIntent(intent, link.user_id);
    } catch (e) {
      console.error("[whatsapp] intent resolution failed:", e instanceof Error ? e.message : e);
      reply =
        "Sorry, I couldn't fetch that right now. Please try again or open your Rentalos dashboard.";
    }
  }
  const sent = image ? await sendMeterPhoto(phone,image,reply) : await sendTextMessage(phone, reply);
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
        .in("status",["pending","partial"])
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
      .in("status", ["pending","partial"]);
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
