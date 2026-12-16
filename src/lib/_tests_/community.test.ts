import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { it, expect } from "vitest";
import { surveySchema, reviewSchema, validatedAnswers, formSchema } from "../community-validation";
import { rentalCost } from "../rental-cost";

const base = {
  id: "00000000-0000-4000-8000-000000000001",
  form_id: "c0b890c5-b677-4212-81cc-90db23db20be",
  source: "landing",
  consent: true,
  website: "",
  answers: {
    role: "tenant",
    category: "shop",
    name: "QA Test",
    building_name: "QA building",
    mobile: "9876500000",
    rent: "1000",
    city: "Jaipur",
    locality: "Test",
    occupation: "Student",
    willing: "demo",
    friction: "cost",
    evidence: "friend",
    channel: "online",
  },
};
it("checks questions for each role, permission and valid contacts", () => {
  const preset = { preset: true, questions: [] };
  expect(surveySchema.safeParse(base).success).toBe(true);
  expect(surveySchema.safeParse({ ...base, website: "spam" }).success).toBe(false);
  expect(surveySchema.safeParse({ ...base, consent: false }).success).toBe(false);
  expect(validatedAnswers(preset, base.answers)).toBeTruthy();
  for (const patch of [
    { mobile: "0" },
    { name: " " },
    { units: "2" },
    { role: "both" },
    { rent: "-1" },
    { willing: "bad" },
    { evidence: "toString" },
    { category: "invalid" },
  ])
    expect(
      validatedAnswers(preset, { ...base.answers, ...patch } as Record<string, string>),
    ).toBeNull();
  expect(validatedAnswers(preset, { ...base.answers, landlord_mobile: "123" })).toBeNull();
  expect(
    validatedAnswers(preset, { ...base.answers, landlord_mobile: "+919876500001" })
      ?.landlord_mobile,
  ).toBe("9876500001");
  const { rent, ...other } = base.answers;
  const owner = {
    ...other,
    building_description: "Three floors",
    role: "landlord",
    units: "10",
    available: "2",
    friction: "dues",
  };
  expect(validatedAnswers(preset, owner)).toBeTruthy();
  expect(validatedAnswers(preset, { ...owner, available: "11" })).toBeNull();
  const form = formSchema.parse({
    title: "QA",
    title_hi: "परीक्षण",
    intro: "",
    intro_hi: "",
    questions: [
      {
        key: "q0",
        label: ["What?", "क्या?"],
        kind: "select",
        required: true,
        options: { o0: ["Yes", "हाँ"], o1: ["No", "नहीं"] },
      },
    ],
  });
  expect(validatedAnswers({ ...form, preset: false }, { q0: "o1" })).toEqual({ q0: "o1" });
  expect(validatedAnswers({ ...form, preset: false }, { q0: "oops" })).toBeNull();
  const review = {
    display_name: "आशा सिंह",
    role: "tenant",
    stars: 1,
    body: "The charges took a while to load.",
    consent: true,
  };
  expect(reviewSchema.safeParse(review).success).toBe(true);
  for (const patch of [
    { display_name: undefined },
    { display_name: " " },
    { display_name: "Guest" },
    { display_name: "example.com" },
    { display_name: "Anonymous" },
    { display_name: "abc@abc" },
    { consent: false },
    { role: "admin" },
    { stars: 0 },
    { stars: 6 },
    { state: "published" },
    { body: "x" },
  ])
    expect(reviewSchema.safeParse({ ...review, ...patch }).success).toBe(false);
});
it("quotes only a month of advance and never double-charges the planned hold", () => {
  const costs = {
    rent_amount: 6000,
    cleaning_amount: 250,
    electricity_per_unit: 8,
    water_per_person: 100,
    additional_charges: [{ label: "Parking", amount: 200.75 }],
  };
  expect(rentalCost({ ...costs, myr_deposit: null }).total).toBe(6000);
  expect(rentalCost({ ...costs, myr_deposit: 0 }).total).toBe(6000);
  expect(rentalCost({ ...costs, myr_deposit: 3000 }).total).toBe(6000);
  expect(
    rentalCost({ ...costs, myr_deposit: null }).lines.filter((line) => line[1] === "₹500"),
  ).toHaveLength(1);
});
it("keeps survey data private, retries idempotent, reviews pending, and claims push only once with preferences", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
  create role anon;create role authenticated;create role service_role;
  create schema auth;create schema rentalos_private;
  create table auth.users(id uuid primary key);
  create table push_tokens(id uuid primary key default gen_random_uuid(), user_id uuid not null, token text not null);
  create table myr_notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null,kind text not null,title text not null,body text,link text,created_at timestamptz default now(),push_sent_at timestamptz);
  create table notification_prefs(user_id uuid primary key, push_enabled boolean);
  create table nonce(id uuid);
  create function public.consume_device_push_wakeup(_nonce uuid) returns boolean language plpgsql as $$begin delete from public.nonce where id=_nonce;return found;end$$;
 `);
    for (const file of [
      "20261212000001_device_push_delivery",
      "20261216000001_community_and_fast_push",
    ])
      await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));
    for (const role of ["anon", "authenticated"])
      for (const table of ["community_forms", "rental_reviews", "rental_surveys"])
        expect(
          (
            await db.query(
              "select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') as ok",
              [role, table],
            )
          ).rows[0],
        ).toEqual({ ok: false });
    const call = async (action: string) =>
      db.query("select change_community_form($1,$2)", [base.form_id, action]);
    await call("pause");
    expect(
      (await db.query("select record_rental_survey('test',$1) as ok", [JSON.stringify(base)]))
        .rows[0],
    ).toEqual({ ok: null });
    await call("open");
    await call("show");
    await db.exec("update community_forms set ends_at=now()-interval '1 minute'");
    expect(
      (await db.query("select record_rental_survey('test',$1) as ok", [JSON.stringify(base)]))
        .rows[0],
    ).toEqual({ ok: null });
    await db.exec("update community_forms set ends_at=null");
    const submit = () =>
      db.query("select record_rental_survey('hash',$1) as ok", [JSON.stringify(base)]);
    for (let i = 0; i < 30; i++) expect((await submit()).rows[0]).toEqual({ ok: true });
    expect((await submit()).rows[0]).toEqual({ ok: false });
    expect((await db.query("select count(*)::int as n from rental_surveys")).rows[0]).toEqual({
      n: 1,
    });
    await db.exec(`insert into auth.users values ('${base.id}');
  insert into rental_reviews(display_name,author_hash,role,stars,body) values ('QA','${base.id}','tenant',1,'Helpful to see all costs');
  insert into push_tokens(user_id,token) values ('${base.id}','test');
  insert into myr_notifications(user_id,kind,title) values ('${base.id}','booking','QA');
  insert into notification_prefs values ('${base.id}',false);insert into nonce values ('${base.id}');`);
    expect((await db.query("select state from rental_reviews")).rows[0]).toEqual({
      state: "pending",
    });
    for (const role of ["anon", "authenticated"])
      expect(
        (
          await db.query(
            "select has_function_privilege($1,'save_public_review(text,text,text,text,text,int)','EXECUTE') as ok",
            [role],
          )
        ).rows[0],
      ).toEqual({ ok: false });
    const save = async (name: string) =>
      (
        await db.query(
          "select save_public_review('ip','qa','landlord',$1,'QA review for test only',3) as state",
          [name],
        )
      ).rows[0];
    expect(await save("QA One")).toEqual({ state: "published" });
    expect(await save("QA Two")).toEqual({ state: "published" });
    expect(
      (await db.query("select display_name from rental_reviews where state='published'")).rows,
    ).toEqual([{ display_name: "QA Two" }]);
    await db.exec("update rental_reviews set state='hidden' where author_hash='qa'");
    expect(await save("QA Three")).toEqual({ state: "pending" });
    const claim = async (id: string) =>
      (
        await db.query<{ batch: unknown }>(
          "select take_device_push($1,gen_random_uuid(),100) as batch",
          [id],
        )
      ).rows[0].batch;
    expect(await claim("00000000-0000-4000-8000-000000000002")).toBeNull();
    expect(await claim(base.id)).toMatchObject([{ title: "QA", prefs: { push_enabled: false } }]);
    expect(await claim(base.id)).toBeNull();
    await call("notify");
    await db.exec(
      "update community_forms set starts_at=now()+interval '1 hour'; select rentalos_private.notify_surveys()",
    );
    const notices = async () =>
      (await db.query("select count(*)::int as n from myr_notifications where kind='survey'"))
        .rows[0];
    expect(await notices()).toEqual({ n: 0 });
    await db.exec(
      "update community_forms set starts_at=null; select rentalos_private.notify_surveys();select rentalos_private.notify_surveys()",
    );
    expect(await notices()).toEqual({ n: 1 });
    await call("pause");
    expect(
      (await db.query("select take_device_push(null,gen_random_uuid(),100) as batch")).rows[0],
    ).toEqual({ batch: [] });
  } finally {
    await db.close();
  }
}, 30000);
