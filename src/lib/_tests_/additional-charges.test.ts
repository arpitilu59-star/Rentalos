import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { AdditionalCharges, chargesTotal } from "../additional-charges";

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated;
    create table settings(owner_id text, electricity_per_unit numeric, water_per_person numeric, cleaning_amount numeric);
    create table rooms(id text primary key,owner_id text,water_per_person numeric,cleaning_amount numeric);
    create table bills(id int generated always as identity primary key,room_id text,owner_id text,bill_kind text default 'monthly',rent_amount numeric default 1000,electricity_amount numeric default 0,water_amount numeric default 0,cleaning_amount numeric default 0,other_charges numeric default 0,other_charges_note text,previous_dues numeric default 0,total_amount numeric);
    insert into settings values('owner',12,80,100);
    insert into rooms values('old','owner',null,150),('other','other-owner',0,0);`);
  await db.exec(
    readFileSync("supabase/migrations/20261129000000_room_additional_charges.sql", "utf8"),
  );
});
afterAll(async () => {
  await db?.close();
});
describe("room additional charges", () => {
  it("validates amounts, names and precision without floating point drift", () => {
    expect(
      chargesTotal([
        { label: "Wi-Fi", amount: 0.1 },
        { label: "Parking", amount: 0.2 },
      ]),
    ).toBe(0.3);
    for (const rows of [
      [{ label: "", amount: 5 }],
      [{ label: "A", amount: -1 }],
      [{ label: "A", amount: Infinity }],
      [{ label: "A", amount: 0.001 }],
      [
        { label: "Wi-Fi", amount: 10 },
        { label: " wi-fi ", amount: 20 },
      ],
    ])
      expect(AdditionalCharges.safeParse(rows).success).toBe(false);
  });
  it("preserves explicit old room rates and moves defaults to the room", async () => {
    const { rows } = await db.query<any>("select * from rooms where id='old'");
    expect(Number(rows[0].water_per_person)).toBe(80);
    expect(Number(rows[0].cleaning_amount)).toBe(150);
    expect(Number(rows[0].electricity_per_unit)).toBe(12);
  });
  it("snapshots the authoritative room charges exactly once and keeps old bills unchanged", async () => {
    await db.exec(
      `update rooms set additional_charges='[{"label":"Wi-Fi","amount":250.5},{"label":"Parking","amount":500}]' where id='old'`,
    );
    const { rows } = await db.query<any>(
      `insert into bills(room_id,owner_id,other_charges,other_charges_note,previous_dues,total_amount,additional_charges) values('old','owner',50,'One-off',100,0,'[]') returning *`,
    );
    const bill = rows[0];
    expect(Number(bill.total_amount)).toBe(1900.5);
    expect(Number(bill.other_charges)).toBe(800.5);
    expect(bill.additional_charges).toHaveLength(2);
    expect(bill.other_charges_note).toContain("Wi-Fi: Rs 250.5");
    await db.exec(
      `update bills set other_charges_note=other_charges_note where id=${bill.id}; update rooms set additional_charges='[]' where id='old'`,
    );
    const saved = (await db.query<any>(`select * from bills where id=${bill.id}`)).rows[0];
    expect(Number(saved.total_amount)).toBe(1900.5);
    expect(saved.additional_charges).toHaveLength(2);
  });
  it("does not add recurring charges to deposits or charge a room owned by someone else", async () => {
    await db.exec(
      `update rooms set additional_charges='[{"label":"Parking","amount":500}]' where id='old'`,
    );
    const { rows } = await db.query<any>(
      `insert into bills(room_id,owner_id,bill_kind,total_amount) values('old','owner','deposit',3000) returning *`,
    );
    expect(Number(rows[0].total_amount)).toBe(3000);
    expect(rows[0].additional_charges).toEqual([]);
    await expect(
      db.exec(`insert into bills(room_id,owner_id) values('other','owner')`),
    ).rejects.toThrow("Room not found");
  });
  it("rejects malformed JSON and invalid amounts even through direct database writes", async () => {
    for (const payload of [
      "{}",
      '[{"label":"Wi-Fi","amount":-1}]',
      '[{"label":"Wi-Fi","amount":"10"}]',
      '[{"label":"Wi-Fi"}]',
      '[{"amount":10}]',
      '[{"label":"A","amount":1},{"label":"a","amount":2}]',
    ]) {
      await expect(
        db.query("update rooms set additional_charges=$1::jsonb where id='old'", [payload]),
      ).rejects.toThrow();
    }
  });
});
