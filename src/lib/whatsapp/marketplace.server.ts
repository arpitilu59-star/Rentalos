import { createHash, randomUUID } from "node:crypto";
import { getAdmin } from "./db";
import { isVacancyRequest, roomInMessage } from "./partner-operations";
import type { Role } from "./conversation.server";

type DB = Awaited<ReturnType<typeof getAdmin>>;
type Kind = "results"|"request"|"visibility"|"draft";
const fingerprint=(val:unknown)=>createHash("sha256").update(JSON.stringify(val)).digest("hex");
const price=(n:number)=>"₹"+Number(n).toLocaleString("en-IN",{maximumFractionDigits:2});
function flows(db:DB,user:string,role:Role){
  const query=(kind:Kind)=>db.from("wa_chat_flows").select("state,version")
    .eq("user_id",user).eq("role",role).eq("kind",kind).gt("expires_at",new Date().toISOString());
  return {
    async read<T>(kind:Kind){
      const {data,error}=await query(kind).maybeSingle();
      if(error)throw Error("Flow unavailable");
      return data as {state:T;version:string}|null;
    },
    async put(kind:Kind,state:object){
      const version=randomUUID();
      const {error}=await db.from("wa_chat_flows").upsert({user_id:user,role,kind,state,version,
        expires_at:new Date(Date.now()+(kind==="draft"?7*86400:600)*1000).toISOString()});
      if(error)throw Error("Could not save preview");
      return version.slice(0,8);
    },
    async take(kind:Kind,version:string){
      const {error,data}=await db.from("wa_chat_flows").delete().eq("user_id",user).eq("role",role)
        .eq("kind",kind).eq("version",version).gt("expires_at",new Date().toISOString()).select("version").maybeSingle();
      if(error)throw Error("Preview unavailable");
      return !!data;
    }
  };
}
export async function saveResults(user:string, ids:string[]){
  const f=flows(await getAdmin(),user,"tenant");
  const pending=await f.read("request");
  if(pending)await f.take("request",pending.version);
  await f.put("results",{ids});
}
export function selection(text:string){
  if(/नहीं|मत|\b(mat|not|don't|dont|nahi|nahin|if|cancel|reject|agar)\b/iu.test(text))return null;
  if(!/\b(book|booking|request)\b|बुकिंग|अनुरोध/iu.test(text))return null;
  const options=[/\b(first|pehl\w*|pahl\w*|1)\b|पहल/iu,/\b(second|doosr\w*|dusr\w*|2)\b|दूसर/iu,/\b(third|teesr\w*|tisr\w*|3)\b|तीसर/iu,/\b(fourth|chauth\w*|4)\b|चौथ/iu,/\b(fifth|paanch\w*|5)\b|पाँचव/iu];
  const found=options.map((r,i)=>r.test(text)?i:-1).filter(i=>i>=0);
  return found.length===1?found[0]:null;
}
async function quote(db:DB,user:string,id:string){
  const {data:r,error}=await db.from("rooms").select("id,owner_id,room_number,rent_amount,capacity,occupied_count,occupant_type,myr_deposit,additional_charges,electricity_per_unit,cleaning_amount,water_per_person,properties!inner(name,current_terms_version,terms_summary)")
    .eq("id",id).eq("is_public",true).eq("myr_available",true).eq("properties.is_public_listing",true).maybeSingle();
  if(error)throw Error("Room unavailable");
  if(!r||r.owner_id===user||r.occupied_count>=r.capacity)return null;
  const p=r.properties as unknown as {name:string;current_terms_version:number|null};
  const {data:profile}=await db.from("profiles").select("full_name").eq("id",user).maybeSingle();
  if(!profile?.full_name||String(profile.full_name).trim().length<2)return null;
  const t=await (await import("../mobile-tenant.server")).roomTerms(id);
  if(t.version!==p.current_terms_version|| (t.version!==null && !t.terms))return null;
  const extras=Array.isArray(r.additional_charges)?r.additional_charges.map(c=>c.label+" "+price(c.amount)).join(", "):"";
  const summary=[
    p.name+" · Room "+r.room_number+" · "+(r.capacity-r.occupied_count)+" available · "+(r.occupant_type||"Ask about eligibility"),
    "Rent "+price(t.rent)+" · Listed deposit "+(t.deposit===null?"not specified":price(t.deposit)),
    "Cleaning "+price(r.cleaning_amount??0)+" · Water/person "+price(r.water_per_person??0)+" · Electricity/unit "+price(r.electricity_per_unit??0),
    extras,t.speech || "No published terms attached.",
    ...(t.version==null?[]:t.acks.map((x,i)=>(i+1)+". "+x.label)),
    "This shares your name and linked mobile with the landlord. This is a request only. No payment or allocation."
  ].filter(Boolean).join("\n");
  return {summary,version:t.version,acks:t.acks,name:profile.full_name,hash:fingerprint([r,profile.full_name,t.version,t.speech])};
}
export async function tenantBooking(user:string,phone:string,body:string) {
  const index=selection(body);
  const decision=/^(REQUEST|ACCEPT ALL AND REQUEST|CANCEL REQUEST) ([a-f0-9]{8})$/i.exec(body);
  if(index===null&&!decision)return null;
  const db=await getAdmin(),f=flows(db,user,"tenant");
  if(decision){
    const flow=await f.read<{room:string;hash:string}>("request");
    if(!flow||!flow.version.startsWith(decision[2].toLowerCase()))return "That request expired. Search again.";
    const action=decision[1].toUpperCase();
    if(action==="CANCEL REQUEST"){
      await f.take("request",flow.version);return "Preview cancelled.";
    }
    const q=await quote(db,user,flow.state.room);
    if(!q||q.hash!==flow.state.hash)return "The terms, price or availability changed. Please request a fresh preview.";
    if(action!==(q.version==null?"REQUEST":"ACCEPT ALL AND REQUEST"))return "Read all five acknowledgements and use the exact confirmation in the preview.";
    if(!await f.take("request",flow.version))return "This preview is no longer active.";
    const {createBookingFromApp}=await import("../mobile-tenant.server");
    const result=await createBookingFromApp(user,{room_id:flow.state.room,tenant_name:q.name,tenant_mobile:phone,
      acknowledgements:q.version===null?{}:Object.fromEntries(q.acks.map(a=>[a.key,true])),expected_terms_version:q.version});
    return "Request sent. Tracking ID "+result.booking_id+". Awaiting landlord approval.";
  }
  const results=await f.read<{ids:string[]}>("results");
  const room=results?.state.ids[index!];
  if(!room)return "Search again and choose a room from your latest list.";
  const q=await quote(db,user,room);
  if(!q)return "Cannot request this room. Check availability and your profile name.";
  if(q.summary.length>3600)return "Review the full terms before requesting at https://www.rentalos.in/myr/room/"+room;
  const ref=await f.put("request",{room,hash:q.hash});
  return q.summary+"\nIf you agree, type "+(q.version===null?"REQUEST ":"ACCEPT ALL AND REQUEST ")+ref+" or CANCEL REQUEST "+ref+". Expires in 10 minutes.";
}

export async function visibilityChange(user:string,body:string) {
  if(/\b(?:not|don't|dont|nahi|mat|if|unless|agar)\b|नहीं|मत\s|अगर|\?/iu.test(body))return null;
  const decision=/^(PUBLISH|PAUSE|CANCEL LISTING) ([a-f0-9]{8})$/i.exec(body);
  const room=roomInMessage(body);
  const hide=/\b(pause|hide|unpublish)\b|हटाओ|छिपाओ/iu.test(body);
  const show=/\b(publish|republish|resume)\b|प्रकाशित/iu.test(body);
  if(!decision&&(!room||hide===show))return null;
  const db=await getAdmin(),f=flows(db,user,"landlord");
  const saved=decision?await f.read<{id:string;hash:string;show:boolean}>("visibility"):null;
  if(decision&&(!saved||!saved.version.startsWith(decision[2].toLowerCase())))return "This listing preview expired.";
  if(saved&&decision?.[1].toUpperCase()==="CANCEL LISTING"){
    await f.take("visibility",saved.version);return "Listing preview cancelled.";
  }
  let q=db.from("rooms").select("id,room_number,property_id,rent_amount,capacity,occupied_count,is_public,myr_available,myr_deposit,properties!inner(name,current_terms_version)").eq("owner_id",user).eq("properties.owner_id",user);
  q=saved?q.eq("id",saved.state.id):q.eq("room_number",room!);
  const {data,error}=await q.limit(2);
  if(error||data?.length!==1)return "I could not identify one room. Check the room number and property.";
  const r=data[0], label=(r.properties as unknown as {name:string}).name+" · Room "+r.room_number;
  const publish=saved?saved.state.show:show;
  if(publish&&r.occupied_count>=r.capacity)return "This room is full.";
  if(r.is_public===publish)return label+(publish?" is already published.":" is already paused.");
  const action=publish?"PUBLISH":"PAUSE";
  const {listingChecklist,publishListing}=await import("../mobile-landlord.server");
  if(publish){
    const left=(await listingChecklist(user,r.id)).items.filter(i=>!i.done);
    if(left.length)return "Complete these items first: "+left.map(i=>i.label).join(", ");
  }
  if(!saved){
    const ref=await f.put("visibility",{id:r.id,show:publish,hash:fingerprint(r)});
    return label+" · "+price(r.rent_amount)+" · "+(r.capacity-r.occupied_count)+" available.\n"+
      (publish?"Make the listing public?":"Hide this room from search? The property also disappears if this was its last listing.")+
      "\nType "+action+" "+ref+" or CANCEL LISTING "+ref;
  }
  if(action!==decision?.[1].toUpperCase()||saved.state.hash!==fingerprint(r)||!(await f.take("visibility",saved.version)))return "Request a fresh preview before making changes.";
  await publishListing(user,{room_id:r.id,publish});
  const {data:updated}=await db.from("rooms").select("is_public,myr_available,properties!inner(is_public_listing)").eq("id",r.id).eq("owner_id",user).maybeSingle();
  if(!updated||updated.is_public!==publish)return "I could not confirm the new status.";
  if(!publish)return label+" is paused.";
  if(!updated.myr_available||!(updated.properties as unknown as {is_public_listing:boolean}).is_public_listing)return "Saved. Public availability is pending.";
  return label+" is live. https://www.rentalos.in/myr/room/"+r.id;
}

type PgDraft = {
  property?:string; number?:string; beds?:number; rent?:string; basis?:"bed"|"room";
  occupancy?:"boys"|"girls"|"anyone"; deposit?:number; electricity?:number; amenities?:string[];
  pin?: {lat:number;lng:number};
};
export function pgFields(text:string,previous:PgDraft={}) {
  const d={...previous};
  const t=text.replace(/(\d),(?=\d)/g,"$1").replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406));
  const name=/(?:\bproperty\s*[:=]\s*|(?:mein|में)\s+)([^,\n]{2,90}?\bpg)\b/iu.exec(t)?.[1];
  if(name)d.property=name.trim();
  const number=roomInMessage(t);
  if(number && /\d/.test(number))d.number=number;
  const beds=/(\d{1,2})\s*(?:beds?\b|बेड)/iu.exec(t)?.[1]??(/\b(?:do|two)\s+beds?\b|दो बेड/iu.test(t)?"2":undefined);
  if(beds)d.beds=Number(beds);
  const rent=/(?:rent|kiraya|किराया)\s*[:=]?\s*₹?\s*(\d{2,7}(?:\.\d{1,2})?)|(\d{2,7}(?:\.\d{1,2})?)\s*(?:rent|kiraya|किराया)/iu.exec(t);
  const beforeDeposit=t.split(/deposit|security|जमा/iu)[0];
  const inline=/₹?\s*(\d{2,7}(?:\.\d{1,2})?)\s*(?:per bed|\/bed|प्रति बेड)/iu.exec(beforeDeposit);
  if(rent||inline)d.rent=rent?.[1]||rent?.[2]||inline?.[1];
  if(/per bed|\/bed|प्रति बेड/iu.test(beforeDeposit))d.basis="bed";
  else if(/whole room|poore room|total rent|पूरे कमरे/iu.test(beforeDeposit))d.basis="room";
  const dep=/(?:deposit|जमा)\s*[:=]?\s*₹?\s*(\d{1,7})\b/iu.exec(t);
  if(dep)d.deposit=Number(dep[1]);
  const rate=/(?:electricity|bijli|बिजली)\s*[:=]?\s*₹?\s*(\d{1,3}(?:\.\d{1,2})?)/iu.exec(t);
  if(rate)d.electricity=Number(rate[1]);
  const occupancy=/\b(boys|girls|anyone)\b/i.exec(t)?.[1]?.toLowerCase();
  if(occupancy)d.occupancy=occupancy as PgDraft["occupancy"];
  const amenities=["WiFi","cooler","attached bathroom","parking","geyser"].filter(x=>t.toLowerCase().includes(x.toLowerCase()));
  if(amenities.length)d.amenities=Array.from(new Set([...(d.amenities||[]),...amenities]));
  return d;
}

// A pending draft must not turn an unrelated account query into a room edit.
export function draftCommand(body:string) {
  if (isVacancyRequest(body) || /\b(?:bills?|paid|payment|balance|collection|due[s]?|overdue|baaki|baki|bakaya|meter|reading|total collection|pending|maintenance|rent status)\b|बिल|बाकी|बकाया|मीटर|भुगतान/iu.test(body)) return null;
  if (/\b(?:pause|publish|republish|hide)\b/i.test(body)) return null;
  if (/\b(?:add room|list room|new pg|new listing|create listing|start listing|nayi listing|listing banao|listing bana do)\b|नई लिस्टिंग|लिस्टिंग बनाओ/iu.test(body) ||
    (/\b(?:listing|list karo)\b|लिस्टिंग/iu.test(body) && (/\bpg\b|पीजी/iu.test(body) || roomInMessage(body))) ||
    /^(?:listing|listing draft|लिस्टिंग)$/iu.test(body)) return "begin";
  if (/^(?:property\s*[:=]|rent|per bed|whole room|total rent|boys|girls|anyone|deposit|bijli|electricity|wifi|do beds|[1-9]\d? beds|किराया|प्रति बेड)/iu.test(body) ||
    /^(?:room|कमरा)\s*[\d०-९][\w-]*(?:\s*$|[,.]|\s+(?:rent|boys|girls|anyone|with|\d+\s*beds))/iu.test(body)) return "edit";
  return null;
}

export async function pgDraft(user:string,body:string,pin?:PgDraft["pin"]) {
  if(/\b(?:nahi|mat|never|not|except|dont|agar|if)\b|नहीं|मत\s/iu.test(body))return null;
  const command=draftCommand(body);
  const begin=command==="begin";
  const confirm=/^(SAVE ROOM|CANCEL DRAFT) ([\da-f]{8})$/i.exec(body);
  if(!command&&!confirm&&!pin)return null;
  const db=await getAdmin(),f=flows(db,user,"landlord");
  const old=await f.read<PgDraft>("draft");
  if(!old&&!begin&&!confirm)return null;
  if(confirm){
    if(!old||!old.version.startsWith(confirm[2].toLowerCase()))return "That preview expired. Ask for your listing draft.";
    if(confirm[1].toUpperCase()==="CANCEL DRAFT"){
      await f.take("draft",old.version);return "Draft cancelled. No listing was published.";
    }
  }
  const d=pgFields(body,old?.state);
  if(pin&&Number.isFinite(pin.lat)&&Number.isFinite(pin.lng)&&Math.abs(pin.lat)<=90&&Math.abs(pin.lng)<=180&&pin.lat&&pin.lng)d.pin=pin;
  if(old&&!begin&&!confirm&&JSON.stringify(d)===JSON.stringify(old.state))return null;
  const {pgRent}=await import("../property-types");
  const cost=d.beds&&d.rent&&d.basis?pgRent(d.beds,d.rent,d.basis):null;
  const {data:props,error}=await db.from("properties").select("name,id,city").eq("owner_id",user).eq("property_type","pg");
  if(error)throw Error("Could not check your properties");
  const matches=(props??[]).filter(p=>String(p.name).toLowerCase()===d.property?.toLowerCase());
  const existing=matches.length===1?matches[0]:null;
  const label=[d.property,d.number&&"Room "+d.number,d.beds&&d.beds+" beds",cost&&price(cost.bed)+"/bed · "+price(cost.room)+" total per month",
    d.occupancy,d.electricity!=null?"Electricity "+price(d.electricity)+"/unit":null,d.deposit!=null?"Listed deposit "+price(d.deposit):null,
    d.amenities?.join(", "),d.pin?"Pin saved for reference only. GPS verification is separate.":null].filter(Boolean).join("\n");
  const missing=!d.property?"Enter the exact PG name, for example Property: Sunrise PG":
    !existing?"I need one matching PG in your account. New properties require a complete verified address before publishing.":
    !d.number?"Which room? Example: Room 204": !d.beds?"How many beds? Example: 2 beds":
    !d.rent?"What is the rent? Example: Rent 6500 per bed":!d.basis?"Per bed or whole room?":
    !cost?"Check the bed count and rent. The total must split into exact paise.":
    !d.occupancy?"Who can stay? Reply boys, girls or anyone.":
    d.electricity==null?"Enter the electricity rate per unit, for example Bijli 9.":d.deposit==null?"Enter the listed deposit, including zero.":"";
  if(confirm&&old&&existing&&cost&&!missing){
    const {count,error:lookup}=await db.from("rooms").select("id",{head:true,count:"exact"}).eq("owner_id",user)
      .eq("property_id",existing.id).eq("room_number",d.number);
    if(lookup||count!==0)return "Could not add a unique room. Check your existing room numbers.";
    if(!await f.take("draft",old.version))return "This preview was already used.";
    const landlord=await import("../mobile-landlord.server");
    const saved=await landlord.saveRoom(user,{property_id:existing.id,room_number:d.number,capacity:d.beds,
      rent_amount:cost.bed,occupant_type:d.occupancy,room_size:d.beds===1?"single_room":"shared_room",electricity_per_unit:d.electricity});
    await landlord.saveListing(user,{room_id:saved.id,deposit:d.deposit,amenities:d.amenities??[]});
    return "Private room saved. ID "+saved.id+". Send ‘Publish room "+d.number+"’ to check readiness and review publication.";
  }
  const ref=await f.put("draft",d);
  return "Private draft · "+ref+"\n"+label+"\n"+(missing||"Save this room privately under "+existing?.name+" in "+existing?.city+"? Type SAVE ROOM "+ref)+
    "\nCANCEL DRAFT "+ref+" discards this draft. Nothing is public.";
}
