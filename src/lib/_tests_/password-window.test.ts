import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("shares five failures across clients, expires only old attempts and releases verified recoveries", async () => {
  const db = new PGlite();
  const first = randomUUID();
  const other = randomUUID();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key, email text, is_sso_user boolean default false, encrypted_password text);`);
    await db.exec(readFileSync("supabase/migrations/20261213000000_password_attempt_window.sql", "utf8"));
    await db.query("insert into auth.users (id,email) values ($1,'owner@example.test'),($2,'peer@example.test')", [first, other]);
    const reserve = async (email = "OWNER@example.test", id = randomUUID()) => {
      const r = await db.query<{ ok: boolean }>("select public.reserve_password_attempt($1,$2) as ok", [email, id]);
      return r.rows[0].ok;
    };
    const success = randomUUID();
    expect(await reserve(undefined, success)).toBe(true);
    await db.query("select public.release_password_attempt($1)", [success]);
    const attempts = await Promise.all(Array.from({ length: 6 }, () => reserve()));
    expect(attempts.filter(Boolean)).toHaveLength(5);
    expect(await reserve("peer@example.test")).toBe(true);
    await db.query("update rentalos_private.password_attempts set attempted_at = now() - interval '5 hours' where id = (select id from rentalos_private.password_attempts where account_id=$1 limit 1)", [first]);
    expect(await reserve()).toBe(true);
    expect(await reserve()).toBe(false);
    await db.query("update auth.users set encrypted_password='changed' where id=$1", [first]);
    expect(await reserve()).toBe(true);
    for (const role of ["anon","authenticated"]) {
      const row = await db.query<{ ok: boolean }>("select has_function_privilege($1,'public.reserve_password_attempt(text,uuid)','execute') as ok", [role]);
      expect(row.rows[0].ok).toBe(false);
    }
  } finally { await db.close(); }
});
