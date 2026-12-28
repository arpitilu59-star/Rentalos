import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { getAdmin } from "./db";
import { accessTemplateReady } from "./template-setup.server";
import { isMetaConfigured, sendTenantAccess } from "./meta-client";
import { readSmallJson } from "../request-safety.server";

const selection = z
  .object({
    requested: z.literal(true),
    snapshots: z
      .array(z.string().regex(/^[a-f0-9]{64}$/))
      .min(1)
      .max(500),
  })
  .strict();
async function execute(actor: string | null, op: string, data: Record<string, unknown> = {}) {
  const db = await getAdmin();
  const res = await db.rpc("tenant_access_invites", { _actor: actor, _op: op, _data: data });
  if (res.error) throw Error("Tenant access unavailable");
  return res.data;
}
async function ready() {
  if (
    process.env.VERCEL_ENV !== "production" ||
    process.env.RENTALOS_PG_INVITES_ENABLED !== "true" ||
    !isMetaConfigured() ||
    !process.env.META_APP_SECRET
  )
    return false;
  try {
    return await accessTemplateReady();
  } catch {
    return false;
  }
}
// Never retry a provider timeout as a new message. Delivery callbacks can settle an unknown outcome.
async function drain(actor: string | null, limit: number) {
  let processed = 0;
  const end = Date.now() + 10000;
  while (processed < limit && Date.now() < end) {
    const row = await execute(actor, "take");
    if (!row) break;
    const result = await sendTenantAccess(row.phone, row.job);
    const stage = result.ok
      ? result.mocked
        ? "unknown"
        : "sent"
      : result.error === "uncertain"
        ? "unknown"
        : "failed";
    await execute(null, "result", {
      job: row.job,
      stage,
      provider: result.ok && !result.mocked ? result.id : null,
    });
    processed++;
  }
  return processed;
}
export async function dispatchTenantAccess() {
  return (await ready()) ? drain(null, 25) : 0;
}
export async function tenantAccessStatus(provider: string, stage: string, ref?: string) {
  if (!provider || (ref && !ref.startsWith("access:"))) return;
  const job = z.string().uuid().safeParse(ref?.slice(7));
  await execute(null, "status", { job: job.data, provider, stage });
}
export async function stopTenantAccess(phone: string) {
  await execute(null, "stop", { phone });
}
export async function tenantAccessApi(request: Request, actor: string, op: string) {
  const response = (v: unknown, status = 200) =>
    Response.json(v, { status, headers: { "cache-control": "private, no-store" } });
  if (op !== "list" && op !== "queue") return response({ error: "Unknown operation." }, 404);
  let input;
  try {
    input = (op === "list" ? z.object({}).strict() : selection).parse(
      await readSmallJson(request, 36000),
    );
  } catch {
    return response({ error: "Check the invitation selection." }, 400);
  }
  try {
    const listing = await execute(actor, "list");
    const enabled = await ready();
    if (op === "list") return response({ ...listing, enabled });
    if (!enabled) return response({ error: "WhatsApp invitations are not available yet." }, 409);
    const result = await execute(actor, "queue", input);
    if (result.queued > 0) {
      try {
        if (process.env.VERCEL === "1") {
          waitUntil(drain(actor, 50).catch(() => console.error("[whatsapp] Portal batch deferred to scheduler")));
        } else {
          await drain(actor, 5);
        }
        return response({ ...(await execute(actor, "list")), enabled, queued: result.queued });
      } catch {
        // Durable rows stay visible even if dispatch is interrupted.
      }
    }
    return response({ ...result, enabled });
  } catch {
    return response({ error: "Cannot check invitations. Refresh before retrying." }, 409);
  }
}
