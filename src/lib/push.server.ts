import { randomUUID } from "node:crypto";
import { getAdmin } from "@/lib/whatsapp/db";
import { buildMessages, DEFAULT_PREFS, isExpoToken, pushDecision, type Prefs, type PushNotif } from "./push";

type Delivery = Omit<PushNotif, "id"> & {
  delivery_id: number;
  notification_id: string;
  device_id: string;
  token: string;
  ticket_id: string | null;
  attempts: number;
};
type ProviderResult = { status: "ok" | "error"; id?: string; details?: { error?: string } };

async function expoRequest<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Expo push returned HTTP ${res.status}`);
  const result = await res.json() as { data?: T };
  if (!result.data) throw new Error("Expo push response was incomplete");
  return result.data;
}

export async function dispatchPendingPush(limit = 100) {
  const admin = await getAdmin();
  const lease = randomUUID();
  const claim = await admin.rpc("claim_device_push", { _limit: limit, _lease: lease }).throwOnError();
  const rows = (claim.data ?? []) as Delivery[];
  const counts = { scanned: rows.length, sent: 0, received: 0, removed: 0, deferred: 0, failed: 0 };
  if (!rows.length) return counts;
  const users = [...new Set(rows.map((row) => row.user_id))];
  const prefRows = await admin.from("notification_prefs").select("*").in("user_id", users).throwOnError();
  const prefs = new Map<string, Prefs>(((prefRows.data ?? []) as (Prefs & { user_id: string })[]).map((p) => [p.user_id, p]));
  const tickets = rows.flatMap((row) => row.ticket_id ? [row.ticket_id] : []);
  const receipts = tickets.length
    ? await expoRequest<Record<string, ProviderResult>>("getReceipts", { ids: tickets })
    : {};
  const now = new Date();

  async function finish(row: Delivery) {
    await admin.from("push_deliveries").delete().eq("id", row.delivery_id).eq("lease", lease).throwOnError();
  }
  async function schedule(row: Delivery, minutes: number, ticket: string | null, attempts = row.attempts) {
    await admin.from("push_deliveries").update({
      available_at: new Date(Date.now() + minutes * 60_000).toISOString(),
      ticket_id: ticket, attempts, lease: null,
    }).eq("id", row.delivery_id).eq("lease", lease).throwOnError();
  }
  async function handle(row: Delivery) {
    const choice = pushDecision(prefs.get(row.user_id) ?? DEFAULT_PREFS, row.kind, now);
    if (!isExpoToken(row.token) || choice === "skip") return finish(row);
    if (!row.ticket_id && choice === "defer") {
      counts.deferred++;
      return schedule(row, 10, null);
    }
    let result: ProviderResult | undefined;
    if (row.ticket_id) {
      result = receipts[row.ticket_id];
      if (!result) return schedule(row, 15, row.ticket_id);
      if (result.status === "ok") {
        counts.received++;
        return finish(row);
      }
    } else {
      // One device per request also works with legacy tokens whose Expo project is unknown.
      const message = buildMessages([{ ...row, id: row.notification_id }], new Map([[row.user_id, [row.token]]]))[0];
      try {
        [result] = await expoRequest<ProviderResult[]>("send", [message]);
      } catch {
        // Only this device's work is retried. A valid ticket from another device is preserved.
      }
      if (result?.status === "ok" && result.id) {
        counts.sent++;
        return schedule(row, 15, result.id, row.attempts + 1);
      }
    }
    const errorCode = result?.details?.error;
    if (errorCode === "DeviceNotRegistered") {
      await admin.from("push_tokens").delete().eq("id", row.device_id).eq("user_id", row.user_id).eq("token", row.token).throwOnError();
      counts.removed++;
      return finish(row);
    }
    counts.failed++;
    if (errorCode === "MessageTooBig") return finish(row);
    return schedule(row, Math.min(120, 5 * 2 ** Math.min(row.attempts, 5)), null, row.attempts + 1);
  }
  for (let start = 0; start < rows.length; start += 6) {
    await Promise.all(rows.slice(start, start + 6).map(handle));
  }
  return counts;
}
