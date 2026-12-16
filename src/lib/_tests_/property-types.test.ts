import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import {
  fieldsFor,
  nonResidential,
  propertyIssue,
  propertyPayload,
  PROPERTY_TYPES,
} from "../property-types";

it("keeps both native forms aligned with the website and drops stale category fields", () => {
  for (const app of ["landlord", "mobile"])
    expect(readFileSync(app + "/src/lib/property-types.ts", "utf8")).toEqual(
      readFileSync("src/lib/property-types.ts", "utf8"),
    );
  expect(
    propertyPayload("shop", { area: " 750 ", floor: "Ground floor", storage: "Open yard" })
      .listing_details,
  ).toEqual({ area: "750", floor: "Ground floor" });
  for (const area of ["0", "-4", "1e4", "0.0001", "1234567890", "Infinity", ""])
    expect(propertyIssue("shop", { area, floor: "First floor" })).toBeTruthy();
  expect(propertyIssue("unknown", {})).toBeTruthy();
  expect(propertyIssue("flat", {})).toBeTruthy();
  expect(propertyIssue("godown", { area: "50", storage: "Cold storage" })).toBeTruthy();
});

it("validates all property categories in Postgres, including legacy listings and public transitions", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create type myr_listing_type as enum ('pg','room','flat','shared','hostel');
      create table myr_listings(type myr_listing_type);
      create table properties(id int primary key, owner_id int default 1, property_type text default 'pg', source text default 'manual');
      create table rooms(property_id int, owner_id int default 1, room_size text, occupant_type text,
        capacity int default 1, auto_unpublished boolean default false, is_public boolean default false);
      insert into properties(id,property_type) values(0,'flat');
      insert into rooms(property_id,room_size,occupant_type,is_public) values(0,'single_room','anyone',true);
    `);
    await db.exec(
      readFileSync("supabase/migrations/20261216000000_listing_categories.sql", "utf8"),
    );
    await db.exec(
      "update rooms set is_public=false where property_id=0; update rooms set is_public=true where property_id=0",
    );
    let id = 0;
    for (const type of PROPERTY_TYPES) {
      id++;
      const details = Object.fromEntries(
        fieldsFor(type).map((f) => [f.key, f.options?.[0] ?? "150.75"]),
      );
      expect(propertyIssue(type, details)).toBe(null);
      await db.query("insert into properties(id,property_type,listing_details) values ($1,$2,$3)", [
        id,
        type,
        JSON.stringify(details),
      ]);
      await db.query("insert into myr_listings(type,listing_details) values ($1,$2)", [
        type,
        JSON.stringify(details),
      ]);
      if (fieldsFor(type).length)
        await expect(
          db.query("update properties set listing_details='{}' where id=$1", [id]),
        ).rejects.toThrow("PROPERTY_DETAILS_REQUIRED");
      if (!nonResidential(type)) {
        await expect(
          db.query("insert into rooms(property_id,is_public) values ($1,true)", [id]),
        ).rejects.toThrow("ROOM_PROFILE_INCOMPLETE");
        if (type === "flat")
          await expect(
            db.query(
              "insert into rooms(property_id,is_public,room_size,occupant_type) values ($1,true,'shared_room','family')",
              [id],
            ),
          ).rejects.toThrow("ROOM_PROFILE_INCOMPLETE");
        await db.query(
          "insert into rooms(property_id,is_public,room_size,occupant_type) values ($1,true,'1bhk','anyone')",
          [id],
        );
      } else {
        await db.query("insert into rooms(property_id) values ($1)", [id]);
        await db.query("update rooms set is_public=true where property_id=$1", [id]);
        await expect(
          db.query("update properties set property_type='pg',listing_details='{}' where id=$1", [
            id,
          ]),
        ).rejects.toThrow("PROPERTY_TYPE_LIVE");
        await expect(
          db.query("insert into rooms(property_id,owner_id,is_public) values ($1,2,true)", [id]),
        ).rejects.toThrow("PROPERTY_NOT_FOUND");
      }
    }
    for (const area of ["0", "-50", null, 1234, "0.00", "1.123"])
      await expect(
        db.query("insert into properties(id,property_type,listing_details) values (99,'shop',$1)", [
          JSON.stringify({ area, floor: "Ground floor" }),
        ]),
      ).rejects.toThrow("INVALID_PROPERTY_DETAILS");
  } finally {
    await db.close();
  }
}, 30000);
