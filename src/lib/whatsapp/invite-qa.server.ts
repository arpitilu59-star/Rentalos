// No free-form recipients or text. Each operation requires a separate, short-lived,
// single-use approval row inserted by the operator before a production smoke test.
import { getAdmin } from "./db";
import { sendPgTemplate, sendTenantAccess, isMetaConfigured } from "./meta-client";
import { accessTemplateReady, pgTemplateReady } from "./template-setup.server";
import { SUPPORT } from "../support";
export async function testInvitation(portal: boolean) {
  const id = portal ? "4f854e91-9324-4093-88aa-301a36753e91" : "0aad1137-030d-4bf1-819e-410378b657fe";
  const event = portal ? "qa:tenant_access" : "qa:pg_invite";
  if (process.env.VERCEL_ENV !== "production" || !isMetaConfigured() ||
      SUPPORT.phone !== "+919252199283" || !process.env.META_APP_SECRET) return "OFF";
  if (!(await (portal ? accessTemplateReady() : pgTemplateReady()))) return "NOT_READY";
  const db = await getAdmin();
  const {data, error} = await db.from("whatsapp_messages").update({attempts: 1})
    .eq("id", id).eq("event_type", event).eq("direction","outbound")
    .eq("status","queued").eq("attempts",0).is("user_id",null)
    .gt("created_at",new Date(Date.now()-1800000).toISOString()).select("id").maybeSingle();
  if (error || !data) return "NOT_AUTHORIZED";
  // Use a deliberately non-redeemable value. No resident, grant or room is created.
  const result = portal ? await sendTenantAccess(SUPPORT.phone,id)
    : await sendPgTemplate(SUPPORT.phone,"RENTALOS_QA_NO_ACCESS",id);
  const sent = result.ok && !result.mocked;
  const saved = await db.from("whatsapp_messages").update({
    provider_message_id: result.ok && !result.mocked ? result.id : null,
    status: sent ? "sent" : "failed", updated_at: new Date().toISOString(),
  }).eq("id",id);
  return saved.error ? "CHECK_STATUS" : sent ? "ACCEPTED" : "CHECK_PROVIDER";
}
