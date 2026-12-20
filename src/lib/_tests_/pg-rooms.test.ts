import { expect, it, vi } from "vitest";
import { unitNumber, locationSearch, addressIssue, bedSummary, meterShare, pgRent } from "../property-types";
import { partnerIntent } from "../whatsapp/partner-intents";
import { roomOnlyBill } from "../whatsapp/partner-operations";
import { eligibleRoommates } from "../roommate-eligibility.server";

const { admin } = vi.hoisted(() => ({admin: vi.fn()}));
vi.mock("../whatsapp/db",()=>({getAdmin: admin}));

it("uses one per-bed price and doesn't round up the whole room",()=>{
  expect(pgRent(2,"12000","room")).toEqual({bed:6000, room:12000});
  expect(pgRent(2,"6000","bed")).toEqual({bed:6000, room:12000});
  expect(pgRent(3,"100","room")).toBeNull();
  expect(pgRent(2.5,"100")).toBeNull();
  expect(bedSummary(2,1)).toBe("2 beds · 1 occupied · 1 available");
});

it("splits meter consumption and conserves every paise",()=>{
  expect(meterShare(25,10,2,0)).toEqual({units:12.5,amount:125});
  expect([0,1,2].map(i=>meterShare(1,10,3,i).amount)).toEqual([3.34,3.33,3.33]);
  expect(meterShare(25,10,1)).toEqual({units:25,amount:250});
  expect(()=>meterShare(1,1,2,2)).toThrow();
});

it("needs a GPS point and all six manual fields, plus city and street",()=>{
  const a={area:"Sector B",landmark:"Park",locality:"Central",district:"Jaipur",state:"Rajasthan",pincode:"302020"};
  const check=(d:unknown,lat:number|null=26.9)=>addressIssue(d,"Jaipur","Plot 4",lat,75.8);
  expect(check(a)).toBeNull();
  expect(check(a,null)).toMatch(/GPS/);
  for(const key of Object.keys(a)) expect(check({...a,[key]:" "})).toBeTruthy();
  expect(check({...a,pincode:"012345"})).toMatch(/PIN/);
});

it("only a compatible open room in a mutual thread can be shared",async()=>{
  const me={user_id:"a",gender:"male"}, peer={user_id:"b",gender:"male"};
  const room={occupant_type:"boys",is_public:true,myr_available:true,capacity:2,occupied_count:1};
  const stays=[{tenant_user_id:"a",room_id:"one",rooms:room}];
  const thread={requester_id:"a",recipient_id:"b",status:"pending",shared_by:"",shared_room_id:""};
  admin.mockResolvedValue({from:()=>({select:()=>({
    in:()=>({eq:async()=>({data:stays})}), or:async()=>({data:[thread]})
  })})});
  const match=async()=>eligibleRoommates(me,[peer]);
  expect((await match())[0].can_invite).toBe(false);
  thread.status="active";
  expect((await match())[0].can_invite).toBe(true);
  peer.gender="female";
  expect(await match()).toEqual([]);
  peer.gender="male";
  room.occupied_count=2;
  expect(await match()).toEqual([]);
  room.occupied_count=1;
  thread.shared_by="a";thread.shared_room_id="one";
  expect((await eligibleRoommates(peer,[me]))[0].invited_room_id).toBe("one");
  thread.status="blocked";
  expect(await match()).toEqual([]);
  thread.status="active";
  stays.push({tenant_user_id:"b",room_id:"two",rooms:{...room,occupant_type:"girls"}});
  expect(await match()).toEqual([]);
});

it("recognises normal PG chat without treating a named bill as a batch",()=>{
  for(const s of ["room 204 ke dono bill banao","कमरा २०४ के दोनों बिल बनाओ","make separate bills for room 204"]){
    expect(partnerIntent(s)).toBe("bill");
    expect(roomOnlyBill(s)).toBe(true);
  }
  expect(roomOnlyBill("Ravi room 204 ka bill bana do")).toBe(false);
});

it("keeps room identifiers and Hindi search terms intact",()=>{
  expect(unitNumber("Room Room 009")).toBe("009");
  expect(unitNumber("Roommate 104")).toBe("Roommate 104");
  expect(locationSearch("जयपुर")).toContain('city.ilike."%Jaipur%"');
  expect(locationSearch("Mansarovar")).toContain('location_details->>locality.ilike."%Mansarovar%"');
  expect(locationSearch("%_*")).not.toContain("%%");
  expect(locationSearch("पुणे")).toContain("पुणे");
});
