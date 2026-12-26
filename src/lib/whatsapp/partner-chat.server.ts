import { meterShare, unitNumber } from "../property-types";
import {paymentReport,paymentCandidate} from "./tenant-payment";
import {meterIntent,matchReading} from "./meter-intent";
import { createHash } from "node:crypto";
import {billingRequest, billMode, lookupCues, type BillMode} from "./partner-intents";
import { actionConfirmation, expenseAmount, normalize, partnerIntent } from "./partner-intents";
import { getAdmin } from "./db";
import * as landlord from "../mobile-landlord.server";
import { chargesTotal } from "../additional-charges";
import {
  isVacancyRequest,
  matchPerson,
  requestedOperation,
  roomInMessage,
  roomOnlyBill,
  lookupRoom,
  previousBillRequest,
  normalizedRoom,
} from "./partner-operations";
import { applyOperation, previewOperation, type PartnerChange } from "./partner-operations.server";

const money = (n: number) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const help = "Aap apne rooms, tenants, rent, meter ya bookings ke baare mein pooch sakte hain. Kisi ek room ke liye uska number bhi likh dein. Bill banane ya paise se juda koi badlav karne se pehle main preview dikhaunga.";
type Command =
  | PartnerChange
  | {kind:"deliver";billId:string;action:"pdf"|"receipt"|"reminder";expected:string}
  | {kind:"tenant_proof";bill_id:string;amount:number;ref:string;description:string}
  | {kind:"meter_photo";id:string;reading:number;room_id:string;tenant_id:string}
  | {kind:"payment_decision";id:string;amount:number;decision:"verify"|"reject";bill_id:string}
  | { kind: "expense"; amount: number; category: string; note: string; spent_on: string }
  | { kind: "pg_bills"; preview: SharedQuote }
  | { kind: "bill"; tenant_id: string; quote: string; mode?:BillMode };
type SharedQuote = {
  room: string; start: string; end: string; from: string; to: string; due: string;
  prev: number; curr: number;
  lines: Array<{id: string; name: string; rent: number; electricity: number; total: number}>;
};
type Reply = { text: string; unknownQuestion?:boolean; actionId?: string;image?:string; focusTenant?:string };
type Draft = Awaited<ReturnType<typeof landlord.billDraft>>;
function billingIssue(d:Draft,mode:BillMode) {
  if(mode==="rent_advance" && d.has_advance) return "Is tenant ka advance bill pehle se hai.";
  if(mode==="final" && d.paid_advance?.amount!==d.rent_amount)
    return "Pura paid advance match nahi hua. Partner app mein payment aur rent check karein.";
  return null;
}
function billDetails(d: Draft,mode:BillMode="monthly") {
  if (mode==="rent_advance") return d.tenant.name+" · Room "+d.room+" · Rent advance "+
    money(d.rent_amount)+" · Due "+d.due_date+". Sirf rent ka bill banega. Payment receive hone par alag se verify karein.";
  const share=meterShare(d.curr_reading-d.prev_reading,d.electricity_per_unit,d.meter_count,d.meter_index);
  const credit = mode==="final" ? d.rent_amount : 0;
  const total =
    d.rent_amount +
    share.amount +
    d.persons * d.water_per_person +
    d.cleaning_amount +
    d.previous_dues +
    chargesTotal(d.additional_charges) - credit;
  return (mode==="final" ? "Final month · Paid advance −"+money(credit)+"\n" : "")+`${d.tenant.name} · Room ${d.room}\n${d.rent_period_start} — ${d.rent_period_end}\nMeter ${d.prev_reading} → ${d.curr_reading} kWh · Electricity ${money(share.amount)}${d.meter_count>1 ? " ("+share.units+" units · "+d.meter_count+" occupants)" : ""}\nRent ${money(d.rent_amount)} · Draft total ${money(total)} · Due ${d.due_date}`;
}
const fingerprint = (draft: Draft) =>
  createHash("sha256").update(JSON.stringify(draft)).digest("hex");

