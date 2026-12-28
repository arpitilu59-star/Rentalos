import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect } from "vitest";
import { parseRoster, header, indianPhone } from "../pg-roster";
import { optoutKind, dispatchPg } from "../pg-invites.server";
const owner = randomUUID(),
  member = randomUUID(),
  stranger = randomUUID();
let db: PGlite;
const sql = async (s: string, p: unknown[] = []) => (await db.query(s, p)).rows;
async function rpc(fn: string, op: string, body: object, user = owner) {
  const query =
    fn === "delivery" ? "select pg_delivery($1,$2) as r" : "select pg_" + fn + "($3,$1,$2) as r";
  const args = [op, JSON.stringify(body)];
  if (fn !== "delivery") args.push(user);
  return (await db.query<{ r: Record<string, unknown> }>(query, args)).rows[0].r;
}
const delivery = (op: string, data: object) => rpc("delivery", op, data);
const resident = (op: string, d: object = {}, user = member) => rpc("resident", op, d, user);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    "create role anon;create role authenticated;create role service_role;create schema auth;" +
      "create table auth.users(id uuid primary key,phone text,phone_confirmed_at timestamptz);" +
      "create table whatsapp_links(user_id uuid,phone_e164 text,verified boolean,last_verified_at timestamptz);" +
      "create table myr_user_roles(user_id uuid,role text);create table properties(id uuid primary key,owner_id uuid,name text, property_type text);" +
      "create table rooms(id uuid primary key default gen_random_uuid(),property_id uuid,owner_id uuid,room_number text,capacity int,rent_amount numeric,occupant_type text,is_public boolean,myr_available boolean,unique(property_id,room_number));" +
      "create table tenants(id uuid primary key default gen_random_uuid(),owner_id uuid,room_id uuid,name text,phone text,persons int,move_in_date date,active boolean,tenant_user_id uuid,email text,lease_end_date date,gender text,tenant_code text);create function public.generate_tenant_code() returns text language sql as $$ select gen_random_uuid()::text $$;",
  );
  await db.exec(readFileSync("supabase/migrations/20261226000002_pg_invites.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261228000002_pg_scoped_dispatch.sql", "utf8"));
  await sql(
    "insert into myr_user_roles values ($1,'landlord'),($2,'tenant'),($3,'tenant'),($3,'landlord')",
    [owner, member, stranger],
  );
  await sql("insert into auth.users values ($1,null,null),($2,'918888888888',now())", [
    member,
    stranger,
  ]);
}, 60000);
afterAll(async () => {
  await db.close();
});
let offset = 0;
async function site(total: number, eligible: number) {
  const property = randomUUID();
  const phones = Array.from({ length: total }, () => "+916000" + String(++offset).padStart(6, "0"));
  await sql("insert into properties values($1,$2,'Test PG','pg')", [property, owner]);
  const rooms = Array.from({ length: Math.ceil(total / 5) }, (_, i) => ({
    room: String(i + 101),
    beds: ["A", "B", "C", "D", "E"],
    rent: 3500,
  }));
  const manage = (op: string, params: object = {}, actor = owner) =>
    rpc("manage", op, { property, ...params }, actor);
  await manage("beds", { rooms });
  await sql(
    "insert into pg_permissions(property_id,phone,actor,source,evidence) select $1,unnest($2::text[]),$3,'admission','Test-only fixture'",
    [property, phones.slice(0, eligible), owner],
  );
  const rows = parseRoster(
    phones
      .map((phone, i) =>
        [
          "Test " + i,
          phone,
          rooms[Math.floor(i / 5)].room,
          rooms[0].beds[i % 5],
          "2026-01-01",
        ].join(","),
      )
      .join("\n"),
  );
  const preview = await manage("preview", { rows });
  expect(preview.ready).toBe(eligible);
  const approve = () => manage("approve", { rows, fingerprint: preview.fingerprint });
  return { property, phones, rows, manage, approve };
}
const identify = async (phone: string) =>
  sql("update auth.users set phone=$1,phone_confirmed_at=now() where id=$2", [phone, member]);
const first = async () =>
  ((await resident("pending")).invites as { id: string; revision: number }[])[0];
