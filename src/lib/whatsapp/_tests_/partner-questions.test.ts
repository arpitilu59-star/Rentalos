import {beforeEach, describe, expect, it, vi} from "vitest";
import {partnerChat} from "../partner-chat.server";
import {question} from "../conversation.server";
import {partnerIntent} from "../partner-intents";
import {draftCommand} from "../marketplace.server";
import {activationChallenge, ownNumber} from "../device.server";

const mock = vi.hoisted(()=>({from:vi.fn(), rpc:vi.fn(), properties:vi.fn(), draft:vi.fn()}));
vi.mock("../db",()=>({getAdmin:async()=>({from:mock.from,rpc:mock.rpc})}));
vi.mock("../../mobile-landlord.server",()=>({listProperties:mock.properties,billDraft:mock.draft}));
const tenant = (name:string,num:string)=>({
  name,id:name,room_id:num,rooms:{room_number:"Room "+num,properties:{name:"Gulmohar"}},
});
let tenants = [tenant("Anita","09"),tenant("Aman","099")];
const ask = (body:string)=>partnerChat("owner","+919000000111","qa",body);
beforeEach(()=>{
  vi.resetAllMocks();
  tenants = [tenant("Anita","09"),tenant("Aman","099")];
  mock.properties.mockResolvedValue({properties:[{name:"Gulmohar",rooms:[
    {room_number:"Room 09",rent_amount:5000,capacity:1,occupied:1},
    {room_number:"099",rent_amount:6400,capacity:2,occupied:0},
    {room_number:"301",rent_amount:7300,capacity:2,occupied:1},
  ]}]});
  mock.from.mockImplementation((table:string)=>{
    const filters:Record<string,unknown>={};
    const query={
      eq:(key:string,value:unknown)=>{ filters[key]=value;return query; },
      order:()=>query,select:()=>query,
      limit:async()=>{
        expect(filters.owner_id).toBe("owner");
        if(table==="tenants"){
          expect(filters.active).toBe(true);
          expect(filters["rooms.owner_id"]).toBe("owner");
          return {data:tenants};
        }
        expect(table).toBe("bills");
        expect(filters).toMatchObject({tenant_id:"Anita",room_id:"09",archived:false});
        return {data:[{rent_period_start:"2026-11-01",rent_period_end:"2026-11-30",due_date:"2026-11-05",total_amount:5400,rent_amount:5000,electricity_amount:400,amount_paid:1000}]};
      },
    };
    return query;
  });
});
describe("conversational Partner requests",()=>{
  it.each(["Abhi mera tenant kon h","mere kirayedaar ka naam kya hai","मेरे किरायेदार कौन हैं","Who are my tenants?"])("%s",async text=>{
    const result=await ask(text);
    expect(result.text).toContain("Anita");
    expect(result.text).toContain("Aman");
    expect(result.actionId).toBeUndefined();
  });
  it.each(["Room 09 mein kon rehta h","Who lives in room 09?","रूम ०९ में कौन रहता है"])("%s",async text=>{
    const result=await ask(text);
    expect(result.text).toContain("Anita");
    expect(result.text).not.toContain("Aman");
  });
  it.each(["Bhare hue room dikhao","occupied rooms","कौन से कमरे भरे हैं"])("%s",async text=>{
    const result=await ask(text);
    expect(result.text).toContain("Room 09");
    expect(result.text).toContain("Room 301");
    expect(result.text).not.toContain("099");
    expect(mock.properties).toHaveBeenCalledWith("owner");
  });
  it("follows a single tenant into a read-only bill question and rechecks active ownership",async()=>{
    const first=await ask("room 09 me kon h");
    expect(first.focusTenant).toBe("Anita");
    const follow=()=>partnerChat("owner","+919000000111","qa","uska bill bhejo",undefined,false,first.focusTenant);
    expect((await follow()).text).toContain("4,400");
    tenants=tenants.slice(1);
    expect((await follow()).text).not.toContain("4,400");
    expect(mock.draft).not.toHaveBeenCalled();
  });
  it("includes partial PG availability in a vacancy search",async()=>{
    const result=await ask("Khali rooms dikhao");
    expect(result.text).toContain("099");
    expect(result.text).toContain("301");
    expect(result.text).not.toContain("Room 09 ·");
  });
  it.each(["yaar jaldi se na room 09 ka jo bill tha wo bej muje zara","09 ka bill chahiye","room no. 09 bill","room 09 ka bill bej muje","mujhe room 09 ka bill bhej do","send me the bill for room 09","कमरा ०९ का बिल मुझे भेजो"])("%s only retrieves a recorded bill",async text=>{
    expect(question(text,{kind:"dues",room:"099"})).toBeNull();
    expect(draftCommand(text)).toBeNull();
    const result=await ask(text);
    expect(result.text).toContain("Anita");
    expect(result.text).toContain("4,400");
    expect(result.text).not.toContain("Aman");
    expect(result.actionId).toBeUndefined();
    expect(mock.draft).not.toHaveBeenCalled();
  });
  it("clarifies two tenants, a missing person, or a request for another recipient",async()=>{
    expect((await ask("Room 09 aur room 099 ka bill dikhao")).text).toContain("Kaunsa room");
    expect((await ask("Aman room 09 ka bill dikhao")).text).toContain("match nahi");
    tenants.push(tenant("Kiran","09"));
    expect((await ask("room 09 ka bill bej muje")).text).toContain("Kiran");
    expect((await ask("Ravi ka bill banao")).text).toContain("Anita");
    expect((await ask("room 09 ka bill tenant ko bhejo")).text).toContain("nahi bheja");
    expect(partnerIntent("Room 09 ka bill mat banao")).toBe("unknown");
    expect(mock.draft).not.toHaveBeenCalled();
  });
});
describe("activation",()=>{
  it("normalizes the same Indian contact number from either app",async()=>{
    for(const phone of ["9000000111","91 9000000111","+91 9000000111"])expect(ownNumber(phone)).toBe("+919000000111");
    mock.rpc.mockResolvedValue({data:true});
    for(const role of ["tenant","landlord"]){
      const r=await activationChallenge("user",{role,phone:"9000000111"});
      expect(r.nonce).toMatch(/^[0-9a-f]{64}$/);
      expect(mock.rpc).toHaveBeenCalledWith("wa_begin_activation",expect.objectContaining({_phone:"+919000000111",_user:"user",_role:role}));
    }
  });
  it("does not blame the user's account when the role service is down",async()=>{
    mock.rpc.mockResolvedValue({error:{code:"42501"}});
    await expect(activationChallenge("user",{role:"landlord",phone:"9000000111"})).rejects.toThrow(/temporarily unavailable/);
  });
});
