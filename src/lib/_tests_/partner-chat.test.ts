import {describe,it,expect,vi,afterEach} from "vitest";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {Webhook} from "standardwebhooks";
import {actionConfirmation,containsName,expenseAmount,partnerIntent} from "../whatsapp/partner-intents";
import {handlePhoneHook} from "../whatsapp/phone-auth.server";
import {documentAction} from "../digilocker.server";

vi.mock("../whatsapp/db",()=>({getAdmin:async()=>({})}));
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("landlord messages",()=>{
 it("understands everyday requests and keeps a confirmation tied to a specific message",()=>{
   expect(partnerIntent("Ravi ka bill banao")).toBe("bill");
   expect(partnerIntent("Repair ka 500 kharcha add karo")).toBe("expense");
   expect(containsName("Ravinder ka bill banao","Ravi")).toBe(false);
   expect(expenseAmount("Repair ka ₹2,500.50 kharcha add karo")).toBe(2500.5);
   expect(expenseAmount("room 3 ka 500 kharcha add karo")).toBeNull();
   expect(actionConfirmation("haan abc123ef")).toEqual({accept:true,reference:"abc123ef"});
   expect(actionConfirmation("maybe")).toBeNull();
 });
 it("links only provider-confirmed numbers, keeps opt-out and detaches a superseded number",async()=>{
   const db=new PGlite();
   try{
     await db.exec(`create schema auth; create role anon; create role authenticated; create role service_role;
       create table auth.users(id uuid primary key,phone text,phone_confirmed_at timestamptz);
       create table public.whatsapp_links(user_id uuid primary key,phone_e164 text unique,verified boolean,opted_in boolean,last_verified_at timestamptz);`);
     await db.exec(readFileSync("supabase/migrations/20261130000001_partner_chat.sql","utf8"));
     await db.exec("insert into auth.users values('00000000-0000-4000-8000-000000000001','919000000001',null)");
     expect((await db.query("select * from whatsapp_links")).rows).toHaveLength(0);
     await db.exec("update auth.users set phone_confirmed_at=now()");
     expect((await db.query("select verified,opted_in from whatsapp_links")).rows[0]).toEqual({verified:true,opted_in:false});
     await db.exec("update whatsapp_links set opted_in=true;update auth.users set phone='919000000002'");
     expect((await db.query("select phone_e164,opted_in from whatsapp_links")).rows).toEqual([{phone_e164:"+919000000002",opted_in:false}]);
   }finally{await db.close();}
 });
 it("rejects unsigned OTP requests and uses the destination signed by Supabase",async()=>{
   const key=Buffer.alloc(32,3).toString("base64");
   for(const [k,v] of Object.entries({WHATSAPP_PHONE_LOGIN_ENABLED:"true",META_OTP_ACCESS_TOKEN:"test",META_OTP_PHONE_NUMBER_ID:"test",META_WHATSAPP_AUTH_TEMPLATE:"test",SUPABASE_SMS_HOOK_SECRET:"v1,whsec_"+key}))vi.stubEnv(k,v);
   const fetcher=vi.fn(async()=>Response.json({messages:[{id:"fixture"}]}));vi.stubGlobal("fetch",fetcher);
   const body=JSON.stringify({user:{phone_change:"919000000002"},sms:{otp:"123456",phone:"919000000001"}});
   const uri="https://example.test/hook";
   expect((await handlePhoneHook(new Request(uri,{method:"POST",body}))).status).toBe(401);
   expect(fetcher).not.toHaveBeenCalled();
   const now=new Date();const headers={"webhook-id":"fixture","webhook-timestamp":String(Math.floor(+now/1000)),"webhook-signature":new Webhook(key).sign("fixture",now,body)};
   expect((await handlePhoneHook(new Request(uri,{method:"POST",body,headers}))).status).toBe(200);
   expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string,RequestInit])[1].body)).to).toBe("919000000001");
   const documented=JSON.stringify({user:{phone:"+919000000003"},sms:{otp:"654321"}});
   const signed={...headers,"webhook-signature":new Webhook(key).sign("fixture",now,documented)};
   expect((await handlePhoneHook(new Request(uri,{method:"POST",body:documented,headers:signed}))).status).toBe(200);
   expect(JSON.parse(String((fetcher.mock.calls[1] as unknown as [string,RequestInit])[1].body)).to).toBe("919000000003");
 });
 it("binds the DigiLocker callback to the initiating RentalOS account before exchanging the code",async()=>{
   for(const k of ["CLIENT_ID","CLIENT_SECRET","ISSUER_ID","DOCUMENT_TYPE","DOCUMENT_LABEL"])vi.stubEnv("DIGILOCKER_"+k,"test");
   const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
   const start=await documentAction("alice","start",{client:"web"});
   expect(String(start.url)).toContain("code_challenge_method=S256");
   await expect(documentAction("bob","finish",{state:start.state,code:"fixture"})).rejects.toThrow("expired");
   expect(fetcher).not.toHaveBeenCalled();
 });
});