it("handles leading zeroes, Excel, UTF-8, shared phones, malformed dates and both halves of duplicates", () => {
  const rows = parseRoster(
    header +
      '\n"सीमा, A",09876543210,009,A,2026-02-28\nBob\t+91 98765 43210\t009\tB\t2026-02-30\nC,7000000001,009,A,2026-01-01',
  );
  expect(rows[0].room).toBe("009");
  expect(rows[0].name).toBe("सीमा, A");
  expect(rows.every((r) => r.issue.length)).toBe(true);
  expect(indianPhone("1234567890")).toBe("");
  expect(indianPhone("09876543210")).toBe("+919876543210");
  expect(parseRoster("x,missing,09,,bad")[0].issue).toBeTruthy();
  expect(optoutKind("Galat number!")).toBe("wrong");
  expect(optoutKind(" opt out ")).toBe("stop");
  expect(optoutKind("start")).toBeNull();
});
it("approves 50 once, filters unknown beds, blocks a different owner and protects the roster", async () => {
  const s = await site(50, 50);
  await expect(s.manage("progress", {}, stranger)).rejects.toThrow();
  expect((await s.manage("preview", { rows: [{ ...s.rows[0], bed: "X" }] })).blocked).toBe(1);
  expect(await s.approve()).toEqual({ queued: 50, saved: 50 });
  expect(await s.approve()).toEqual({ queued: 0, saved: 0 });
  expect((await s.manage("preview", { rows: s.rows })).assigned).toBe(50);
  expect(JSON.stringify(await s.manage("progress"))).not.toContain(s.phones[0]);
  expect(await sql("select count(distinct grant_id)::int n from pg_outbox")).toEqual([{ n: 50 }]);
  expect(
    await sql("select tenant_user_id from tenants where tenant_user_id is not null"),
  ).toHaveLength(0);
  const data = { digest: "a".repeat(64) };
  const scope = {property:s.property,actor:owner,kind:"owner"};
  expect(await delivery("take", {...data,scope:{...scope,actor:stranger}})).toBeNull();
  expect(await delivery("take", {...data,scope:{...scope,property:randomUUID()}})).toBeNull();
  const row = await delivery("take", {...data,scope});
  expect(row.job).toBeTruthy();
  await delivery("result", { job: row.job, stage: "retry" });
  const other = await delivery("take", { digest: "b".repeat(64) });
  await delivery("result", { job: other.job, stage: "unknown" });
  await delivery("status", { provider: "wamid.test", stage: "sent", job: other.job });
  await identify(String(other.phone));
  const grant = await first();
  await expect(resident("accept", grant, stranger)).rejects.toThrow();
  expect(await Promise.all([resident("accept", grant), resident("accept", grant)])).toEqual([
    { joined: true },
    { joined: true },
  ]);
  for (const stage of ["delivered", "delivered", "sent", "failed"])
    await delivery("status", { provider: "wamid.test", stage });
  expect(await sql("select stage from pg_outbox where id=$1", [other.job])).toEqual([
    { stage: "delivered" },
  ]);
  expect(JSON.stringify(await s.manage("progress"))).toContain("Joined");
  expect(await first()).toBeUndefined();
});
it("queues 48, then one after verified consent. STOP, wrong number, edit, dispute, expiry and move-out invalidate access", async () => {
  const s = await site(50, 48);
  expect((await s.approve()).queued).toBe(48);
  await identify(s.phones[48]);
  for (let i = 0; i < 2; i++) await resident("consent", { property: s.property, agree: true });
  expect(
    await sql(
      "select count(*)::int n from pg_outbox o join pg_targets t on t.id=o.grant_id where t.property_id=$1",
      [s.property],
    ),
  ).toEqual([{ n: 49 }]);
  const invite = await first();
  for (const stage of ["stop", "stop", "wrong"])
    await delivery("optout", { phone: s.phones[48], event: stage, stage });
  await expect(resident("accept", invite)).rejects.toThrow();
  for (const [i, change] of ["phone='changed'", "active=false", "dispute", "expired"].entries()) {
    await identify(s.phones[i]);
    const target = await first();
    if (change === "dispute") await resident("dispute", target);
    else if (change === "expired")
      await sql("update pg_grants set expires_at=now()-interval '1 hour' where id=$1", [target.id]);
    else await sql("update tenants set " + change + " where phone=$1", [s.phones[i]]);
    await expect(resident("accept", target)).rejects.toThrow();
    if (change === "expired") {
      await resident("renew");
      await s.manage("review", { id: target.id });
      await expect(resident("accept", target)).rejects.toThrow();
    }
  }
});
it("keeps 500 assignments unique and limits the worker when disabled", async () => {
  const s = await site(500, 500);
  expect((await s.approve()).queued).toBe(500);
  expect((await s.manage("progress")).people).toHaveLength(500);
  expect(await dispatchPg()).toBe(0);
}, 60000);
it("requires reviewed exclusions, respects room restrictions, protects existing occupants and skipped rows", async () => {
  const s = await site(3, 3);
  await sql("update rooms set occupant_type='girls' where property_id=$1", [s.property]);
  const rows = s.rows.map((r, i) => ({ ...r, gender: i === 0 ? "male" : "female" }));
  const result = await s.manage("preview", { rows });
  expect(result.blocked).toBe(1);
  await expect(s.manage("approve", { rows, fingerprint: result.fingerprint })).rejects.toThrow();
  expect(
    await s.manage("approve", { rows, fingerprint: result.fingerprint, validOnly: true }),
  ).toEqual({ saved: 2, queued: 2 });
  await expect(
    s.manage("beds", { rooms: [{ room: "101", beds: ["X"], rent: 1 }] }),
  ).rejects.toThrow();
  expect(await sql("select count(*)::int n from tenants where phone=$1", [s.phones[0]])).toEqual([
    { n: 0 },
  ]);
});
it("fails safely after three transient errors and supports explicit opt-in after withdrawal", async () => {
  const s = await site(1, 1);
  await s.approve();
  await identify(s.phones[0]);
  await resident("withdraw");
  await resident("consent", { property: s.property, agree: true });
  const invite = await first();
  expect(invite.revision).toBe(2);
  await sql("update pg_outbox set due_at=now()+interval '1 day' where grant_id<>$1", [invite.id]);
  for (let k = 0; k < 3; k++) {
    await sql("update pg_outbox set due_at=now() where grant_id=$1", [invite.id]);
    const j = await delivery("take", { digest: String(k).repeat(64) });
    expect(j.phone).toBe(s.phones[0]);
    await delivery("result", { job: j.job, stage: "retry" });
  }
  expect(
    await sql("select stage from pg_outbox where grant_id=$1 and revision=2", [invite.id]),
  ).toEqual([{ stage: "failed" }]);
});
