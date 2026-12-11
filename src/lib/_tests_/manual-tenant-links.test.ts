import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("links a verified contact pair only after this room's landlord confirms", async () => {
  const db = new PGlite();
  const owner = "11111111-1111-4111-8111-111111111111";
  const user = "22222222-2222-4222-8222-222222222222";
  const room = "33333333-3333-4333-8333-333333333333";
  const tenant = "44444444-4444-4444-8444-444444444444";
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
      create table public.rooms(id uuid primary key, owner_id uuid, room_number text);
      create table public.tenants(id uuid primary key,room_id uuid,owner_id uuid,name text,phone text,email text,active boolean,tenant_user_id uuid);
      create table public.whatsapp_links(user_id uuid primary key,verified boolean,phone_e164 text);
      create table log(user_id uuid,kind text);
      create function public.notify_user(uuid,text,text,text,text) returns void language sql as $$insert into public.log values($1,$2)$$;
      insert into rooms values('${room}','${owner}','09');
      insert into tenants values('${tenant}','${room}','${owner}','Ravi','98765 43210',' Ravi@example.test ',true,null);`);
    await db.exec(readFileSync("supabase/migrations/20261204000003_manual_tenant_links.sql", "utf8"));
    await db.exec(`insert into auth.users values('${user}','ravi@example.test',now(),null,null)`);
    expect((await db.query("select id from tenant_account_matches")).rows).toHaveLength(0);
    await db.exec(`insert into whatsapp_links values('${user}',true,'+919876543210')`);
    const { rows: [m] } = await db.query<{id:string}>("select id from tenant_account_matches");
    expect((await db.query("select * from log")).rows).toHaveLength(1);
    expect((await db.query("select tenant_user_id from tenants")).rows[0]).toEqual({tenant_user_id:null});
    await db.exec(`select set_config('request.uid','${user}',false)`);
    expect((await db.query("select * from list_tenant_account_matches()")).rows).toHaveLength(0);
    await expect(db.query("select decide_tenant_account_match($1,true)", [m.id])).rejects.toThrow();
    await db.exec(`select set_config('request.uid','${owner}',false)`);
    expect((await db.query("select * from list_tenant_account_matches()")).rows).toHaveLength(1);
    await db.exec("update tenants set email='changed@example.test'");
    await expect(db.query("select decide_tenant_account_match($1,true)", [m.id])).rejects.toThrow();
    await db.exec("update tenants set email='ravi@example.test'");
    await db.query("select decide_tenant_account_match($1,true)",[m.id]);
    await db.query("select decide_tenant_account_match($1,true)",[m.id]);
    expect((await db.query("select tenant_user_id from tenants")).rows).toEqual([{tenant_user_id:user}]);
    expect((await db.query("select kind from log order by kind")).rows).toEqual([{kind:"tenant_account_linked"},{kind:"tenant_account_match"}]);
  } finally { await db.close(); }
});
