import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const migration = (name: string) => readFileSync("supabase/migrations/" + name, "utf8");
describe("landlord management and marketplace policies", () => {
  it("checks the parent owner on all four video destinations and both photo destinations", async () => {
    const db = new PGlite();
    try {
      await db.exec(
        "create table rooms(id int,owner_id uuid);create table properties(id int,owner_id uuid);create table myr_listings(id int,landlord_id uuid);create table myr_listing_rooms(id int,listing_id int);create table live_feed_photos(owner_id uuid,room_id int,property_id int);create table live_feed_videos(owner_id uuid,room_id int,property_id int,myr_room_id int,myr_listing_id int)",
      );
      const a = "00000000-0000-4000-8000-000000000001";
      const b = "00000000-0000-4000-8000-000000000002";
      await db.exec(
        `insert into rooms values(1,'${a}');insert into properties values(1,'${a}');insert into myr_listings values(1,'${a}');insert into myr_listing_rooms values(1,1)`,
      );
      await db.exec(migration("20261130000003_media_target_owner.sql"));
      for (const table of ["live_feed_photos", "live_feed_videos"]) {
        const destinations =
          table === "live_feed_photos"
            ? ["room_id", "property_id"]
            : ["room_id", "property_id", "myr_room_id", "myr_listing_id"];
        for (const column of destinations) {
          const insert = "insert into " + table + "(owner_id," + column + ") values($1,1)";
          await db.query(insert, [a]);
          await expect(db.query(insert, [b])).rejects.toThrow("not owned");
        }
      }
    } finally {
      await db.close();
    }
  });
  it("preserves public discovery and confines landlord changes to their own properties and rooms", async () => {
    const db = new PGlite();
    try {
      await db.exec(
        "create schema auth; create role authenticated; create role anon; grant usage on schema auth to authenticated",
      );
      await db.exec(
        "create function auth.uid() returns int language sql stable as $$ select current_setting('test.owner')::int $$",
      );
      await db.exec(
        "create table properties (id int primary key,owner_id int,is_public_listing boolean); create table rooms(id int primary key,owner_id int,property_id int references properties(id),is_public boolean)",
      );
      await db.exec(
        "insert into properties values(11,1,true),(22,2,true),(23,2,false); insert into rooms values(101,1,11,true),(202,2,22,true),(203,2,23,false)",
      );
      await db.exec(
        "alter table properties enable row level security; alter table rooms enable row level security; grant select,insert,update,delete on properties,rooms to authenticated",
      );
      const original = migration("20260522093329_6e05a8ae-2a36-4c63-87c7-689fdf60d921.sql");
      for (const policy of ["own properties all", "own rooms all"]) {
        const match = original.match(new RegExp('CREATE POLICY "' + policy + '"[^;]+;'));
        expect(match).toBeTruthy();
        await db.exec(match![0]);
      }
      await db.exec(migration("20260920000002_publish_independent_of_verification.sql"));
      await db.exec(migration("20261130000002_room_property_owner.sql"));
      await db.exec("set role authenticated");
      for (const owner of [1, 2]) {
        await db.exec("set test.owner = '" + owner + "'");
        expect(
          (await db.query("select id from rooms where owner_id=auth.uid() order by id")).rows,
        ).toEqual(owner === 1 ? [{ id: 101 }] : [{ id: 202 }, { id: 203 }]);
        expect(
          (await db.query("select id from properties where owner_id=auth.uid() order by id")).rows,
        ).toEqual(owner === 1 ? [{ id: 11 }] : [{ id: 22 }, { id: 23 }]);
      }
      await db.exec("set test.owner='1'");
      expect((await db.query("select id from rooms order by id")).rows).toEqual([
        { id: 101 },
        { id: 202 },
      ]);
      expect(
        (await db.query("update rooms set is_public=false where id=202 returning id")).rows,
      ).toEqual([]);
      expect((await db.query("delete from properties where id=22 returning id")).rows).toEqual([]);
      await expect(db.exec("insert into rooms values(102,1,22,false)")).rejects.toThrow(
        /row-level security/,
      );
      await expect(db.exec("update rooms set property_id=22 where id=101")).rejects.toThrow(
        /row-level security/,
      );
      expect(
        (await db.query("update rooms set is_public=false where id=101 returning id")).rows,
      ).toEqual([{ id: 101 }]);
    } finally {
      await db.close();
    }
  });
});
