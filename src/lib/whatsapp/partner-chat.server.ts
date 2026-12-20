import { meterShare } from "../property-types";
import {paymentReport,paymentCandidate} from "./tenant-payment";
import {meterIntent,matchReading} from "./meter-intent";
import { createHash } from "node:crypto";
import {billMode,type BillMode} from "./partner-intents";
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
} from "./partner-operations";
import { applyOperation, previewOperation, type PartnerChange } from "./partner-operations.server";

const money = (n: number) => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const help =
  "Kya karna hai? Aise likhein:\n• Khali rooms dikhao\n• Room 204 ka rent 7500 karo\n• Room 204 mein “WiFi” charge 300 add karo\n• Room 204 ki meter reading 1945 record karo\n• Ravi ka bill banao\n• Room 204 ke dono bill banao\n• Repair ka 500 kharcha add karo\n• Booking requests dikhao\n• Complaints dikhao\n• Monthly report dikhao";
type Command =
  | PartnerChange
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
type Reply = { text: string; actionId?: string;image?:string };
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
  const report=paymentReport(t);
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
    if(tenantOnly && selected.command.kind!=="tenant_proof")return {text:"Tenant payment preview par reply karein."};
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
  const intent = partnerIntent(t);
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
      .select("id,name,room_id,rooms(room_number)")
      .eq("owner_id", uid)
      .eq("active", true)
      .order("name")
      .limit(501);
    if (error) throw new Error("Could not read your tenants.");
    if (intent === "tenants")
      return {
        text:
          (data ?? [])
            .slice(0, 20)
            .map((r) => r.name)
            .join("\n") || "Koi active tenant nahi hai.",
      };
    if ((data?.length ?? 0) > 500)
      return { text: "Is property list ke liye Partner app se tenant select karein." };
    const room = roomInMessage(t);
    const candidates = (data ?? []).filter((r) => {
      const apt = (r.rooms as unknown as { room_number?: string } | null)?.room_number;
      return !room || normalize(String(apt ?? "")) === normalize(room);
    });
    const matches = roomOnlyBill(t) ? candidates : matchPerson(t, candidates);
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
    if (matches.length !== 1)
      return {
        text: (matches.length > 1 ? "Ek se zyada tenants mile. " : "Tenant pehchan nahi aaya. ") +
          "Poora naam aur room number likhein. Jaise: Ravi Sharma room 204 ka bill " + (intent === "view_bill" ? "dikhao." : "banao."),
      };
    const tenant = matches[0];
    if (intent === "view_bill") {
      const { data: records, error } = await db.from("bills")
        .select("rent_period_start,rent_period_end,due_date,total_amount,amount_paid")
        .eq("owner_id", uid).eq("tenant_id", tenant.id).eq("archived", false)
        .order("rent_period_start", { ascending: false }).order("created_at", { ascending: false }).limit(3);
      if (error) throw new Error("Could not load the recorded bills.");
      if (!records?.length) return { text: tenant.name + " ka koi recorded bill nahi mila." };
      return { text: tenant.name + " · Latest recorded bills\n" + records.map(b =>
        b.rent_period_start + " – " + b.rent_period_end + " · Total " + money(b.total_amount) +
        " · Baaki " + money(Math.max(0, Number(b.total_amount) - Number(b.amount_paid ?? 0))) + " · Due " + b.due_date
      ).join("\n") };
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
    const room = roomInMessage(t);
    const requestedRoom = room && /\p{N}/u.test(room) ? normalize(room) : null;
    const rows = properties.flatMap((p) =>
      p.rooms
        .filter(r => !requestedRoom || normalize(r.room_number) === requestedRoom)
        .filter(
          (r: { capacity: number; occupied: number }) =>
            !isVacancyRequest(t) || Number(r.capacity ?? 1) > r.occupied,
        )
        .map(
          (r: { room_number: string; capacity: number; occupied: number; rent_amount: number }) =>
            p.name +
            " · Room " +
            r.room_number +
            " · " +
            money(r.rent_amount) +
            " · " +
            Math.max(0, Number(r.capacity ?? 1) - r.occupied) +
            " beds free",
        ),
    );
    return {
      text:
        rows.slice(0, 25).join("\n") +
          (rows.length > 25 ? "\nLatest view: 25 of " + rows.length : "") ||
        "Koi matching room nahi hai.",
    };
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
  if (intent === "dues") {
    const { data, error } = await db
      .from("bills")
      .select("total_amount,amount_paid,due_date")
      .eq("owner_id", uid)
      .eq("archived", false)
      .neq("status", "paid")
      .order("due_date")
      .limit(101);
    if (error) throw new Error("Could not load bills.");
    const rows = (data ?? []).slice(0, 100);
    return {
      text: rows.length
        ? `${rows.length} unpaid bills${data!.length > 100 ? " (first 100)" : ""}: ${money(rows.reduce((n, r) => n + Number(r.total_amount) - Number(r.amount_paid ?? 0), 0))}. Earliest due: ${rows[0].due_date}.`
        : "Rent clear hai.",
    };
  }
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
  return { text: help };
}
