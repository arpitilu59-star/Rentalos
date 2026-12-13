import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("wakes on new inbox events, coalesces a burst, consumes each wake once and retries lost requests", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema rentalos_private; create schema net; create schema cron;
      create table myr_notifications(id int, push_sent_at timestamptz, created_at timestamptz default now());
      create table push_deliveries(available_at timestamptz);
      create table net.calls(body jsonb);
      create function net.http_post(url text, body jsonb, timeout_milliseconds int) returns bigint language sql as
        'insert into net.calls(body) values ($2) returning 1::bigint';
      create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
    `);
    const sql = readFileSync("supabase/migrations/20261213000001_device_push_wakeup.sql", "utf8");
    await db.exec(sql.replace(/^create extension[^;]+;/gm, ""));
    await db.exec("insert into myr_notifications(id) values (1)");
    expect((await db.query("select * from net.calls")).rows).toHaveLength(0);
    await db.exec("update rentalos_private.device_push_wakeup set enabled=true; insert into myr_notifications(id) values (2),(3); insert into myr_notifications(id) values (4)");
    const calls = await db.query<{nonce:string}>("select body->>'nonce' as nonce from net.calls");
    expect(calls.rows).toHaveLength(1);
    const consume = () => db.query<{accepted:boolean}>("select consume_device_push_wakeup($1) as accepted", [calls.rows[0].nonce]);
    expect((await consume()).rows[0].accepted).toBe(true);
    expect((await consume()).rows[0].accepted).toBe(false);
    await db.exec("update rentalos_private.device_push_wakeup set issued_at=now()-interval '3 minutes'; select rentalos_private.wake_device_push()");
    expect((await db.query("select * from net.calls")).rows).toHaveLength(2);
    expect((await db.query("select has_function_privilege('authenticated','consume_device_push_wakeup(uuid)','execute') as allowed")).rows[0]).toEqual({allowed:false});
  } finally {await db.close();}
});
