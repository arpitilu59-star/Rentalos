import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const tenant = "11111111-1111-4111-8111-111111111111";
const landlord = "22222222-2222-4222-8222-222222222222";
const claim = (role: string | null) => db.query("select claim_primary_role($1) as portal", [role]);
const signIn = (id: string) => db.query("select set_config('request.uid', $1, false)", [id]);
beforeAll(async () => {
  await db.exec(`create schema auth; create role anon; create role authenticated;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
    create type public.myr_role as enum ('landlord','tenant','super_admin');
    create table profiles(id uuid primary key, full_name text, primary_role text);
    create table myr_user_roles(user_id uuid, role myr_role, unique(user_id,role));
    create policy "own myr roles insert" on myr_user_roles for insert with check(auth.uid() = user_id);
    create table myr_subscriptions(landlord_id uuid unique, plan text);
    create table myr_user_profiles(user_id uuid primary key, display_name text);
    create table properties(owner_id uuid); create table tenants(tenant_user_id uuid);
    insert into profiles values ('${tenant}', 'Same Name', 'tenant'), ('${landlord}', 'Same Name', 'landlord');
    insert into properties values ('${landlord}'); insert into tenants values ('${tenant}');
    insert into myr_subscriptions values ('${landlord}','premium');`);
  await db.exec(readFileSync("supabase/migrations/20261211000001_portal_memberships.sql", "utf8"));
});
afterAll(() => db.close());

it("opens both portals in either order with one membership each and preserves first role and plan", async () => {
  for (const [id, original, other] of [[tenant, "tenant", "landlord"], [landlord, "landlord", "tenant"]]) {
    await signIn(id);
    expect((await claim(other)).rows).toEqual([{portal: other}]);
    await Promise.all([claim(original), claim(other), claim(original)]);
    expect((await db.query("select role from myr_user_roles where user_id=$1 order by role::text", [id])).rows)
      .toEqual([{role: "landlord"}, {role: "tenant"}]);
    expect((await db.query("select primary_role from profiles where id=$1", [id])).rows).toEqual([{primary_role:original}]);
  }
  expect((await db.query("select owner_id from properties")).rows).toEqual([{owner_id:landlord}]);
  expect((await db.query("select tenant_user_id from tenants")).rows).toEqual([{tenant_user_id:tenant}]);
  expect((await db.query("select plan from myr_subscriptions where landlord_id=$1",[landlord])).rows).toEqual([{plan:"premium"}]);
});

it("accepts only an authenticated tenant or landlord membership", async () => {
  await signIn(tenant);
  for (const role of ["super_admin", "", null]) await expect(claim(role)).rejects.toThrow("Invalid role");
  await signIn("");
  await expect(claim("tenant")).rejects.toThrow("Not authenticated");
});
