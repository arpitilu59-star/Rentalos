import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
const owner = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table settings(owner_id uuid, electricity_per_unit numeric, water_per_person numeric, cleaning_amount numeric);
    create table meter_readings(id uuid default gen_random_uuid(), room_id uuid,owner_id uuid,reading numeric,reading_date date,created_at timestamptz);
    create table rooms(id int primary key,owner_id uuid,water_per_person numeric,cleaning_amount numeric,rent_amount numeric);
    create table tenants(id int primary key, room_id int, owner_id uuid, active boolean, rent_share numeric);
    create table bills(id uuid primary key default gen_random_uuid(),room_id int default 1, tenant_id int default 1,
      owner_id uuid default '${owner}',bill_kind text default 'monthly',rent_amount numeric default 6000,
      electricity_amount numeric default 0,water_amount numeric default 0,cleaning_amount numeric default 0,
      other_charges numeric default 0,other_charges_note text, previous_dues numeric default 0,total_amount numeric,
      rent_period_start date default '2026-01-01',rent_period_end date default '2026-02-01',
      prev_reading numeric,curr_reading numeric,units_consumed numeric,archived boolean default false,
      status text default 'pending',amount_paid numeric default 0,paid_at timestamptz);
    create table payments(id uuid primary key default gen_random_uuid(),owner_id uuid, bill_id uuid,
      amount numeric,method text,note text,verification_status text,verified_at timestamptz,verified_by uuid);
    insert into rooms values(1,'${owner}',0,0,7500),(2,'${other}',0,0,6000);
    insert into tenants values(1,1,'${owner}',true,6000),(2,1,'${owner}',true,6000),(3,2,'${other}',true,6000);
    insert into bills(total_amount) values (102);
  `);
  for(const file of ["20261129000000_room_additional_charges","20261217000001_rent_advance_credit"]) {
    await db.exec(readFileSync("supabase/migrations/"+file+".sql","utf8"));
  }
},30000);
afterAll(async () => db?.close());

const row = async (sql: string) => (await db.query<Record<string,string>>(sql)).rows[0];
describe("Rent settlement", () => {
  it("leaves history alone and applies only one paid advance for the same room, owner and tenant", async () => {
    expect((await row("select total_amount from bills")).total_amount).toBe("102");
    await db.exec(`update rooms set additional_charges='[{"label":"WiFi","amount":250}]' where id=1`);
    const a = await row("insert into bills(bill_kind,electricity_amount,water_amount,previous_dues) values('rent_advance',500,250,300) returning *");
    expect(a.total_amount).toBe("6000");
    expect(a.electricity_amount).toBe("0");
    expect(a.additional_charges).toEqual([]);
    await expect(db.exec("insert into bills(bill_kind) values('rent_advance')")).rejects.toThrow();
    const settle = (tenant=1,room=1,who=owner) => row(`insert into bills(tenant_id,room_id,owner_id,advance_bill_id,electricity_amount)
      values(${tenant},${room},'${who}','${a.id}',340) returning *`);
    await expect(settle()).rejects.toThrow();
    const manual = (amount:number,expected:number) => row(`select post_bill_payment('${owner}','manual',null,'${a.id}',${amount},${expected},'upi')`);
    await manual(2000,0);
    await expect(manual(2000,0)).rejects.toThrow();
    await expect(settle()).rejects.toThrow();
    await manual(4000,2000);
    await expect(settle(2)).rejects.toThrow();
    await expect(settle(3,2,other)).rejects.toThrow();
    const bill=await settle();
    expect(bill.advance_credit).toBe("6000");
    expect(bill.total_amount).toBe("590");
    await expect(settle()).rejects.toThrow();
    await expect(db.exec(`update bills set status='pending',amount_paid=0 where id='${a.id}'`)).rejects.toThrow();
    await expect(db.exec(`delete from bills where id='${bill.id}'`)).rejects.toThrow();
    await expect(db.exec(`update bills set advance_credit=0 where id='${bill.id}'`)).rejects.toThrow();
  });
  it("settles zero dues without requiring any extra payment",async()=>{
    const a=await row(`insert into bills(owner_id,room_id,tenant_id,bill_kind) values('${other}',2,3,'rent_advance') returning id`);
    await db.exec(`select post_bill_payment('${other}','manual',null,'${a.id}',6000,0,'cash')`);
    const bill=await row(`insert into bills(owner_id,room_id,tenant_id,advance_bill_id) values('${other}',2,3,'${a.id}') returning *`);
    expect(bill.status).toBe("paid");
    expect(bill.total_amount).toBe("0");
  });
  it("limits approval to the correct owner, rejects replay and overpayment, and rolls back failures", async () => {
    const bill=await row("insert into bills default values returning id,total_amount");
    const proof=async (amount:number) => row(`insert into payments(owner_id,bill_id,amount,verification_status)
      values('${owner}','${bill.id}',${amount},'submitted') returning id`);
    const decide=(id:string,who=owner,decision="verify")=>row(`select post_bill_payment('${who}','${decision}','${id}') as result`);
    const p=await proof(1000);
    await expect(decide(p.id,other)).rejects.toThrow();
    expect((await decide(p.id)).result).toBe("partial");
    await expect(decide(p.id)).rejects.toThrow();
    const big=await proof(Number(bill.total_amount));
    await expect(decide(big.id)).rejects.toThrow();
    expect((await decide(big.id,owner,"reject")).result).toBe("rejected");
    await expect(decide(big.id)).rejects.toThrow();
    expect((await row(`select amount_paid from bills where id='${bill.id}'`)).amount_paid).toBe("1000");
    expect((await row("select has_function_privilege('authenticated','post_bill_payment(uuid,text,uuid,uuid,numeric,numeric,text,text)','execute') as allowed")).allowed).toBe(false);
  });
});

it("clamps end-of-month anniversaries without drifting from the original day",async()=>{
  const {anniversaryRange,toISODate} = await import("../db");
  const feb=anniversaryRange("2025-01-31",new Date(2025,1,28));
  expect([feb.elecStart,feb.rentStart,feb.rentEnd].map(toISODate)).toEqual(["2025-01-31","2025-02-28","2025-03-31"]);
  const leap=anniversaryRange("2024-01-31",new Date(2024,1,15));
  expect(toISODate(leap.rentStart)).toBe("2024-02-29");
});
