import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
test("one sign-in, separate tenant and partner contact fields and no cross-user access", async () => {
  const db = new PGlite();
  try {
    const me = randomUUID(),
      other = randomUUID();
    await db.exec(
      "create schema auth;create role authenticated;create role anon;create role service_role;" +
        "create table auth.users(id uuid primary key, raw_user_meta_data jsonb,phone text,phone_confirmed_at timestamptz);" +
        "create table public.myr_user_roles(user_id uuid,role text,unique(user_id,role));" +
        "create table public.profiles(id uuid primary key,full_name text,mobile text);" +
        "grant usage on schema auth to authenticated;grant select on myr_user_roles to authenticated;" +
        "create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;",
    );
    await db.query("insert into auth.users(id) values($1),($2)", [me, other]);
    await db.query("insert into profiles values($1,'Partner','saved'),($2,'Other',null)", [
      me,
      other,
    ]);
    await db.query("insert into myr_user_roles values($1,'landlord'),($1,'tenant')", [me]);
    await db.query("insert into myr_user_roles values($1,'tenant')", [randomUUID()]);
    await db.exec(readFileSync("supabase/migrations/20261226000003_tenant_contacts.sql", "utf8"));
    await db.query(
      "insert into myr_user_roles values($1,'tenant'),($2,'tenant') on conflict do nothing",
      [me, other],
    );
    await db.query("select set_config('app.uid',$1,false)", [me]);
    await db.exec("set role authenticated");
    expect((await db.query("select full_name from tenant_contacts")).rows).toEqual([
      { full_name: "Partner" },
    ]);
    expect(
      (await db.query("update tenant_contacts set full_name='Resident',mobile=null returning id"))
        .rows,
    ).toEqual([{ id: me }]);
    await db.exec("reset role");
    expect(
      (await db.query("select full_name,mobile from profiles where id=$1", [me])).rows,
    ).toEqual([{ full_name: "Partner", mobile: "saved" }]);
    expect(
      (await db.query("select role from myr_user_roles where user_id=$1", [me])).rows.length,
    ).toBe(2);
    expect(
      (await db.query("select full_name from tenant_contacts where id=$1", [other])).rows,
    ).toEqual([{ full_name: null }]);
  } finally {
    await db.close();
  }
}, 60000);
