import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const bucket = "pg-owner-stories";
const manage = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mine") }),
  z.object({ action: z.literal("upload"), extension: z.enum(["mp4", "webm"]) }),
  z.object({
    action: z.literal("submit"),
    clip: z.string().max(120),
    displayName: z.string().trim().min(2).max(50),
    consent: z.literal(true),
  }),
  z.object({ action: z.literal("withdraw") }),
  z.object({ action: z.literal("review") }),
  z.object({
    action: z.literal("decision"),
    id: z.string().uuid(),
    decision: z.enum(["published", "declined"]),
  }),
]);
export type OwnerStory = { id: string; name: string; url: string; status: string; when: string };
async function stories(all: boolean) {
  const { getAdmin } = await import("./whatsapp/db");
  const db = await getAdmin();
  const { data, error } = await db
    .from("pg_owner_stories")
    .select("id,display_name,clip,decision,consent_at")
    .is("withdrawn_at", null)
    .in("decision", all ? ["pending", "published"] : ["published"])
    .order("consent_at", { ascending: false })
    .limit(all ? 100 : 12);
  if (error) throw Error("Stories unavailable");
  if (!data?.length) return [];
  const files = await db.storage.from(bucket).createSignedUrls(
    data.map((s) => s.clip),
    600,
  );
  if (files.error) throw Error("Clips unavailable");
  return data.flatMap((row, i): OwnerStory[] => {
    const url = files.data[i]?.signedUrl;
    return url
      ? [{ id: row.id, name: row.display_name, status: row.decision, when: row.consent_at, url }]
      : [];
  });
}
export const publicStories = createServerFn({ method: "GET" }).handler(() => stories(false));
type ResponseData = { rows?: OwnerStory[]; status?: string; clip?: string; token?: string };
export const manageStory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => manage.parse(d))
  .handler(async ({ data: d, context }): Promise<ResponseData> => {
    const { getAdmin } = await import("./whatsapp/db");
    const db = await getAdmin(),
      uid = context.userId;
    const table = () => db.from("pg_owner_stories");
    if (d.action === "review" || d.action === "decision") {
      const permitted = await context.supabase.rpc("is_root_owner", { _uid: uid });
      if (permitted.error || permitted.data !== true) throw Error("Owner access required.");
      if (d.action === "review") return { rows: await stories(true) };
      const changed = await table()
        .update({ decision: d.decision, reviewed_by: uid, reviewed_at: new Date().toISOString() })
        .eq("id", d.id)
        .is("withdrawn_at", null)
        .in("decision", ["pending", "published"])
        .select("id")
        .single();
      if (changed.error) throw Error("This submission is no longer available.");
      return { status: d.decision };
    }
    const current = await table().select("clip,decision").eq("owner_id", uid).maybeSingle();
    if (current.error) throw Error("Could not load your submission.");
    if (d.action === "withdraw") {
      const saved = await table()
        .update({ decision: "withdrawn", withdrawn_at: new Date().toISOString() })
        .eq("owner_id", uid)
        .is("withdrawn_at", null)
        .select("clip")
        .single();
      if (saved.error) throw Error("Could not withdraw this story.");
      await db.storage.from(bucket).remove([saved.data.clip]);
      return { status: "withdrawn" };
    }
    const pg = await db
      .from("properties")
      .select("id")
      .eq("owner_id", uid)
      .eq("property_type", "pg")
      .limit(1);
    if (pg.error) throw Error("Could not verify your PG.");
    if (d.action === "mine")
      return { status: current.data?.decision ?? (pg.data?.length ? "eligible" : "no-pg") };
    if (!pg.data?.length) throw Error("Register a PG first.");
    if (current.data && ["pending", "published"].includes(current.data.decision))
      throw Error("Withdraw the previous story before uploading a replacement.");
    if (d.action === "upload") {
      const { privateHash } = await import("./request-safety.server");
      const limit = await db.rpc("consume_request_limit", {
        _scope: "owner-story",
        _key: privateHash("owner-story", uid),
        _limit: 5,
        _seconds: 3600,
      });
      if (limit.error || !limit.data) throw Error("Please try later.");
      const clip = uid + "/" + crypto.randomUUID() + "." + d.extension;
      const signed = await db.storage.from(bucket).createSignedUploadUrl(clip);
      if (signed.error) throw Error("Video upload unavailable.");
      return { clip, token: signed.data.token };
    }
    if (
      !d.clip.startsWith(uid + "/") ||
      !/^[-a-f0-9]{36}\.(mp4|webm)$/.test(d.clip.slice(uid.length + 1))
    )
      throw Error("Invalid path.");
    const file = await db.storage.from(bucket).info(d.clip);
    if (file.error || !file.data) throw Error("Upload missing.");
    const meta = file.data.metadata;
    if (
      !["video/mp4", "video/webm"].includes(meta?.mimetype ?? "") ||
      !(Number(meta?.size) > 0 && Number(meta?.size) <= 31457280)
    )
      throw Error("Invalid video.");
    const fields = {
      clip: d.clip,
      display_name: d.displayName,
      decision: "pending",
      consent_version: "2026-12-26",
      consent_at: new Date().toISOString(),
      reviewed_by: null,
      reviewed_at: null,
      withdrawn_at: null,
      id: crypto.randomUUID(),
    };
    const save = current.data
      ? await table()
          .update(fields)
          .eq("owner_id", uid)
          .in("decision", ["withdrawn", "declined"])
          .select("id")
          .single()
      : await table()
          .insert({ ...fields, owner_id: uid })
          .select("id")
          .single();
    if (save.error) throw Error("Could not save consent.");
    if (current.data?.clip && current.data.clip !== d.clip)
      await db.storage.from(bucket).remove([current.data.clip]);
    return { status: "pending" };
  });
