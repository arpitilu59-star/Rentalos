import {expect,it,vi} from "vitest";
import sharp from "sharp";
import {matchesReading,checkMeterPhoto} from "../tenant-meter-ocr.server";
import {nearest} from "../nearby.server";
it("checks a readable meter crop against the typed reading and refuses unclear evidence",async()=>{
 const img=await sampleMeter();
 expect(await checkMeterPhoto(img,123456)).toBe(true);
 expect(await checkMeterPhoto(img,123455)).toBe(false);
 expect(await checkMeterPhoto(Buffer.from("bad"),0)).toBe(false);
 expect(matchesReading("1234\n12345",85,1234)).toBe(false);
 expect(matchesReading("00123.4",89,123.4)).toBe(true);
 expect(matchesReading("123.4",62,123.4)).toBe(false);
},30000);
it("returns only the closest place of each type within range",()=>{
 const b={amenity:"bank",name:"B"};
 expect(nearest({lat:0,lon:0},[{lat:0.02,lon:0,tags:b},{lat:0.01,lon:0,tags:b},{center:{lat:4,lon:4},tags:{amenity:"hospital"}},{center:{lat:0.001,lon:0},tags:{amenity:"atm"}}])).toEqual([{category:"ATM",metres:111,name:""},{category:"Bank",name:"B",metres:1112}])
});


import {makeAdmin, type DB} from "./fake-admin";
import {proofPhotos} from "../proof-photos.server";
vi.mock("../whatsapp/db",()=>({getAdmin:async()=>client}));
let client: ReturnType<typeof makeAdmin>;
async function sampleMeter(){return await sharp(Buffer.from('<svg width="420" height="128" xmlns="http://www.w3.org/2000/svg"><rect width="420" height="128" fill="white"/><text x="30" y="97" font-family="Arial" font-size="90">123456</text></svg>')).jpeg().toBuffer();}

it("keeps a tenant photo pending until the correct owner approves it, then drafts from the two readings",async()=>{
 const {meterSubmit}=await import("../mobile-tenant.server");
 const partner=await import("../mobile-landlord.server");
 const room="00000000-0000-4000-8000-000000000003", tenant_id="00000000-0000-4000-8000-000000000004";
 const db:DB={
  tenants:[{id:tenant_id,tenant_user_id:"resident",name:"QA",active:true,owner_id:"owner",room_id:room,
    persons:1,initial_reading:123400,rent_share:5000,move_in_date:"2025-01-01",
    rooms:{room_number:"204",electricity_per_unit:10,rent_amount:6000}}],
  meter_readings:[{room_id:room,owner_id:"owner",reading:123430}],
  bills:[{tenant_id,room_id:room,owner_id:"owner",total_amount:350,amount_paid:0,status:"pending"}],
 };
 client=makeAdmin(db,{rpc:{decide_meter_submission: args=>{
    const s=db.meter_submissions.find(r=>r.id===args._id && r.owner_id===args._owner);
    if(!s || s.status!=="pending" || !args._approve)throw new Error("Reading unavailable");
    s.status="approved";s.approved_reading=s.reading;
    db.meter_readings.unshift({room_id:room,owner_id:s.owner_id,reading:s.reading});
    return {status:"approved"};
 }}});
 const body={tenant_id,reading:123456,photo_base64:(await sampleMeter()).toString("base64")};
 await expect(meterSubmit("stranger",body)).rejects.toThrow("Forbidden");
 await expect(meterSubmit("resident",{...body,reading:123457})).rejects.toThrow(/clear close-up/);
 await meterSubmit("resident",body);
 const submission=db.meter_submissions[0];
 submission.status="pending";
 expect(submission.photo_path).toContain("owner/"+room+"/");
 expect(db.myr_notifications[0].user_id).toBe("owner");
 await expect(meterSubmit("resident",body)).rejects.toThrow(/waiting/);
 const action={id:submission.id,approve:true};
 await expect(partner.decideMeter("stranger",action)).rejects.toThrow();
 const before=await partner.billDraft("owner",{tenant_id});
 expect(before.curr_reading).toBe(123430);
 await partner.decideMeter("owner",action);
 expect(db.myr_notifications.at(-1)?.user_id).toBe("resident");
 const draft=await partner.billDraft("owner",{tenant_id});
 expect(draft).toMatchObject({prev_reading:123430,curr_reading:123456,previous_dues:0,rent_amount:5000});
 expect(db.bills).toHaveLength(1);
 const saved=await partner.createBill("owner",{tenant_id,...draft});
 expect(saved.total).toBe(5260);
 expect(db.bills[1].electricity_amount).toBe(260);
 await expect(partner.createBill("owner",{tenant_id,...draft})).rejects.toThrow();
},30000);

it("uses one signing request for the queue and associates only valid paths",async()=>{
 const createSignedUrls=vi.fn(async (paths:string[])=>({data:paths.slice().reverse().map(path=>({path,signedUrl:"signed/"+path}))}));
 const fake={storage:{from:()=>({createSignedUrls})}};
 const evidence=["owner/1/a.jpg","owner/1/b.jpg","owner/1/../b.jpg","other/1/a.jpg"].map(path=>({path,folder:"owner/1"}));
 const links=await proofPhotos(fake as unknown as Parameters<typeof proofPhotos>[0],"meter-photos",evidence);
 expect(createSignedUrls).toHaveBeenCalledOnce();
 expect(links.size).toBe(2);
 expect(links.get("owner/1/a.jpg")).toBe("signed/owner/1/a.jpg");
});
