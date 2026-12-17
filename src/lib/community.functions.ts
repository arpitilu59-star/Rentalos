import { googleReviewLink } from "./google-review-link";
import {REVIEW_PREVIEW} from "./community";
import { formSchema } from "./community-validation";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ModeratedReview, PublicReview, SurveyResponse, SurveyForm } from "./community";

async function forAdmin(me: string) {
  const db = await (await import("./whatsapp/db")).getAdmin();
  const { data, error } = await db
    .from("admin_users")
    .select("id")
    .eq("user_id", me)
    .eq("active", true)
    .maybeSingle();
  if (error || !data) throw new Error("Admin access required.");
  return db;
}

export const publicReviews = createServerFn({ method: "GET" }).inputValidator((raw: {all:boolean})=>z.object({all:z.boolean()}).parse(raw)).handler(async ({data}) => {
  const db = await (await import("./whatsapp/db")).getAdmin();
  const destination = readGoogleLink(db);
  const rows: PublicReview[] = [];
  let total = 0;
  do {
    const result = await db
      .from("rental_reviews")
      .select("display_name,stars,body,consented_at", { count: "exact" })
      .eq("state", "published")
      .order("consented_at", { ascending: false })
      .order("id")
      .range(rows.length, data.all ? rows.length + 199 : REVIEW_PREVIEW-1);
    if (result.error || result.count == null) throw new Error("Community data unavailable.");
    total = result.count;
    if (!result.data?.length) break;
    rows.push(...(result.data as PublicReview[]));
  } while (data.all && rows.length < total);
  return { rows, reviewCount: total, googleUrl: await destination };
});

export const communityInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({ formId: z.string().uuid().optional(), page: z.number().int().min(0).max(100000) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = await forAdmin(context.userId);
    const forms = await db
      .from("community_forms")
      .select(
        "id,title,title_hi,intro,intro_hi,questions,preset,popup,featured,accepting,starts_at,ends_at,notify_once,notified_at",
      )
      .order("created_at", { ascending: false });
    if (forms.error) throw new Error("Forms unavailable");
    const list = (forms.data ?? []) as SurveyForm[];
    const selected =
      list.find((f) => f.id === data.formId) ?? list.find((f) => f.featured) ?? list[0];
    const start = data.page * 50;
    const [answers, reviews] = await Promise.all([
      db
        .from("rental_surveys")
        .select("answers,source,created_at", { count: "exact" })
        .eq("form_id", selected.id)
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, start + 49),
      db
        .from("rental_reviews")
        .select("id,role,display_name,stars,body,state,consented_at", { count: "exact" })
        .order("consented_at", { ascending: false })
        .order("id")
        .range(start, start + 49),
    ]);
    if (answers.error || reviews.error) throw new Error("Community inbox unavailable.");
    return {
      forms: list,
      selected,
      answers: (answers.data ?? []) as SurveyResponse[],
      count: answers.count ?? 0,
      reviewCount: reviews.count ?? 0,
      reviews: (reviews.data ?? []) as ModeratedReview[],
    };
  });
export const moderateReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        state: z.enum(["published", "hidden"]),
        version: z.string().datetime({ offset: true }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = await forAdmin(context.userId);
    const { error } = await db
      .from("rental_reviews")
      .update({ state: data.state })
      .eq("id", data.id)
      .eq("consented_at", data.version)
      .select("id")
      .single();
    if (error) throw new Error("This review changed. Refresh before moderating.");
    return true;
  });

export const getSurvey = createServerFn({ method: "GET" })
  .inputValidator((v) => z.object({ id: z.string().uuid().optional() }).parse(v))
  .handler(async ({ data }) => {
    const db = await (await import("./whatsapp/db")).getAdmin();
    const query = db
      .from("community_forms")
      .select(
        "id,title,title_hi,intro,intro_hi,questions,preset,popup,featured,accepting,starts_at,ends_at,notify_once,notified_at",
      );
    const { data: row, error } = await (
      data.id ? query.eq("id", data.id) : query.eq("featured", true)
    ).maybeSingle();
    if (error) throw new Error("Form unavailable");
    if (!row || (!row.accepting && !row.featured)) return { form: null, count: null };
    const { count, error: err } = await db
      .from("rental_surveys")
      .select("id", { count: "exact", head: true })
      .eq("form_id", row.id);
    if (err || count == null) throw new Error("Count unavailable");
    const active =
      row.accepting &&
      (!row.starts_at || Date.parse(row.starts_at) <= Date.now()) &&
      (!row.ends_at || Date.parse(row.ends_at) > Date.now());
    return {
      form: active ? ({ ...row, notify_once: false, notified_at: null } as SurveyForm) : null,
      count,
    };
  });
const editSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("schedule"),
    id: z.string().uuid(),
    starts_at: z.string().datetime().nullable(),
    ends_at: z.string().datetime().nullable(),
  }),
  z.object({ action: z.literal("create"), form: formSchema }),
  z.object({
    action: z.enum(["feature", "pause", "open", "show", "hide", "notify", "cancel"]),
    id: z.string().uuid(),
  }),
]);
export type FormEdit = z.infer<typeof editSchema>;
export const editSurvey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => editSchema.parse(v))
  .handler(async ({ data, context }) => {
    const db = await forAdmin(context.userId);
    if (data.action === "create") {
      const { data: item, error } = await db
        .from("community_forms")
        .insert(data.form)
        .select("id")
        .single();
      if (error) throw new Error("Could not create form");
      return String(item.id);
    }
    if (data.action === "schedule") {
      const { starts_at, ends_at } = data;
      if (starts_at && ends_at && Date.parse(starts_at) >= Date.parse(ends_at))
        throw new Error("Invalid schedule");
      const { error } = await db
        .from("community_forms")
        .update({ starts_at, ends_at })
        .eq("id", data.id)
        .select("id")
        .single();
      if (error) throw new Error("Could not set dates");
      return data.id;
    }
    const { error } = await db.rpc("change_community_form", { _id: data.id, _action: data.action });
    if (error) throw new Error("Could not change form");
    return data.id;
  });

async function readGoogleLink(db: Awaited<ReturnType<typeof forAdmin>>) {
  const {data} = await db.from("company_review_destination").select("url").eq("singleton",true).maybeSingle();
  return googleReviewLink(data?.url);
}
async function reviewOwner(me:string) {
  const db = await (await import("./whatsapp/db")).getAdmin();
  const {data} = await db.from("admin_users").select("role").eq("active",true)
    .eq("role","root_owner").eq("user_id",me).maybeSingle();
  return data ? db : null;
}

export const readReviewDestination = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .handler(async ({context})=>{
    const db = await reviewOwner(context.userId);
    return db ? {url:(await readGoogleLink(db)) ?? ""} : null;
  });
export const saveReviewDestination = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
  .inputValidator(input=>z.object({url:z.string().trim().max(300)}).parse(input))
  .handler(async ({context,data})=>{
    const db = await reviewOwner(context.userId);
    if (!db) throw new Error("Owner access required.");
    const url = googleReviewLink(data.url);
    if (data.url && !url) throw new Error("Invalid review link.");
    const {error} = await db.from("company_review_destination").upsert({singleton:true,url,changed_at:new Date().toISOString()});
    if(error)throw new Error("Could not save link.");
    return {url:url ?? ""};
  });
