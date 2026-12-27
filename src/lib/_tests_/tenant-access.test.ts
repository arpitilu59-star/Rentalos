import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect } from "vitest";
const owner = randomUUID(),
  other = randomUUID(),
  member = randomUUID(),
  home = randomUUID(),
  room = randomUUID(),
  a = randomUUID(),
  b = randomUUID();
const db = new PGlite();
const call = async (op: string, input: object = {}, id: string | null = owner) =>
  (
    await db.query<{
      r: {
        job: string;
        phone: string;
        queued: number;
        rows: { snapshot: string; stage: string; linked: boolean }[];
      };
    }>("select tenant_access_invites($1,$2,$3) r", [id, op, JSON.stringify(input)])
  ).rows[0].r;
const resident = (id: string, num: string, user: string | null = null) =>
  db.query("insert into tenants values($1,$2,$3,'Resident',$4,true,current_date,null,null,$5)", [
    id,
    owner,
    room,
    num,
    user,
  ]);
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create role service_role;create table myr_user_roles(user_id uuid,role text);create table properties(id uuid,owner_id uuid,name text);create table rooms(id uuid,property_id uuid,owner_id uuid,room_number text);create table tenants(id uuid primary key,owner_id uuid,room_id uuid,name text,phone text,active boolean,move_in_date date,lease_end_date date,email text,tenant_user_id uuid);create table pg_permissions(phone text,withdrawn_at timestamptz);create table whatsapp_links(user_id uuid,phone_e164 text,verified boolean, opted_in boolean,chat_started_at timestamptz);create table pg_grants(tenant_id uuid,state text);create table notification_prefs(user_id uuid,account boolean,quiet_start int,quiet_end int,tz_offset_min int);",
  );
  await db.exec(
    readFileSync("supabase/migrations/20261204000003_manual_tenant_links.sql", "utf8").split(
      "create table public.tenant_account_matches",
    )[0],
  );
  await db.exec(
    readFileSync("supabase/migrations/20261227000001_tenant_access_invites.sql", "utf8"),
  );
  await db.query(
    "insert into myr_user_roles values ($1,'landlord'),($2,'landlord'),($3,'tenant')",
    [owner, other, member],
  );
  await db.query("insert into properties values ($1,$2,'Home')", [home, owner]);
  await db.query("insert into rooms values ($1,$2,$3,'09')", [room, home, owner]);
  await resident(a, "9888888801", member);
  await resident(b, "9888888802");
}, 60000);
afterAll(() => db.close());
it("restricts the entire list to current owner and accepts no guessed recipient", async () => {
  await expect(call("list", {}, member)).rejects.toThrow("Denied");
  expect((await call("list", {}, other)).rows).toEqual([]);
  const rows = (await call("list")).rows;
  expect(rows).toHaveLength(2);
  expect(rows.some((x) => x.linked)).toBe(true);
  expect(JSON.stringify(rows)).not.toContain("98888888");
  await expect(call("queue", { snapshots: rows.map((x) => x.snapshot) })).rejects.toThrow(
    "Permission",
  );
  expect(
    (await call("queue", { requested: true, snapshots: rows.map((x) => x.snapshot) }, other))
      .queued,
  ).toBe(0);
  expect(await call("take")).toBeNull();
});
it("deduplicates equivalent phones, excludes moved residents, checks contact changes and STOP at send time", async () => {
  await resident(randomUUID(), "+91 98888 88801", member);
  const prev = (await call("list")).rows;
  expect(prev.filter((r) => r.stage === "duplicate")).toHaveLength(1);
  await db.query("update tenants set phone=$1 where id=$2", ["9888888803", b]);
  const data = { requested: true, snapshots: prev.map((r) => r.snapshot) };
  expect((await call("queue", data)).queued).toBe(1);
  expect((await call("queue", data)).queued).toBe(0);
  await call("stop", { phone: "+919888888801" }, null);
  expect(await call("take")).toBeNull();
  const selected = { requested: true, snapshots: (await call("list")).rows.map((r) => r.snapshot) };
  expect((await call("queue", selected)).queued).toBe(1);
  await db.query("update tenants set active=false where id=$1", [b]);
  expect(await call("take")).toBeNull();
});
it("does not send during opt-out or double claim, handles uncertain delivery and late webhooks", async () => {
  const uid = randomUUID();
  await resident(randomUUID(), "9888888804", uid);
  await db.query("insert into whatsapp_links values($1,'+919888888804',true,false,now())", [uid]);
  const queue = async () =>
    call("queue", { requested: true, snapshots: (await call("list")).rows.map((x) => x.snapshot) });
  expect((await queue()).queued).toBe(0);
  await db.exec("update whatsapp_links set opted_in=true");
  expect((await queue()).queued).toBe(1);
  expect(await call("take", {}, other)).toBeNull();
  const job = (await call("take")).job;
  expect(await call("take")).toBeNull();
  await call("result", { job, stage: "unknown" });
  expect((await queue()).queued).toBe(0);
  for (const stage of ["read", "delivered", "sent"])
    await call("status", { job, provider: "fixture", stage });
  expect((await call("list")).rows.some((x) => x.stage === "read")).toBe(true);
});
