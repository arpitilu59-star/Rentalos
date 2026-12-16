import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,it} from "vitest";
import * as tenant from "../../../mobile/src/lib/notification-destination";
import * as partner from "../../../landlord/src/lib/notification-destination";
import {releaseFor} from "../../../mobile/src/lib/release";

const owner="11111111-1111-4111-b111-111111111111",room="22222222-2222-4222-b222-222222222222";
it("resolves the correct form, room, chat and payment destination, never a substring of RentalOS",()=>{
 for (const mod of [tenant,partner]){
  for (const role of ["tenant","landlord"] as const){
   const path="/survey?form="+room;
   expect(mod.notificationDestination({title:"RentalOS",link:path},role)).toBe(path);
   expect(mod.publicFormUrl(path,true)).toBe("https://www.rentalos.in"+path+"&source=app&lang=hi");
   expect(mod.notificationDestination({link:"https://www.rentalos.in/review"},role)).toBe("/review");
   expect(mod.notificationDestination({link:"https://other.example/review",title:"RentalOS"},role)).toBeNull();
   expect(mod.publicFormUrl("/survey?form=xxx&evil",false)).toBeNull();
   expect(mod.notificationDestination({kind:"app_update",link:"/#android-apps"},role)).toBe("/app-update");
  }
  expect(mod.notificationDestination({link:"/meters"},"landlord")).toBe("/money?tab=meters");
  expect(mod.notificationDestination({link:"/payment-verify"},"landlord")).toBe("/money?tab=verify");
  expect(mod.notificationDestination({link:"/myr/room/"+room},"tenant")).toBe("/room/"+room);
  expect(mod.notificationDestination({link:"/myr/roommate-chat?t="+room},"tenant")).toBe("/chat/"+room);
 }
});
it("rejects corrupt and older Android updates",()=>{
 const pkg="in.rentalos.app", r={version:"1.5.0",code:9,size:1000000,sha256:"a".repeat(64)};
 expect(releaseFor({[pkg]:r},pkg,8)).toEqual(r);
 expect(releaseFor({[pkg]:r},pkg,9)).toBeNull();
 expect(()=>releaseFor({[pkg]:{...r,sha256:""}},pkg,7)).toThrow();
});
it("blocks a non-tenant, future move-in and unrelated room, scopes broadcasts and retries once",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
  create role anon;create role authenticated;create role service_role;create schema auth;create schema rentalos_private;
  create function auth.uid() returns uuid language sql as $$select '${owner}'::uuid$$;
  create table tenants(tenant_user_id uuid,room_id uuid,active boolean,move_in_date date);
  create table room_reviews(room_id uuid,tenant_user_id uuid,id uuid,rating int,body text,matched_expectations boolean,created_at timestamptz,unique(room_id,tenant_user_id));
  create table push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid,token text);
  create table notification_prefs(user_id uuid,push_enabled boolean,account boolean);
  create table myr_notifications(id uuid primary key default gen_random_uuid(),user_id uuid,kind text,title text,body text,link text,created_at timestamptz default now(),push_sent_at timestamptz);
  create table admin_users(active boolean,user_id uuid,role text);
  create table community_forms(id uuid,featured boolean,accepting boolean,starts_at timestamptz,ends_at timestamptz);`);
  for(const file of ["20261212000001_device_push_delivery","20261216000002_stay_reviews_and_announcements"])await db.exec(readFileSync("supabase/migrations/"+file+".sql","utf8"));
  const save=()=>db.query("select save_stay_review($1,5,'Great',true)",[room]);
  await expect(save()).rejects.toThrow(/current tenant/);
  await db.exec(`insert into tenants values ('${owner}','${room}',true,current_date+2)`);
  await expect(save()).rejects.toThrow(/current tenant/);
  await db.exec("update tenants set move_in_date=current_date-2");
  await save();await save();
  expect((await db.query("select * from room_reviews")).rows.length).toBe(1);
  await expect(db.query("select save_stay_review(gen_random_uuid(),5,'No',false)")).rejects.toThrow(/current tenant/);
  const send=()=>db.query("select admin_broadcast($1,$2,'tenant','Test','Body','review',false)",[owner,room]);
  await expect(send()).rejects.toThrow(/administrator/);
  await db.exec(`insert into admin_users values(true,'${owner}','root_owner');insert into push_tokens(user_id,token,app_role) values('${owner}','t','tenant'),('${owner}','l','landlord'),('${room}','off','tenant');insert into notification_prefs values('${room}',false,false)`);
  await send();await send();
  expect((await db.query("select token,link from claim_device_push(100,gen_random_uuid())")).rows).toEqual([{token:"t",link:"/review"}]);
 }finally{await db.close()}
},60000);
