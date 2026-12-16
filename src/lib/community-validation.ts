import { z } from "zod";
import { kinds, stepsFor, sources, type SurveyForm, type Question } from "./community";
const noContact = (s: string) => !/(?:\d[\s()+.-]*){8,}|@|https?:\/\/|www\./i.test(s);
const short = z.string().trim().min(1).max(150);
const pair = z.tuple([short, short]);
export const formSchema = z
  .object({
    title: z.string().trim().min(2).max(100),
    title_hi: z.string().trim().min(2).max(100),
    intro: z.string().trim().max(240),
    intro_hi: z.string().trim().max(240),
    questions: z
      .array(
        z
          .object({
            key: z.string().regex(/^q[0-9]{1,3}$/),
            kind: z.enum(kinds),
            label: pair,
            required: z.boolean(),
            options: z.record(z.string().regex(/^o[0-9]{1,3}$/), pair),
          })
          .strict()
          .refine((q) => {
            const n = Object.keys(q.options).length;
            return ["select", "radio"].includes(q.kind) ? n >= 2 && n <= 20 : n === 0;
          }),
      )
      .min(1)
      .max(20)
      .refine((q) => new Set(q.map((i) => i.key)).size === q.length),
  })
  .strict();
export const surveySchema = z
  .object({
    id: z.string().uuid(),
    form_id: z.string().uuid(),
    source: z.enum(sources),
    consent: z.literal(true),
    website: z.literal(""),
    answers: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,30}$/), z.string().trim().max(400)),
  })
  .strict();
export function validAnswer(q: Question, v: string, preset: boolean) {
  if (!v) return !q.required;
  if (q.kind === "radio" || q.kind === "select") return Object.hasOwn(q.options, v);
  if (q.kind === "phone") return /^(?:(?:\+91|91)[ -]?)?[6-9]\d{9}$/.test(v);
  if (q.kind === "email") return z.string().email().max(150).safeParse(v).success;
  if (q.kind === "number")
    return preset
      ? /^\d{1,9}$/.test(v) && (q.key === "available" || Number(v) > 0)
      : /^-?\d{1,12}(\.\d{1,4})?$/.test(v);
  if (q.kind === "date")
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v
    );
  if (q.kind === "text" && v.length > 100) return false;
  if (preset && (!noContact(v) || v.length < 2)) return false;
  return true;
}
export function validatedAnswers(
  form: Pick<SurveyForm, "preset" | "questions">,
  answers: Record<string, string>,
) {
  const qs = stepsFor(form, answers.role).flat();
  if (!qs.length || Object.keys(answers).some((k) => !qs.some((q) => q.key === k))) return null;
  const clean: Record<string, string> = {};
  for (const q of qs) {
    const v = answers[q.key]?.trim() ?? "";
    if (!validAnswer(q, v, form.preset)) return null;
    clean[q.key] = q.kind === "phone" ? v.slice(-10) : v;
  }
  if (form.preset && Number(clean.available) > Number(clean.units)) return null;
  return clean;
}
export const roleSchema = z.enum(["tenant", "landlord"]);
export const reviewSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[\p{L}][\p{L}\p{M} .’'-]*$/u)
      .refine(
        (name) =>
          !/^(guest|anonymous|anon|अतिथि|गुमनाम|अनाम)$/iu.test(name.replace(/[ .’'-]/g, "")) &&
          !/\.[a-z]{2,}\b/i.test(name),
      ),
    role: roleSchema,
    stars: z.number().int().min(1).max(5),
    body: z.string().trim().min(15).max(400).refine(noContact),
    consent: z.literal(true),
  })
  .strict();
