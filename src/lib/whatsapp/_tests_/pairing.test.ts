import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { roomOnlyBill } from "../partner-operations";
import { randomUUID } from "node:crypto";
import { chatURL, handlePairing, startChatPairing } from "../pairing.server";

type Pending = {user_id:string,phone:string,code_hash:string|null,challenge_id:string,attempts:number,sent_at:string};
let row:Pending | null = null;
const { ask, reply, rpc, db } = vi.hoisted(()=>({
  ask:vi.fn(),reply:vi.fn(),rpc:vi.fn(),db:vi.fn(),
}));
vi.mock("../device.server",()=>({consumeActivation:async(_:string,b:{phone:string})=>({role:"tenant",key:"fixture",version:15,phone:b.phone})}));
vi.mock("../db",()=>({getAdmin:db}));
vi.mock("../meta-client",()=>({
  isMetaConfigured:()=>true,sendPairingQuestion:ask,sendTextMessage:reply
}));
const phone = "+919000000001";
beforeEach(()=>{
  vi.stubEnv("META_WHATSAPP_CHAT_NUMBER","919000000002");
  vi.stubEnv("META_APP_SECRET","fixture");
  row=null;
  vi.resetAllMocks();
  ask.mockResolvedValue({ok:true,mocked:false});
  rpc.mockImplementation((name,args)=>{
    if(name==="wa_pair_device_version" && args._version===15){
      row={user_id:args._user,phone:args._phone,challenge_id:args._id,code_hash:"awaiting-chat",
        attempts:0,sent_at:new Date().toISOString()};
      return {data:true};
    }
    if(name==="wa_confirm_device" && row && args._hash===row.code_hash &&
        args._id===row.challenge_id && args._user===row.user_id){
      row.code_hash=null;
      return {data:"verified"};
    }
    throw Error("unexpected confirmation");
  });
  db.mockResolvedValue({rpc,from:(table:string)=>{
    if(table==="wa_mobile_activations"){
      const stub={eq:()=>stub,select:()=>stub,maybeSingle:async()=>({data:{role:"tenant"}})};
      return stub;
    }
    const expected:Record<string,unknown>={};
    let patch:Partial<Pending>|undefined;
    const q={
      select:()=>q,
      eq:(k:string,v:unknown)=>{ expected[k]=v; return q; },
      gt:(k:keyof Pending,v:string)=>{if(String(row?.[k])<=v)expected.invalid=true;return q;},
      lt:(k:keyof Pending,v:number)=>{if(Number(row?.[k])>=v)expected.invalid=true;return q;},
      update:(v:Partial<Pending>)=>{ patch=v;return q; },
      maybeSingle:()=>{
        if(table==="whatsapp_links" || !row || Object.entries(expected).some(([k,v])=>row![k as keyof Pending]!==v))
          return {data:null};
        if(patch) Object.assign(row,patch);
        return {data:{...row}};
      },
    };
    return q;
  }});
});
afterEach(()=>vi.unstubAllEnvs());
async function invite(){
  const {url}=await startChatPairing("signed-in",{phone});
  expect(new URL(url).origin).toBe("https://wa.me");
  expect(url).not.toContain("signed-in");
  return new URL(url).searchParams.get("text")!;
}
it("requires the sender and the private interactive reply, consumes it once and leaves consent separate",async()=>{
  const text=await invite();
  await handlePairing("+919100000000",text,"");
  expect(ask).not.toHaveBeenCalled();
  await handlePairing(phone,text,"");
  await handlePairing(phone,text,"");
  expect(ask).toHaveBeenCalledTimes(1);
  const [,id,nonce]=ask.mock.calls[0];
  const button="rentalos:link:"+id+":"+nonce;
  expect(row?.code_hash).not.toContain(nonce);
  await handlePairing(phone,button,"");
  await handlePairing(phone,"","rentalos:link:"+id+":"+randomUUID());
  await handlePairing("+919100000000","",button);
  expect(rpc).toHaveBeenCalledTimes(1);
  await handlePairing(phone,"",button);
  await handlePairing(phone,"",button);
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(reply).toHaveBeenCalledWith(phone,expect.stringContaining("START"));
});
it("cancels without linking and rejects expired and replaced invitations",async()=>{
  const first=await invite();
  const second=await invite();
  await handlePairing(phone,first,"");
  expect(ask).not.toHaveBeenCalled();
  await handlePairing(phone,second,"");
  const [,id,nonce]=ask.mock.calls[0];
  await handlePairing(phone,"","rentalos:cancel:"+id+":"+nonce);
  await handlePairing(phone,"","rentalos:link:"+id+":"+nonce);
  expect(rpc).toHaveBeenCalledTimes(2);
  const third=await invite();
  row!.sent_at=new Date(Date.now()-601000).toISOString();
  await handlePairing(phone,third,"");
  expect(ask).toHaveBeenCalledTimes(1);
});
it("does not expose a connection button before signed webhooks are available",async()=>{
  vi.stubEnv("META_APP_SECRET","");
  expect(chatURL()).toBeNull();
  await expect(invite()).rejects.toThrow(/not available/);
  expect(rpc).not.toHaveBeenCalled();
});

it("accepts room-only bill requests without ignoring names or negative instructions",()=>{
  expect(roomOnlyBill("room 104 ka bill banao")).toBe(true);
  expect(roomOnlyBill("कमरा १०४ का बिल दिखाओ")).toBe(true);
  expect(roomOnlyBill("Ravi room 104 ka bill banao")).toBe(false);
  expect(roomOnlyBill("Room 104 ka bill mat banao")).toBe(false);
  expect(roomOnlyBill("room 104 aur room 204 ka bill banao")).toBe(false);
});
