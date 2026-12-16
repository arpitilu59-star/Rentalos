import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("leases only matching devices, preserves receipts on retry, and drops reassigned devices", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table push_tokens(id uuid primary key default gen_random_uuid(), user_id uuid not null, token text not null);
      create table myr_notifications(id uuid primary key default gen_random_uuid(), user_id uuid not null, kind text not null,
        title text not null, body text, link text, created_at timestamptz default now(), push_sent_at timestamptz);
    `);
    await db.exec(readFileSync("supabase/migrations/20261212000001_device_push_delivery.sql", "utf8"));
    const owner = "10000000-0000-0000-0000-000000000001";
    const other = "20000000-0000-0000-0000-000000000002";
    await db.query("insert into push_tokens(user_id, token, app_role) values ($1,'t','tenant'), ($1,'l','landlord'),($1,'legacy',null),($2,'other','landlord')", [owner, other]);
    await db.query("insert into myr_notifications(user_id,kind,title,link) values ($1,'booking','Owner','/bookings'),($1,'booking','Tenant','/myr/bookings')", [owner]);
    const claim = () => db.query<{token:string;title:string;ticket_id:string|null}>("select * from claim_device_push(100,gen_random_uuid())");
    const first = await claim();
    expect(first.rows.map((r) => r.title + "/" + r.token).sort()).toEqual(["Owner/l","Owner/legacy","Tenant/legacy","Tenant/t"]);
    expect((await claim()).rows).toHaveLength(0);
    await db.exec("update push_deliveries set available_at=now(),ticket_id='pending-receipt'");
    await db.query("update push_tokens set user_id=$1 where token='t'", [other]);
    const retry = await claim();
    expect(retry.rows).toHaveLength(3);
    expect(retry.rows.every((r) => r.ticket_id === "pending-receipt" && r.token !== "t")).toBe(true);
    await db.exec("create schema rentalos_private");
    await db.exec(readFileSync("supabase/migrations/20261213000002_phone_notification_check.sql", "utf8"));
    const check = async (uid: string, token: string, role: string) => {
      const result = await db.query<{ status: string }>("select queue_phone_notification_check($1,$2,$3) as status", [uid, token, role]);
      return result.rows[0].status;
    };
    expect(await check(other, "l", "landlord")).toBe("unregistered");
    expect(await check(owner, "l", "tenant")).toBe("unregistered");
    expect(await check(owner, "l", "landlord")).toBe("queued");
    expect(await check(owner, "l", "landlord")).toBe("recent");
    expect((await claim()).rows.map(row => row.token)).toEqual(["l"]);
    const {rows:[access]} = await db.query<{allowed:boolean}>("select has_function_privilege('authenticated','claim_device_push(integer,uuid)','execute') as allowed");
    expect(access.allowed).toBe(false);
  } finally { await db.close(); }
});