export async function partnerChat(
  uid: string,
  phone: string,
  messageId: string,
  body: string,
  contextId?: string,
  tenantOnly=false,
  recentTenant?:string,
): Promise<Reply> {
  const db = await getAdmin();
  const t = body.slice(0, 600).trim(),
    intentFromPhoto = meterIntent(t),
    answer = actionConfirmation(t) ?? (intentFromPhoto==="review"?{accept:true,reference:undefined}:null);
  async function propose(command: Command, summary: string) {
    const { data, error } = await db
      .from("partner_chat_actions")
      .insert({ user_id: uid, phone_e164: phone, inbound_id: messageId, command })
      .select("id")
      .single();
    if (error) throw new Error("Could not save the confirmation.");
    return {
      actionId: String(data.id),
      text:
        summary +
        "\nIs message par reply karke haan ya cancel likhein. Ya bhejein: haan " +
        String(data.id).slice(0, 8),
    };
  }
  if (/\b(?:not|never|nahi|nahin|mat|dont|don.t|unless|if|agar)\b|मत\s|नहीं|अगर/iu.test(t))
    return {text:"No changes made. Please send only the action you want."};
  const report=paymentReport(t);
  if(report&&!tenantOnly)return {text:"Switch to Tenant to submit your own payment proof."};
  if(report){
    const tenant=await import("../mobile-tenant.server");
    const {bills}=await tenant.myBills(uid);
    const bill=paymentCandidate(bills as Array<{id:string;rooms:{room_number:string};status:string;total_amount:number;amount_paid:number|null;due_date:string}>,report);
    if(!bill)return {text:"Ek hi baaki bill identify nahi hua. Tenant app mein bill chunein aur payment ka proof bhejein."};
    return propose({kind:"tenant_proof",bill_id:bill.id,amount:report.amount,ref:report.ref,description:t.slice(0,300)},
     "Room "+bill.rooms.room_number+" · Due "+bill.due_date+" · "+money(report.amount)+" · UPI ref "+report.ref+". Landlord ko verification ke liye bhejein? Bank se paisa transfer nahi hoga.");
  }
  if(tenantOnly&&!answer)return {text:"Payment ka amount aur UTR likhein. Example: Room 204 paid Rs 6000 UTR 123456789012"};
  if(intentFromPhoto==="photo"&&!tenantOnly){
    const {submissions}=await landlord.listMeters(uid);
    const m=matchReading(submissions,t);
    if(!m||!m.photo)return {text:submissions.length?"Ek pending photo identify nahi hui. Room number likhein. Agar do properties mein same number hai toh Partner app mein photo chunein.":"Koi pending meter photo nahi mili."};
    const prompt=await propose({kind:"meter_photo",id:m.id,tenant_id:m.tenant_id,room_id:m.room_id,reading:m.reading},
      "Room "+m.room+" · "+m.tenant+" · "+m.reading+" kWh. Reading sahi ho toh is photo par reply karein ‘ye sahi hai, bill banao’. Bill pehle review ke liye aayega.");
    return {...prompt,image:m.photo};
  }
  if (answer) {
    if (!contextId && !answer.reference && intentFromPhoto!=="review" && !/^done[.!]?$/i.test(t))
      return {
        text: "Jis kaam ko confirm karna hai, uske preview par WhatsApp Reply se haan ya cancel likhein.",
      };
    let q = db
      .from("partner_chat_actions")
      .select("id,command")
      .eq("user_id", uid)
      .eq("phone_e164", phone)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString());
    if (contextId) q = q.eq("reply_to", contextId);
    const { data, error } = await q.order("expires_at", { ascending: false }).limit(50);
    if (error) throw new Error("Could not check the pending action.");
    const matches = (data ?? []).filter(
      (r) => !answer.reference || String(r.id).startsWith(answer.reference),
    );
    if (matches.length !== 1)
      return { text: "Yeh confirmation ab available nahi hai. Kaam dobara likhein." };
    const selected = matches[0];
    if(tenantOnly !== (selected.command.kind==="tenant_proof"))return {text:"Tenant payment preview par reply karein."};
    if(intentFromPhoto==="review" && selected.command.kind!=="meter_photo")return {text:"Meter ki photo par reply karein."};
    if(!contextId && !answer.reference && /^done/i.test(t) && !["bill","pg_bills"].includes(selected.command.kind))return {text:"Sahi preview par reply karein."};
    const { data: claimed, error: claimError } = await db
      .from("partner_chat_actions")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", selected.id)
      .eq("user_id", uid)
      .eq("phone_e164", phone)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();
    if (claimError || !claimed) return { text: "Yeh request expire ya process ho chuki hai." };
    if (!answer.accept) return { text: "Cancel ho gaya." };
    const cmd = selected.command as Command;
    if(cmd.kind==="deliver"){
      const {sendOwnerBill}=await import("./bill-delivery.server");
      const result=await sendOwnerBill(uid,cmd.billId,cmd.action,cmd.expected);
      return {text:result.message};
    }
    if(cmd.kind==="tenant_proof"){
      const tenant=await import("../mobile-tenant.server");
      const current=await tenant.payInfo(uid,cmd.bill_id);
      if(current.bill.due<cmd.amount || current.payments.some((p:{upi_ref?:string;verification_status:string})=>p.upi_ref===cmd.ref && p.verification_status!=="rejected"))
        return {text:"Pehle se submitted payment ya bill amount badal gaya. Tenant app mein check karein."};
      await tenant.submitProof(uid,{bill_id:cmd.bill_id,amount:cmd.amount,upi_ref:cmd.ref,note:cmd.description});
      return {text:"Payment details landlord ko verification ke liye bhej di hain. Approval pending hai."};
    }
    if(cmd.kind==="meter_photo"){
      const {submissions}=await landlord.listMeters(uid);
      const m=submissions.find(s=>s.id===cmd.id&&s.room_id===cmd.room_id&&s.tenant_id===cmd.tenant_id&&s.reading===cmd.reading);
      if(!m||!m.photo)return {text:"Reading badal gayi hai ya pehle verify ho chuki hai. Photo dobara maangein."};
      await landlord.decideMeter(uid,{id:m.id,reading:m.reading,approve:true});
      const draft=await landlord.billDraft(uid,{tenant_id:m.tenant_id});
      if(draft.curr_reading!==m.reading)return {text:"Reading approved. Nayi reading alag hai, isliye bill nahi bana. Partner app mein check karein."};
      return propose({kind:"bill",tenant_id:m.tenant_id,quote:fingerprint(draft)},"Reading approved. Bill abhi draft hai. Check karke done ya cancel likhein.\n"+billDetails(draft));
    }
    if(cmd.kind==="payment_decision"){
      const {payments}=await landlord.listPendingPayments(uid);
      const p=payments.find(p=>p.id===cmd.id&&p.bill_id===cmd.bill_id&&Number(p.amount)===cmd.amount);
      if(!p)return {text:"Yeh payment badal gayi hai ya pehle check ho chuki hai."};
      await landlord.decidePayment(uid,{payment_id:cmd.id,decision:cmd.decision,bill_id:cmd.bill_id,amount:cmd.amount});
      return {text:cmd.decision==="verify"?"Payment verify ho gayi.":"Payment proof reject ho gaya."};
    }
    if (cmd.kind === "expense") {
      await landlord.addExpense(uid, { ...cmd });
      return { text: money(cmd.amount) + " ka kharcha record ho gaya." };
    }
    if (cmd.kind === "pg_bills") {
      const p = cmd.preview;
      const result = await db.rpc("pg_monthly_bills",{
        _actor:uid, _room:p.room, _start:p.start, _end:p.end, _from:p.from, _to:p.to,
        _due:p.due, _prev:p.prev, _curr:p.curr, _confirm:p,
      });
      if(result.error || result.data?.created !== p.lines.length)
        return { text:"Bills confirm nahi huye. Pehle Partner mein current bills aur occupancy check karein." };
      return { text:p.lines.length+" alag bills ban gaye. Due "+p.due+".\n"+p.lines.map(l=>l.name+" · "+money(l.total)).join("\n") };
    }
    if (cmd.kind === "bill") {
      const draft = await landlord.billDraft(uid, { tenant_id: cmd.tenant_id });
      const mode = cmd.mode ?? "monthly";
      const issue = billingIssue(draft,mode);
      if (issue) return {text:issue};
      if (fingerprint(draft) !== cmd.quote)
        return propose(
          { kind: "bill", mode, tenant_id: cmd.tenant_id, quote: fingerprint(draft) },
          "Details badal gayi hain. Naya draft:\n" + billDetails(draft,mode),
        );
      // The database adds the room's recurring charges once when saving a monthly bill.
      const saved = await landlord.createBill(uid, { ...draft, tenant_id: cmd.tenant_id,
        bill_kind:mode==="rent_advance" ? mode : "monthly",
        advance_bill_id:mode==="final" ? draft.paid_advance?.id : null,
      });
      return {
        text: `${draft.tenant.name} ka bill ban gaya. Total ${money(saved.total)}. Due ${draft.due_date}.`,
      };
    }
    return { text: await applyOperation(db, uid, cmd) };
  }
  const operation = requestedOperation(t);
  if (operation) {
    const preview = await previewOperation(db, uid, t, operation, today());
    return preview.command ? propose(preview.command, preview.text) : { text: preview.text };
  }
  const delivery=billingRequest(t);
  const intent = delivery ? "view_bill" : partnerIntent(t);
  if (intent === "expense") {
    const amount = expenseAmount(t);
    if (amount === null)
      return {
        text: "Ek amount aur kis cheez ka kharcha hai, saath mein likhein. Jaise: repair ka 500 kharcha add karo.",
      };
    const category = /repair|marammat|मरम्मत/i.test(t)
      ? "repair"
      : /safai|cleaning|सफाई/i.test(t)
        ? "cleaning"
        : /internet|wifi/i.test(t)
          ? "internet"
          : /bijli|electricity/i.test(t)
            ? "electricity"
            : /paani|water/i.test(t)
              ? "water"
              : "other";
    return propose(
      { kind: "expense", amount, category, note: t, spent_on: today() },
      `Kharcha add karein? ${money(amount)} · ${category} · ${today()}\n${t}`,
    );
  }
  if (intent === "tenants" || intent === "bill" || intent === "view_bill") {
    const { data, error } = await db
      .from("tenants")
      .select("id,name,room_id,tenant_user_id,rooms!inner(room_number,properties!inner(name))")
      .eq("rooms.owner_id",uid).eq("rooms.properties.owner_id",uid)
      .eq("owner_id", uid)
      .eq("active", true)
      .order("name")
      .limit(501);
    if (error) throw new Error("Could not read your tenants.");
    const room = intent === "bill" ? roomInMessage(t) : lookupRoom(t);
    if (room === null) return {text:"Ek se zyada number dikh rahe hain. Kaunsa room dekhna hai?"};
    const place = (row: {rooms: unknown}) => row.rooms as {room_number:string;properties:{name:string}};
    const label = (row: {rooms: unknown}) =>
      (place(row).properties?.name || "") + " · Room " + unitNumber(place(row).room_number);
    const candidates = (data ?? []).filter((row) =>
      !room || normalizedRoom(unitNumber(place(row).room_number)) === normalizedRoom(room)
    );
    if (intent === "tenants") {
      if (!candidates.length) return {text:room ? "Room "+room+" mein koi active tenant nahi mila." : "Aapka abhi koi active tenant nahi hai."};
      const lines = candidates.slice(0,20).map(r=>r.name+" · "+label(r));
      return {focusTenant:candidates.length===1 && (data?.length ?? 0)<=500 ? candidates[0].id : undefined, text:[
        candidates.length + ((data?.length ?? 0)>500 ? "+" : "") + " active tenant" + (candidates.length===1?"":"s"),
        ...lines, candidates.length>20?"Baaki naam Partner app mein Tenants khol kar dekhein.":""
      ].filter(Boolean).join("\n").slice(0,3800)};
    }
    if ((data?.length ?? 0) > 500)
      return { text: "Is property list ke liye Partner app se tenant select karein." };
    const cues=lookupCues(t);
    if (!delivery && intent==="view_bill" && cues.send && (cues.recipient && !cues.self || /\b(?:tenant|kirayedar|usko|unko|him|her|them)\b|किरायेदार|उसे|उनको/iu.test(t))) {
      return {text:"Kisi ko bill nahi bheja gaya. Apni copy ke liye room number ke saath ‘bill mujhe dikhao’ likhein. Tenant ko bhejne ke liye Partner mein Bills kholein."};
    }
    const byRoom = intent === "bill" ? roomOnlyBill(t) : !!room && candidates.length===1;
    if (intent==="view_bill" && room && matchPerson(t,data ?? []).some(r=>!candidates.includes(r))) {
      return {text:"Naam aur room match nahi hue. Tenant ka naam aur room number check karein."};
    }
    const followup=delivery && !room && recentTenant && /\b(?:usko|usey|usse|unko|uska|uski|him|her|them)\b|उसको|उसे|उसका/iu.test(t) && !matchPerson(t,data??[]).length;
    const matches = followup ? candidates.filter(r=>r.id===recentTenant) : byRoom ? candidates :
      intent==="view_bill" && previousBillRequest(t)
        ? candidates.filter(r=>r.id===recentTenant)
        : matchPerson(t, candidates);
    if (!matches.length) {
      if (!candidates.length) return {text: room ? "Room "+room+" ka active tenant nahi mila. Room number aur property check karein." : "Aapka abhi koi active tenant nahi hai."};
      const options=candidates.slice(0,6).map(r=>r.name+" · "+label(r));
      if(delivery)return {text:"Abhi koi message nahi bheja. Kaunsa tenant?\n"+options.join("\n")+"\nTenant ka naam aur room number saath mein likhein."};
      return {text:"Kiska bill "+(intent==="view_bill"?"dekhna hai?":"banana hai? Abhi koi bill nahi bana.")+"\n"+options.join("\n")+"\nTenant ka naam aur room number likhein."};
    }
    if (intent==="bill" && roomOnlyBill(t) && matches.length>1 &&
        new Set(matches.map(m=>m.room_id)).size===1 && billMode(t)==="monthly") {
      const draft = await landlord.billDraft(uid,{tenant_id:matches[0].id});
      if (!draft.is_pg || draft.meter_count !== matches.length)
        return { text:"Tenant ka poora naam aur room number saath mein likhein." };
      const result=await db.rpc("pg_monthly_bills",{
        _actor:uid,_room:draft.room_id,_start:draft.rent_period_start,_end:draft.rent_period_end,
        _from:draft.elec_period_start,_to:draft.elec_period_end,_due:draft.due_date,
        _prev:draft.prev_reading,_curr:draft.curr_reading,
      });
      const p=result.data as SharedQuote;
      if(result.error || !p?.lines?.length || p.lines.length!==matches.length)
        return {text:"PG preview nahi bana. Partner app mein billing period aur pehle ke bills check karein."};
      const summary=["Room "+draft.room+" · "+p.start+" – "+p.end+" · Due "+p.due,
        "Meter "+p.prev+" → "+p.curr+" · "+p.lines.length+" tenants",
        ...p.lines.map(l=>l.name+" · Rent "+money(l.rent)+" · Bijli "+money(l.electricity)+" · Total "+money(l.total)),
        "Sabke alag bills banayein?"].join("\n");
      if(summary.length>3700) return {text:"Poori list dekhne aur confirm karne ke liye Partner app mein Bills kholein."};
      return propose({kind:"pg_bills",preview:p},summary);
    }
    if (matches.length !== 1) {
      const options=matches.slice(0,8).map(r=>r.name+" · "+label(r));
      return {text:(delivery?"Abhi koi message nahi bheja. ":"")+"Ek se zyada tenants mile. Kiska bill chahiye?\n"+options.join("\n")+"\nPoora naam aur room number saath mein likhein."};
    }
    const tenant = matches[0];
    if (intent === "view_bill") {
      const { data: records, error } = await db.from("bills")
        .select("id,tenant_id,rent_period_start,rent_period_end,due_date,total_amount,amount_paid,rent_amount,electricity_amount")
        .eq("owner_id", uid).eq("tenant_id", tenant.id).eq("room_id",tenant.room_id).eq("archived", false)
        .order("rent_period_start", { ascending: false }).order("created_at", { ascending: false }).limit(3);
      if (error) throw new Error("Could not load the recorded bills.");
      const heading=tenant.name + " · " + label(tenant);
      if (!records?.length) return { text: heading + "\nKoi bill abhi tak nahi bana. Naye bill ka preview chahiye toh naam aur room ke saath ‘bill banao’ likhein." };
      if(delivery){
        const current=records[0];
        if(!current.id || current.tenant_id!==tenant.id)return {text:"Bill nahi bheja gaya. Partner mein record check karein."};
        const {billSnapshot,sendPartnerCopy}=await import("./bill-delivery.server");
        if(delivery==="copy")return {text:(await sendPartnerCopy(uid,phone,current.id)).message};
        if(!tenant.tenant_user_id)return {text:"Abhi koi message nahi bheja. Pehle Partner mein tenant ka account is room se link karein."};
        const left=Number(current.total_amount)-Number(current.amount_paid??0);
        if(delivery==="reminder" && left<=0)return {text:"Is bill ka koi balance nahi hai."};
        if(delivery==="receipt" && !(Number(current.amount_paid)>0))return {text:"Is bill mein koi payment record nahi hai."};
        return propose({kind:"deliver",billId:current.id,action:delivery,expected:billSnapshot({...current,tenants:tenant})},
          [heading, current.rent_period_start+" – "+current.rent_period_end,
          "Total "+money(current.total_amount)+" · Paid "+money(current.amount_paid??0)+" · Baaki "+money(Math.max(0,left)),
          "RentalOS WhatsApp se is tenant ko "+(delivery==="pdf"?"bill PDF":delivery)+" bhejein? Abhi nahi bheja hai."].join("\n"));
      }
      const bills=/\b(?:bills|invoices|history|pichle|pichhle)\b|पिछले/iu.test(t) ? records : records.slice(0,1);
      return { focusTenant:tenant.id, text: heading + "\n" + bills.map(b =>
        b.rent_period_start + " – " + b.rent_period_end +
        "\nRent " + money(b.rent_amount) + " · Bijli " + money(b.electricity_amount) +
        "\nTotal " + money(b.total_amount) + " · Paid " + money(b.amount_paid ?? 0) +
        "\nBaaki " + money(Math.max(0, Number(b.total_amount) - Number(b.amount_paid ?? 0))) + " · Due " + b.due_date
      ).join("\n\n") };
    }
    const mode = billMode(t);
    if(!mode)return {text:"Rent advance, monthly bill ya final bill mein se ek chunein. Koi payment nahi li gayi."};
    const draft = await landlord.billDraft(uid, { tenant_id: tenant.id });
    const issue = billingIssue(draft,mode);
    if(issue)return {text:issue};
    return propose(
      { kind: "bill", mode, tenant_id: tenant.id, quote: fingerprint(draft) },
      "App ke current billing period ka draft:\n" + billDetails(draft,mode),
    );
  }
  if (intent === "rooms" || intent === "properties") {
    const {
      properties,
    }: {
      properties: {
        name: string;
        rooms: { room_number: string; capacity: number; occupied: number; rent_amount: number }[];
      }[];
    } = await landlord.listProperties(uid);
    if (intent === "properties")
      return {
        text:
          properties
            .map((p) => p.name + " · " + p.rooms.length + " rooms")
            .slice(0, 30)
            .join("\n") || "Koi property nahi mili.",
      };
    const room = lookupRoom(t);
    if (room === null) return {text:"Kaunsa room dekhna hai? Ek room number likhein."};
    const requestedRoom = room ? normalize(room) : null;
    const occupied=lookupCues(t).occupied;
    const vacant=isVacancyRequest(t);
    const rows = properties.flatMap(p => p.rooms
      .filter(r => !requestedRoom || normalize(unitNumber(r.room_number)) === requestedRoom)
      .filter(r => occupied === vacant || (occupied ? r.occupied > 0 : Number(r.capacity ?? 1) > r.occupied))
      .map(r => {
        const capacity=Number(r.capacity ?? 1);
        return p.name + " · Room " + unitNumber(r.room_number) + " · " + money(r.rent_amount)
          + "\n" + r.occupied + "/" + capacity + " occupied · " + Math.max(0,capacity-r.occupied) + " free";
      })
    );
    const heading = occupied === vacant ? "Rooms" : occupied ? "Bhare hue rooms" : "Khali beds wale rooms";
    return {text: rows.length ? [heading+" · "+rows.length,...rows.slice(0,25),
      rows.length>25?"Pehle 25 dikhaye hain. Puri list Partner mein Rooms mein milegi.":""].filter(Boolean).join("\n\n").slice(0,3800)
      : requestedRoom ? "Room "+requestedRoom+" se match nahi mila." : heading+" · 0"};
  }
  if (intent === "reports") {
    const { months } = await landlord.reports(uid);
    return {
      text: months
        .map(
          (m) =>
            m.label +
            " · billed " +
            money(m.billed) +
            " · collected " +
            money(m.collected) +
            " · expenses " +
            money(m.expenses),
        )
        .join("\n"),
    };
  }
  if (intent === "home") {
    const h = await landlord.landlordHome(uid);
    return {
      text: `Rooms: ${h.rooms} · Beds: ${h.beds}\nOccupied: ${h.filled} · Vacant: ${h.vacant}`,
    };
  }
  if(intent==="dues")return {text:"Please specify a room or ask for all outstanding bills."};
  if (intent === "expenses") {
    const result = await landlord.listExpenses(uid, { month: today().slice(0, 7) });
    return { text: "Is mahine ke recorded expenses (latest 300): " + money(result.total) };
  }
  if (intent === "requests" || intent === "repairs") {
    const rows =
      intent === "requests"
        ? await db
            .from("bookings")
            .select("id,status,tenant_name")
            .eq("landlord_id", uid)
            .order("created_at", { ascending: false })
            .limit(8)
        : await db
            .from("maintenance_tickets")
            .select("id,status,title")
            .eq("owner_id", uid)
            .order("created_at", { ascending: false })
            .limit(8);
    if (rows.error) throw new Error("Could not read requests.");
    return {
      text:
        (rows.data ?? [])
          .map(
            (r) =>
              ("title" in r ? r.title : r.tenant_name) +
              " · " +
              r.status +
              " · ref " +
              r.id.slice(0, 8),
          )
          .join("\n") || "Koi request nahi mili.",
    };
  }
  if (intent === "payments") {
    const pending = await landlord.listPendingPayments(uid);
    const ref=t.match(/(?:ref|#)\s*([a-f0-9]{8})\b/i)?.[1]?.toLowerCase();
    const hits=ref?pending.payments.filter(p=>p.id.startsWith(ref)):[];
    const yes=/\b(?:verify|approve)\b|स्वीकार/i.test(t),no=/\breject\b|अस्वीकार/i.test(t);
    if(yes!==no && hits.length===1 && hits[0].bill_id){
      const p=hits[0],decision=yes?"verify":"reject";
      return propose({kind:"payment_decision",id:p.id,amount:Number(p.amount),bill_id:p.bill_id,decision},
        "Payment "+decision+"? "+money(p.amount)+" · "+(p.bill?.tenants?.name??"")+" · "+(p.upi_ref||"No reference")+" · Bank mein check karne ke baad hi confirm karein.");
    }
    return { text: pending.payments.length?"Pending payments. Bank statement check karke ‘payment ref XXXXXXXX approve’ ya ‘payment ref XXXXXXXX reject’ likhein.\n"+pending.payments.slice(0,12).map(p=>p.id.slice(0,8)+" · "+money(p.amount)+" · "+(p.bill?.tenants?.name||"")+" · "+String(p.note||p.upi_ref||"").slice(0,90)).join("\n"):"Koi pending payment nahi hai." };
  }
  return { unknownQuestion:intent==="unknown",text: intent === "help" ? help : "Main sawaal poori tarah samajh nahi paaya. Aapko kisi room ki jaankari chahiye, tenant ka hisaab dekhna hai ya kuch badalna hai? Room number ya naam saath likhein." };
}
