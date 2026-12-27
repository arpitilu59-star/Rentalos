import { DEFAULT_PREFS, inQuietHours, type Prefs } from "../push";
import { getAdmin } from "./db";
import { chatRoles } from "./profile-link.server";
import {
  isMetaConfigured,
  sendBillDocument,
  sendTemplateMessage,
  sendTextMessage,
  type SendResult,
} from "./meta-client";
import { approvedBillTemplate } from "./template-setup.server";

type Kind = "pdf" | "receipt" | "reminder";
type Result = { accepted: boolean; message: string; failed?: boolean };
type Access =
  | { owner: string; ownPhone?: string; automatic?: boolean; expected?: string }
  | { requester: string; phone: string };
const stop = (message: string, failed = false): Result => ({ accepted: false, message, failed });
const disabled =
  "Nothing sent. Ask the tenant to connect WhatsApp in RentalOS Profile, send START and turn on WhatsApp alerts.";
const missing = "No active tenant account is linked to this bill. Check the room assignment.";
const failure =
  "Could not confirm WhatsApp delivery. Check the bill and connection before retrying.";
const day = 86400000;
const localDate = (ms: number) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
export const reminderDates = (ms: number) =>
  [7, 3, 1, 0, -1, -3, -7, -15, -30].map((n) => localDate(ms + n * day));
const currency = (x: number) => "INR " + x.toFixed(2);
export function billSnapshot(b: {
  tenant_id: string;
  total_amount: number;
  amount_paid: number | null;
  due_date: string;
  tenants?: { tenant_user_id?: string | null };
}) {
  return JSON.stringify([
    b.tenant_id,
    b.tenants?.tenant_user_id,
    Number(b.total_amount),
    Number(b.amount_paid ?? 0),
    b.due_date,
  ]);
}

