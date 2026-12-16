import { reviewSchema, roleSchema } from "./community-validation";
import { z } from "zod";
import { getAdmin } from "./whatsapp/db";
import { readSmallJson, privateHash, requestIp, sameSiteRequest } from "./request-safety.server";
import { surveySchema, validatedAnswers } from "./community-validation";

export async function surveyPost(request: Request) {
  const reply = (status: number) =>
    Response.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return reply(405);
  if (!sameSiteRequest(request)) return reply(403);
  const form = surveySchema.safeParse(await readSmallJson(request, 32000).catch(() => null));
  if (!form.success) return reply(400);
  try {
    const db = await getAdmin();
    const { data: config, error } = await db
      .from("community_forms")
      .select("preset,questions")
      .eq("id", form.data.form_id)
      .eq("accepting", true)
      .maybeSingle();
    if (error) return reply(503);
    if (!config) return reply(410);
    const answers = validatedAnswers(config, form.data.answers);
    if (!answers) return reply(400);
    const result = await db.rpc("record_rental_survey", {
      _bucket: privateHash("rental-survey", requestIp(request)),
      _answers: {
        id: form.data.id,
        form_id: form.data.form_id,
        source: form.data.source,
        answers,
        contact_hash: config.preset
          ? privateHash("survey-" + form.data.form_id, answers.mobile)
          : null,
      },
    });
    if (result.error) return reply(503);
    return reply(result.data === true ? 200 : result.data === null ? 410 : 429);
  } catch {
    return reply(503);
  }
}

const reviewAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("submit"),
      key: z.string().uuid(),
      review: reviewSchema,
      website: z.literal(""),
    })
    .strict(),
  z.object({ action: z.literal("remove"), key: z.string().uuid(), role: roleSchema }).strict(),
]);
export async function reviewPost(request: Request) {
  const reply = (status: number, state = "") =>
    Response.json({ state }, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return reply(405);
  if (!sameSiteRequest(request)) return reply(403);
  const form = reviewAction.safeParse(await readSmallJson(request, 4096).catch(() => null));
  if (!form.success) return reply(400);
  try {
    const db = await getAdmin();
    const author = privateHash("guest-review", form.data.key);
    if (form.data.action === "remove") {
      const { error } = await db
        .from("rental_reviews")
        .delete()
        .eq("author_hash", author)
        .eq("role", form.data.role);
      return error ? reply(503) : reply(200, "removed");
    }
    const review = form.data.review;
    const { data, error } = await db.rpc("save_public_review", {
      _bucket: privateHash("rental-review", requestIp(request)),
      _author: author,
      _role: review.role,
      _name: review.display_name,
      _body: review.body,
      _stars: review.stars,
    });
    if (error) return reply(503);
    return data === "limited" ? reply(429) : reply(200, data);
  } catch {
    return reply(503);
  }
}
