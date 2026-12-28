import { waitUntil } from "@vercel/functions";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { parseRoster } from "./pg-roster";
import { getAdmin } from "./whatsapp/db";
import { readSmallJson } from "./request-safety.server";
import { isMetaConfigured, sendPgTemplate } from "./whatsapp/meta-client";

export const pgEnabled = () => process.env.RENTALOS_PG_INVITES_ENABLED === "true";
const uuid = z.string().uuid();
const label = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._/-]*$/u);
const config = z.object({
  room: label,
  beds: z.array(label).min(1).max(50),
  rent: z.number().finite().min(0).max(10000000),
});
const sheet = z.object({
  property: uuid,
  csv: z.string().min(1).max(140000),
  validOnly: z.boolean().optional(),
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
const response = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export async function pgApi(request: Request, actor: string, op: string) {
  if (!pgEnabled()) return response({ error: "PG invitations are not enabled." }, 404);
  try {
    const input = await readSmallJson(request, 200000);
    let data: Record<string, unknown> = {},
      rpc = "pg_manage";
    switch (op) {
      case "preview":
      case "approve": {
        const { csv, ...rest } = sheet.parse(input);
        data = { ...rest, rows: parseRoster(csv) };
        break;
      }
      case "beds": {
        const plan = z
          .object({ property: uuid, rooms: z.array(config).min(1).max(500) })
          .parse(input);
        if (
          new Set(plan.rooms.map((r) => r.room.toLowerCase())).size !== plan.rooms.length ||
          plan.rooms.reduce((s, r) => s + r.beds.length, 0) > 500
        )
          throw Error();
        data = plan;
        break;
      }
      case "progress":
        data = z.object({ property: uuid }).parse(input);
        break;
      case "review":
        data = z.object({ property: uuid, id: uuid, confirmed: z.literal(true) }).parse(input);
        break;
      case "qr": {
        const { property } = z.object({ property: uuid }).parse(input);
        const db = await getAdmin();
        const { error } = await db.rpc("pg_manage", {
          _actor: actor,
          _op: "progress",
          _data: { property },
        });
        if (error) throw Error();
        const { toDataURL } = await import("qrcode");
        const url = "https://www.rentalos.in/join/property/" + property;
        return response({ url, qr: await toDataURL(url, { width: 480, margin: 4 }) });
      }
      case "pending":
      case "renew":
      case "withdraw":
        rpc = "pg_resident";
        break;
      case "consent":
        rpc = "pg_resident";
        data = z.object({ property: uuid, agree: z.literal(true) }).parse(input);
        break;
      case "accept":
      case "dispute":
        rpc = "pg_resident";
        data = z.object({ id: uuid, revision: z.number().int().positive() }).parse(input);
        break;
      default:
        return response({ error: "Unknown action." }, 404);
    }
    const db = await getAdmin();
    const { data: result, error } = await db.rpc(rpc, { _actor: actor, _op: op, _data: data });
    if (error)
      return response(
        {
          error:
            rpc === "pg_manage"
              ? "Check property access, occupied rooms and preview again."
              : "Check your account or ask for a fresh invite.",
        },
        409,
      );
    // The database has already committed the grants and opt-ins. Start sending
    // after the response and let the durable scheduler recover any interruption.
    if (process.env.VERCEL === "1" && process.env.RENTALOS_PG_PROVIDER === "meta" &&
        typeof data.property === "string" && (op === "consent" || Number(result?.queued) > 0)) {
      waitUntil(dispatchPg(50, { actor, property: data.property, kind: op === "consent" ? "permission" : "owner" })
        .catch(() => console.error("[whatsapp] PG batch deferred to scheduler")));
    }
    return response(result);
  } catch {
    return response({ error: "Check your details and try again." }, 400);
  }
}
async function delivery(op: string, data: Record<string, unknown>) {
  const db = await getAdmin();
  const result = await db.rpc("pg_delivery", { _op: op, _data: data });
  if (result.error) throw Error("PG delivery unavailable");
  return result.data;
}
export async function dispatchPg(limit = 25, scope?: {actor:string; property:string; kind:"owner"|"permission"}) {
  if (!pgEnabled()) return 0;
  const live = process.env.RENTALOS_PG_PROVIDER === "meta";
  if (
    live &&
    (!isMetaConfigured() ||
      process.env.RENTALOS_PG_TEMPLATE_APPROVED !== "true" ||
      !process.env.META_WHATSAPP_WABA_ID ||
      !process.env.META_APP_SECRET)
  )
    return 0;
  if (live && !(await (await import("./whatsapp/template-setup.server")).pgTemplateReady()))
    return 0;
  if (!live && (process.env.VERCEL_ENV || process.env.NODE_ENV === "production")) return 0;
  let done = 0;
  const deadline = Date.now() + 18000;
  for (let i = 0; i < Math.min(limit, 50) && Date.now() < deadline; i++) {
    const token = randomBytes(32).toString("base64url");
    const row = await delivery("take", {
      ...(scope ? {scope} : {}),
      digest: createHash("sha256").update(token).digest("hex"),
    });
    if (!row) break;
    const result = live ? await sendPgTemplate(row.phone, token, row.job) : null;
    const stage = !result
      ? "simulated"
      : result.ok
        ? result.mocked
          ? "unknown"
          : "sent"
        : result.error === "uncertain"
          ? "unknown"
          : result.retryable
            ? "retry"
            : "failed";
    await delivery("result", { job: row.job, stage, provider: result?.ok ? result.id : null });
    done++;
  }
  return done;
}
export function optoutKind(body: string) {
  const s = body
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/, "")
    .replace(/\s+/g, " ");
  if (
    /^(?:pg_wrong|wrong (?:number|no)|galat (?:number|no|nambar)(?: hai)?|गलत नंबर|ग़लत नम्बर)$/.test(
      s,
    )
  )
    return "wrong";
  if (
    /^(?:please )?(?:stop(?: all| invites?| messages?)?|unsubscribe|opt[ -]?out|band karo|बंद करो|रोकें)$/.test(
      s,
    )
  )
    return "stop";
  return null;
}
export async function pgInbound(phone: string, body: string, event: string) {
  const stage = optoutKind(body);
  if (stage) await delivery("optout", { phone, event, stage });
  return stage;
}
export async function pgStatus(provider: string, stage: string, ref?: string) {
  const job = ref?.startsWith("pg:") ? uuid.safeParse(ref.slice(3)).data : undefined;
  if (provider) await delivery("status", { provider, stage, job });
}