async function deliver(id: string, kind: Kind, access: Access): Promise<Result> {
  if (!isMetaConfigured()) return stop("RentalOS WhatsApp is temporarily unavailable.");
  const db = await getAdmin(),
    now = Date.now(),
    today = localDate(now);
  const self = "requester" in access;
  const copy = !self && Boolean(access.ownPhone);
  const auto = !self && access.automatic;
  let query = db
    .from("bills")
    .select(
      "*,tenants!inner(name,phone,email,owner_id,room_id,tenant_user_id,active),rooms!inner(owner_id,room_number,properties!inner(owner_id))",
    )
    .eq("id", id)
    .eq("archived", false);
  query = self
    ? query.eq("tenants.tenant_user_id", access.requester)
    : query.eq("owner_id", access.owner);
  const { data: b, error } = await query.maybeSingle();
  if (error) throw Error("Bill lookup failed");
  const tenant = b?.tenants,
    user = copy ? access.owner : tenant?.tenant_user_id;
  if (
    !b ||
    !tenant?.active ||
    !user ||
    b.owner_id !== tenant.owner_id ||
    b.room_id !== tenant.room_id ||
    b.rooms?.owner_id !== b.owner_id ||
    b.rooms.properties?.owner_id !== b.owner_id ||
    (self ? user !== access.requester : b.owner_id !== access.owner)
  )
    return stop(missing);
  if (!self && access.expected && billSnapshot(b) !== access.expected)
    return stop("The bill changed. Please review it again.");
  const ref = id.slice(0, 8),
    paid = Number(b.amount_paid ?? 0),
    balance = Math.max(0, Number(b.total_amount) - paid);
  if (!Number.isFinite(balance) || !Number.isFinite(paid))
    return stop("Review the bill totals first.");
  if (kind === "receipt" && paid <= 0) return stop("There is no recorded payment on this bill.");
  if (kind === "reminder") {
    if (b.status === "paid" || balance <= 0) return stop("Paid in full. No reminder sent.");
    if (b.reminders_paused_until >= today)
      return stop("Reminders are paused through " + b.reminders_paused_until + ".");
    if (auto && !reminderDates(now).includes(b.due_date))
      return stop("No reminder scheduled today.");
    const pending = await db
      .from("payments")
      .select("id")
      .eq("bill_id", id)
      .in("verification_status", ["submitted", "pending"])
      .limit(1);
    if (pending.error) throw Error("Could not check payments");
    if (pending.data?.length)
      return stop("A payment is awaiting verification. Review it before sending a reminder.");
    if (auto) {
      const entitlement = await db.rpc("has_entitlement", {
        _uid: b.owner_id,
        _key: "rent_reminders",
      });
      if (entitlement.error || !entitlement.data)
        return stop("Automatic reminders are unavailable for this plan.");
      const receipt = await db
        .from("whatsapp_messages")
        .select("status,created_at")
        .eq("user_id", user)
        .eq("direction", "outbound")
        .eq("event_type", "bill_pdf:" + id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (
        receipt.error ||
        !receipt.data ||
        !["delivered", "read"].includes(receipt.data.status) ||
        !(Date.parse(receipt.data.created_at) <= now - day)
      )
        return stop("Waiting for PDF delivery or the next checkpoint.");
    }
  }
  const { data: link, error: linkError } = await db
    .from("whatsapp_links")
    .select("phone_e164,verified,opted_in,chat_started_at,last_inbound_at")
    .eq("user_id", user)
    .maybeSingle();
  if (linkError) throw Error("Could not check consent");
  if (
    !link?.verified ||
    !link.phone_e164 ||
    !link.chat_started_at ||
    (self
      ? access.phone !== link.phone_e164
      : copy
        ? access.ownPhone !== link.phone_e164
        : !link.opted_in) ||
    !(await chatRoles(user, link.phone_e164)).includes(copy ? "landlord" : "tenant")
  )
    return stop(disabled);
  if (!self && !copy) {
    const prefs = await db.from("notification_prefs").select("*").eq("user_id", user).maybeSingle();
    if (prefs.error) throw Error("Could not check preferences");
    const p: Prefs = { ...DEFAULT_PREFS, ...prefs.data };
    if (!p.rent || inQuietHours(p, new Date(now)))
      return stop("The tenant has paused rent alerts or is in quiet hours.");
  }
  const elapsed = now - Date.parse(link.last_inbound_at);
  const active = elapsed >= 0 && elapsed < day - 120000;
  if ((self || copy) && !active)
    return stop("Please send this request from your connected WhatsApp chat.");
  let template = active ? null : await approvedBillTemplate(kind);
  let notice = false;
  if (!active && !template && kind === "pdf" && !self) {
    template = await approvedBillTemplate("notice");
    notice = true;
  }
  if (!active && !template)
    return stop(
      "No approved template for this message yet. Ask the tenant to message RentalOS on WhatsApp and try again.",
    );
  const event = copy ? "bill_owner_copy" : notice ? "bill_notice" : "bill_" + kind;
  const params = [
    ref,
    currency(kind === "receipt" ? paid : balance),
    kind === "receipt" ? currency(balance) : b.due_date,
  ];
  const slot = {
    _job: "wa_" + event + (self ? "_requested" : ""),
    _entity_id: id,
    _period_key:
      self || copy
        ? String(Math.floor(now / 60000))
        : kind === "receipt"
          ? today + ":" + paid
          : today,
  };
  const lock = await db.rpc("claim_automation_slot", { ...slot, _entity_type: "whatsapp" });
  if (lock.error) throw Error("Delivery lock unavailable");
  if (!lock.data)
    return stop(
      self
        ? "Please wait a minute before requesting this PDF again."
        : "Already requested today. No duplicate sent.",
    );
  let accepted = false;
  try {
    let result: SendResult;
    if (notice && template) {
      result = await sendTemplateMessage(
        link.phone_e164,
        template.name,
        [ref, "Reply PDF " + ref + " to receive your copy in this chat."],
        template.language,
      );
    } else if (kind === "pdf") {
      const { data: profile, error } = await db
        .from("profiles")
        .select("*")
        .eq("id", b.owner_id)
        .maybeSingle();
      if (error) throw Error("Receipt details unavailable");
      const { generateBillPdfBytes } = await import("../pdf");
      const bytes = await generateBillPdfBytes(b, profile);
      result = await sendBillDocument(link.phone_e164, bytes, ref, template ?? undefined);
    } else if (template) {
      result = await sendTemplateMessage(link.phone_e164, template.name, params, template.language);
    } else {
      const text =
        kind === "reminder"
          ? "Rent reminder · " + currency(balance) + " outstanding. Due " + b.due_date + "."
          : "Payment receipt · " +
            currency(paid) +
            " received in total. Balance " +
            currency(balance) +
            ".";
      result = await sendTextMessage(
        link.phone_e164,
        "RentalOS · Bill " +
          ref +
          " · Room " +
          b.rooms.room_number +
          "\n" +
          text +
          "\nOpen Bills in RentalOS for details.",
      );
    }
    accepted = result.ok && !result.mocked;
    const audit = await db
      .from("whatsapp_messages")
      .insert({
        user_id: user,
        direction: "outbound",
        event_type: event + ":" + id,
        template: template?.name ?? null,
        provider_message_id: result.ok ? result.id : null,
        status: accepted ? "sent" : "failed",
        attempts: 1,
        failure_reason: accepted ? null : "Provider did not confirm acceptance",
      });
    if (!accepted) return stop(failure, true);
    if (audit.error)
      return {
        accepted: true,
        message: "WhatsApp accepted the message. Delivery tracking is unavailable. Do not resend.",
      };
    if (kind === "pdf" && !notice && !copy) {
      const saved = await db
        .from("bills")
        .update({ whatsapp_sent_at: new Date().toISOString() })
        .eq("id", id)
        .eq("owner_id", b.owner_id);
      if (saved.error)
        return {
          accepted: true,
          message: "WhatsApp accepted the PDF. Reminder tracking could not be updated.",
        };
    }
    return {
      accepted: true,
      message: notice
        ? "WhatsApp accepted a bill notice. The PDF will follow when the tenant replies PDF " +
          ref +
          "."
        : "RentalOS WhatsApp accepted the " +
          (kind === "pdf" ? "PDF" : kind) +
          ". Delivery is pending.",
    };
  } finally {
    await db.rpc("finish_automation_slot", {
      ...slot,
      _status: accepted ? "completed" : "failed",
      _error: accepted ? null : "Delivery unconfirmed",
      _detail: { event, trigger: auto ? "scheduled" : self ? "tenant" : "owner" },
    });
  }
}
export async function sendOwnerBill(
  owner: string,
  id: string,
  kind: Kind = "pdf",
  expected?: string,
): Promise<Result> {
  try {
    return await deliver(id, kind, { owner, expected });
  } catch {
    return stop(failure, true);
  }
}
export async function sendPartnerCopy(
  owner: string,
  ownPhone: string,
  id: string,
): Promise<Result> {
  try {
    return await deliver(id, "pdf", { owner, ownPhone });
  } catch {
    return stop(failure, true);
  }
}
export async function sendRequestedBill(
  requester: string,
  phone: string,
  ref: string,
): Promise<Result> {
  const noMatch = stop("Open Bills in RentalOS to check this reference.");
  if (!/^[a-f0-9]{8}$/.test(ref)) return noMatch;
  try {
    const db = await getAdmin();
    const events = await db
      .from("whatsapp_messages")
      .select("event_type")
      .eq("user_id", requester)
      .eq("direction", "outbound")
      .like("event_type", "bill_notice:" + ref + "-%")
      .in("status", ["sent", "delivered", "read"])
      .gte("created_at", new Date(Date.now() - 30 * day).toISOString())
      .limit(50);
    const ids = new Set<string>(
      (events.data ?? []).map((e) => String(e.event_type).slice("bill_notice:".length)),
    );
    const id = [...ids][0];
    if (events.error || ids.size !== 1 || !id?.startsWith(ref + "-")) return noMatch;
    return await deliver(id, "pdf", { requester, phone });
  } catch {
    return stop(failure, true);
  }
}
export async function dispatchBillReminders() {
  const db = await getAdmin();
  const summary = { scanned: 0, sent: 0, failed: 0, skipped: 0 };
  const dates = reminderDates(Date.now());
  // Keyset pagination keeps later bills reachable when older ones are already handled.
  let after = "";
  for (;;) {
    let q = db
      .from("bills")
      .select("id,owner_id")
      .eq("archived", false)
      .neq("status", "paid")
      .not("whatsapp_sent_at", "is", null)
      .in("due_date", dates)
      .order("id")
      .limit(50);
    if (after) q = q.gt("id", after);
    const page = await q;
    if (page.error) throw Error("Could not load reminder candidates");
    const rows = page.data ?? [];
    for (const bill of rows) {
      summary.scanned++;
      try {
        const result = await deliver(bill.id, "reminder", {
          owner: bill.owner_id,
          automatic: true,
        });
        if (result.accepted) summary.sent++;
        else if (result.failed) summary.failed++;
        else summary.skipped++;
      } catch {
        summary.failed++;
      }
    }
    if (rows.length < 50) break;
    after = rows[rows.length - 1].id;
  }
  return summary;
}
