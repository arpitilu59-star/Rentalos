/**
 * Bridges existing in-app notifications (created by DB triggers and pg_cron
 * jobs: bill reminders, payments, lease expiry…) to WhatsApp.
 * Called by /api/whatsapp/dispatch (shared-secret protected) on a schedule.
 * Idempotent: each notification id can be sent at most once.
 */
import { eventForNotificationKind, detailWithTerms } from "./templates";
import { sendWhatsAppNotification } from "./service";
import { DEFAULT_PREFS, categoryForKind, inQuietHours, type Prefs } from "../push";

export type DispatchSummary = {
  scanned: number;
  sent: number;
  mocked: number;
  skipped: number;
  failed: number;
};

export async function dispatchPendingNotifications(limit = 100): Promise<DispatchSummary> {
  const summary: DispatchSummary = { scanned: 0, sent: 0, mocked: 0, skipped: 0, failed: 0 };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {dispatchBillReminders}=await import("./bill-delivery.server");
    const reminders=await dispatchBillReminders();
    Object.assign(summary,reminders,{reminders});
    const since = new Date(Date.now() - 48 * 3600_000).toISOString();
    const { data, error } = await supabaseAdmin
      .from("myr_notifications")
      .select("id, user_id, kind, title, body")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(Math.min(Math.max(limit, 1), 500));
    if (error) throw new Error(error.message);

    const users = [...new Set((data ?? []).map((n) => n.user_id))];
    const { data: preferenceRows, error: preferenceError } = users.length
      ? await supabaseAdmin.from("notification_prefs").select("*").in("user_id", users)
      : { data: [], error: null };
    if (preferenceError) throw new Error("Notification preferences unavailable");
    const prefs = new Map(
      (preferenceRows ?? []).map((p) => [p.user_id, { ...DEFAULT_PREFS, ...p } as Prefs]),
    );
    for (const n of data ?? []) {
      summary.scanned++;
      try {
        const event = eventForNotificationKind(n.kind);
        // Outbound billing is scoped to a bill, with current balance and verified delivery.
        if (!event || ["rent_new_bill","rent_due_soon","rent_overdue"].includes(event)) {
          summary.skipped++;
          continue;
        }
        const preference = prefs.get(n.user_id) ?? DEFAULT_PREFS;
        // WhatsApp has its own consent gate. Category switches and quiet hours apply to both channels.
        if (!preference[categoryForKind(n.kind)] || inQuietHours(preference, new Date())) {
          summary.skipped++;
          continue;
        }
        const out = await sendWhatsAppNotification({
          userId: n.user_id,
          event,
          entityId: n.id,
          periodKey: "v1",
          params: [n.title.slice(0, 60), detailWithTerms(event, n.body)],
        });
        if (out.status === "sent") summary.sent++;
        else if (out.status === "mocked") summary.mocked++;
        else if (out.status === "skipped") summary.skipped++;
        else summary.failed++;
      } catch (e) {
        summary.failed++;
        console.error("[whatsapp] dispatch item failed:", e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.error("[whatsapp] dispatch failed:", e instanceof Error ? e.message : e);
    throw e;
  }
  if(process.env.RENTALOS_PG_INVITES_ENABLED==="true"){
    try { await (await import("./tenant-access.server")).dispatchTenantAccess() }
    catch { console.error("[whatsapp] Tenant access queue unavailable"); summary.failed++ }
    try { await (await import("../pg-invites.server")).dispatchPg() }
    catch { console.error("[whatsapp] PG queue unavailable") }
  }
  return summary;
}
