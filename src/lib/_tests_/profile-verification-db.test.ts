import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const alice = "00000000-0000-4000-8000-000000000001";
const bob   = "00000000-0000-4000-8000-000000000002";
const id    = "00000000-0000-4000-8000-000000000003";

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${alice}'),('${bob}');
    create table whatsapp_links(user_id uuid primary key,phone_e164 text unique,verified boolean,opted_in boolean,last_verified_at timestamptz);
    create table tenant_documents(user_id uuid, doc_type text, storage_path text, status text default 'pending');`);
  await db.exec(readFileSync("supabase/migrations/20261204000002_profile_verification.sql","utf8"));
});
afterAll(async () => { await db.close(); });

describe("profile verification", () => {
  async function result(query: string, values: string[]) {
    return (await db.query<{result: unknown}>("select "+query+" as result",values)).rows[0].result;
  }
  it("binds the challenge to its account and number, rate limits and waits for explicit consent",async()=>{
    const start=(user:string)=>result("start_whatsapp_profile_challenge($1,$2,$3,$4)",[user,"+919000000001",id,"digest"]);
    const confirm=(user:string,hash:string)=> result("confirm_whatsapp_profile_challenge($1,$2,$3)",[user,id,hash]);
    expect(await start(alice)).toBe(true);
    expect(await start(alice)).toBe(false);
    expect(await confirm(bob,"digest")).toBe("expired");
    expect(await confirm(alice,"wrong")).toBe("incorrect");
    expect(await confirm(alice,"digest")).toBe("verified");
    expect(await confirm(alice,"digest")).toBe("expired");
    expect((await db.query("select user_id, verified,opted_in from whatsapp_links")).rows)
      .toEqual([{user_id:alice,verified:true,opted_in:false}]);
    expect(await start(bob)).toBe(true);
    expect(await confirm(bob,"digest")).toBe("claimed");
    expect((await db.query("select user_id from whatsapp_links")).rows).toEqual([{user_id:alice}]);
  });
  it("keeps uploaded documents pending, accepts only reviewed identity and preserves prior reviews",async()=>{
    await db.query("select register_tenant_document($1,'pan',$2)",[alice,alice+"/id.jpg"]);
    expect(await result("tenant_verified($1)",[alice])).toBe(false);
    await expect(db.query("select register_tenant_document($1,'pan',$2)",[alice,alice+"/another.jpg"])).rejects.toThrow("waiting for review");
    await expect(db.query("select register_tenant_document($1,'pan',$2)",[bob,alice+"/id.jpg"])).rejects.toThrow("Invalid upload");
    await db.query("update tenant_documents set status='verified' where user_id=$1",[alice]);
    expect(await result("tenant_verified($1)",[alice])).toBe(true);
    expect(await result("tenant_verified($1)",[bob])).toBe(false);
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select register_tenant_document($1,'pan',$2)",[alice,alice+"/again.jpg"])).rejects.toThrow("permission denied");
      await expect(db.query("select confirm_whatsapp_profile_challenge($1,$2,$3)",[alice,id,"digest"])).rejects.toThrow("permission denied");
    } finally { await db.exec("reset role"); }
  });
});
