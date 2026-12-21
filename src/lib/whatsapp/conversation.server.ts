import { getAdmin } from "./db";
import { locationSearch, unitNumber } from "../property-types";
import { roomInMessage } from "./partner-operations";

export type Role = "landlord" | "tenant";
type Room = {id:string; room_number:string; properties:{name:string}};
type Memory = {kind:"dues"|"collection"; room?:string; choices?:string[]};
type Link = {user_id:string;chat_role:Role|null;chat_context?: Memory|null;context_at?:string|null};
const amount = (n:unknown) => "₹"+Number(n).toLocaleString("en-IN",{maximumFractionDigits:2});
const clean = (s:string) => s.normalize("NFKC").replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x966)).trim().toLowerCase();
const all = /sab(?:ka|ke|hi)?\b|all rooms|overall|total portfolio|सबका|सभी/iu;
const prev = /pichh?le|pichhle|last month|previous month|पिछले|पिछला/iu;
export function question(raw:string, memory?:Memory|null) {
  const s=clean(raw);
  if (/नहीं|मत |(?:^|\s)(?:mat|nahi|not|don't|never|refund|approve|generate|bana\w*|add|paid|utr|verify|remind\w*)(?:\s|$)/iu.test(s))return null;
  const r = roomInMessage(s) ?? /(?:^|\s)(\d{1,6}[a-z]?)(?=\s+(?:ka|kaa|ki|ke|mein|में|का|की|के)\b|[?!.]*$)/i.exec(s)?.[1]
    ?? /^(\d+)\s+(?:का|की|के)/u.exec(s)?.[1];
  // A fresh question must not inherit the previous balance or collection intent.
  const topicChanged = /\b(?:bills?|invoice|tenant\w*|tenent\w*|kira\w*dar|kha+li|bhar[ae]|occupied|vacant|meter|repair|maintenance|booking|complaints?|payment|expense|rent|rented|naam|who|kon|kaun)\b|बिल|किरायेदार|खाली|भरे|कौन|मीटर/u.test(s);
  const kind = /collection|collect hua|collected|वसूली|कलेक्शन/.test(s) ? "collection"
    : /(?:ba+a?k[iy]|bakaya|baq[iy]|dues|outstanding|pending rent|overdue|बकाया|बाकी)/.test(s) ? "dues"
    : !topicChanged && memory && (all.test(s)||prev.test(s)||r||memory.choices) ? memory.kind : null;
  if(!kind)return null;
  return {kind, room:r, previous:prev.test(s), all:all.test(s), overdue:/overdue|past due|अतिदेय/.test(s),
    hindi:/[\u0900-\u097f]/.test(s), month:/month|mahin|mahine|महीन|माह/.test(s)};
}
export function monthStart(previous:boolean, now=new Date()){
  const [y,m]=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Kolkata"}).format(now).split("-").map(Number);
  return new Date(Date.UTC(y,m-1-Number(previous),1)).toISOString().slice(0,10);
}

export async function moneyQuestion(link:Link, raw:string) {
  const uid=link.user_id,role=link.chat_role;
  const mem=link.context_at && Date.now()-Date.parse(link.context_at)<600000 ? link.chat_context:null;
  const q=question(raw,mem?.kind==="dues" || mem?.kind==="collection" ? mem : null);
  if(!q || !role) return null;
  const db=await getAdmin();
  const remember=async(ctx:Memory)=>{
    const {error}=await db.from("whatsapp_links").update({chat_context:ctx,context_at:new Date().toISOString()})
      .eq("user_id",uid).eq("chat_role",role);
    if(error)throw Error("Context unavailable");
  };
  let room:Room|undefined;
  if(role==="landlord"&&!q.all){
    let id=q.room;
    const choices=mem?.choices;
    const choice=choices && /^#?([1-9])\.?$/.exec(clean(raw))?.[1];
    if(choice)id=undefined;
    if(!id&&choices&&!choice&&!/collection|baaki|dues|बकाया/iu.test(raw))return "Which property? Reply with the number next to its name.";
    const prior = choice ? choices?.[Number(choice)-1] : !choices&&mem?.kind===q.kind && (q.previous||/wahi|same room|वही/.test(clean(raw))) ? mem.room:undefined;
    if(choice&&!prior)return "Please select a number from the property list.";
    if(id||prior){
      if(id && !/^[a-z\d/-]{1,18}$/iu.test(id))return "Please specify the room number.";
      let query=db.from("rooms").select("id,room_number,properties!inner(name)").eq("owner_id",uid).eq("properties.owner_id",uid);
      if(prior)query=query.eq("id",prior);
      else query=query.or(["","Room ","Room Room ","Unit "].map(p=>'room_number.ilike."'+p+id+'"').join(","));
      const {data,error}=await query.order("id").limit(10);
      if(error)throw Error("Room lookup unavailable");
      const rows=(data??[]) as unknown as Room[];
      if(!rows.length)return "No matching room in your properties. Check the number.";
      const exact=rows.filter(r=>clean(raw).includes(clean(r.properties.name)));
      if(rows.length>1 && exact.length!==1){
        await remember({kind:q.kind,choices:rows.slice(0,9).map(x=>x.id)});
        return "Which property? Reply with its number.\n"+rows.slice(0,9).map((x,i)=>(i+1)+". "+x.properties.name+" · "+x.room_number).join("\n");
      }
      room=exact[0]??rows[0];
    }
  }
  if(role==="tenant"&&(q.kind==="collection"||q.room))return "Ask for your own balance, for example ‘Mera kitna baaki hai?’";
  const label=room ? room.properties.name+" · Room "+unitNumber(room.room_number):role==="tenant"?"Your tenancy":"All properties";
  const args={_user:uid,_room:room?.id??null};
  const month=monthStart(q.previous);
  if(q.kind==="collection"){
    const {data,error}=await db.rpc("wa_collection",{...args,_month:month});
    if(error)throw Error("Collection unavailable");
    await remember({kind:q.kind,room:room?.id});
    return label+" · "+month.slice(0,7)+"\n"+(q.hindi?"सत्यापित भुगतान ":"Verified collections ")+amount(data);
  }
  const {data,error}=await db.rpc("wa_balance",{...args,_role:role,_month:q.month||q.previous?month:null,_late:q.overdue});
  if(error||!data?.[0])throw Error("Could not calculate outstanding amount.");
  await remember({kind:q.kind,room:room?.id});
  const b=data[0];
  return label+(q.month||q.previous?" · "+month.slice(0,7):"")+"\n"+(q.hindi?"बकाया ":"Outstanding ")+amount(b.remaining)+
    (q.hindi?" · बिल ":" · Unpaid bills ")+b.unpaid+(q.hindi?" · समय सीमा पार ":" · Overdue ")+b.late;
}

export async function roomSearch(user:string,raw:string) {
  const s=clean(raw).replace(/(\d),(?=\d)/g,"$1").replace(/\b(\d{1,3}(?:\.\d{1,2})?)k\b/g,(_,n)=>String(Math.round(Number(n)*1000)));
  if(/मत|नहीं|\b(?:not|never|nahi|mat|nhi)\b/iu.test(s))return null;
  if(!/dikha|show|find|chahiye|dhoond|search|दिखा|चाहिए|खोज/.test(s)||!/\b(?:pg|rooms?|flat|apartments?)\b|कमरा|कमरे|पीजी/.test(s))return null;
  const budget=Number(/(?:₹|rs\.?\s*|under\s*|below\s*|upto\s*|up to\s*)\s*(\d{3,7})|(\d{3,7})\s*(?:tak|तक)/.exec(s)?.slice(1).find(Boolean));
  const place=s.replace(/(?:₹|rs\.?)?\s*\d+(?:[.,]\d+)?/gu," ").replace(/\b(?:pg|rooms?|show|me|mein|mai|meine|please|furnished|unfurnished|in|under|up|to|upto|below|find|tak|ka|ki|ke|chahiye|flat|apartments?|dikha\w*|search|for|a)\b|दिखाओ|दिखाएं|में|तक|कमरा|कमरे|पीजी|चाहिए/gu," ").replace(/[^\p{L}\p{M} ]/gu," ").trim();
  if(place.length<2)return "Which city or locality? Example: Jaipur mein ₹7000 tak PG dikhao.";
  const db=await getAdmin();
  let query=db.from("rooms").select("id,room_number,rent_amount,capacity,occupied_count,occupant_type,myr_deposit,myr_amenities,myr_photos,properties!inner(name,city,myr_city,property_type)")
    .eq("is_public",true).eq("myr_available",true).eq("properties.is_public_listing",true)
    .or(locationSearch(place),{referencedTable:"properties"});
  if(/\bpg\b|पीजी/.test(s))query=query.eq("properties.property_type","pg");
  if(budget)query=query.lte("rent_amount",budget);
  const {data,error}=await query.order("rent_amount").limit(40);
  if(error)throw Error("Search unavailable");
  const furnishing=/\b(unfurnished|furnished)\b/.exec(s)?.[1];
  const items=(data??[]).filter(r=>r.occupied_count<r.capacity&&(!furnishing||
    (Array.isArray(r.myr_amenities)&&r.myr_amenities.some(x=>clean(String(x))===furnishing)))).slice(0,5);
  const {saveResults}=await import("./marketplace.server");
  await saveResults(user,items.map(r=>r.id));
  if(!items.length)return "No available matches. Try a nearby locality or change the budget.";
  return items.map((r,i)=>{
    const p=r.properties as unknown as {name:string;property_type:string};
    return (i+1)+". "+p.name+" · "+unitNumber(r.room_number)+" · "+amount(r.rent_amount)+(p.property_type==="pg"?"/bed":"")+
      " · "+(r.capacity-r.occupied_count)+" available · "+(r.occupant_type??"Open")+
      (r.myr_deposit!==null?" · Deposit "+amount(r.myr_deposit):"")+
      (Array.isArray(r.myr_amenities)?" · "+r.myr_amenities.slice(0,5).join(", "):"")+"\nhttps://www.rentalos.in/myr/room/"+r.id;
  }).join("\n\n")+"\nFor a preview send ‘book 1’ or ‘doosre wale ki booking request bhejo’.";
}
