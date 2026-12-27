import { privateHash } from "./request-safety.server";
import { getAdmin } from "./whatsapp/db";

const mutations = new Set([
  "booking/create",
  "booking/reaccept",
  "booking/cancel",
  "pay/submit",
  "tickets/create",
  "offer/confirm",
  "offer/respond",
  "l/bill/create",
  "l/bill/paid",
  "l/bill/whatsapp",
  "l/bill/auto-send",
  "l/tenant/save",
  "l/room/save",
  "l/property/save",
  "l/move/create",
  "l/deposit/create",
  "l/payment/decide",
  "l/inquiry/send",
  "l/verification/create",
  "roommate/call",
  "roommate/send",
  "roommate/respond",
]);
function canonical(obj: unknown, depth = 0): unknown {
  if (depth > 32) throw Error("Invalid request.");
  if (Array.isArray(obj)) return obj.map((v) => canonical(v, depth + 1));
  if (obj && typeof obj === "object")
    return Object.fromEntries(
      Object.entries(obj)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => [key, canonical(value, depth + 1)]),
    );
  return obj;
}
export function actionKey(user: string, path: string, body: unknown) {
  return privateHash("app-mutation-v1", JSON.stringify([user, path, canonical(body)]));
}
export async function reserveAction(user: string, path: string, body: unknown) {
  if (!mutations.has(path.slice("/api/app/".length))) return;
  const db = await getAdmin();
  const args = { _fingerprint: actionKey(user, path, body), _claim: crypto.randomUUID() };
  const { data, error } = await db.rpc("reserve_action", args);
  if (error) throw Error("Could not check this request. Try again shortly.");
  if (!data) throw Error("Already submitted. Check the latest status before trying again.");
  return async () => {
    await db.rpc("finish_action", args);
  };
}
