import {roomInMessage,normalizedRoom} from "./partner-operations";
export function paymentReport(text:string){
 const s=text.normalize("NFKC").replace(/[०-९]/g,ch=>String(ch.charCodeAt(0)-0x966));
 if(!/\b(?:paid|sent|bhej diya|kar diya|kr diya|kiya|ki hai|diye)\b|भेज दिया|भुगतान किया|दिए/i.test(s) || /\b(?:not|never|nahi|nahin|mat|if|wrong|reject|approve|verify|maybe)\b|नहीं|गलत|अगर|[?]/i.test(s))return null;
 const money=Array.from(s.matchAll(/(?:₹\s*|\b(?:inr|rs\.?)\s*|\bpaid\s+)(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)(?![\d.,])/gi));
 const refs=Array.from(s.matchAll(/(?:\butr|\bupi\s*(?:ref(?:erence)?|id)|\bref(?:erence)?|यूटीआर)\s*[:#-]?\s*([0-9A-Za-z]{6,40})\b/gi));
 if(money.length!==1||refs.length!==1)return null;
 const amount=Number(money[0][1].replaceAll(",",""));
 if(!Number.isFinite(amount)||amount<=0||amount>10000000)return null;
 return {amount,ref:refs[0][1],room:roomInMessage(s)};
}
export function paymentCandidate<T extends {rooms?:{room_number?:string}|null;status:string;total_amount:number;amount_paid:number|null}>(bills:T[],report:NonNullable<ReturnType<typeof paymentReport>>){
 const due=bills.filter(b=>["pending","partial","overdue"].includes(b.status)&&(!report.room||normalizedRoom(String(b.rooms?.room_number||""))===normalizedRoom(report.room!))&&Number(b.total_amount)-Number(b.amount_paid||0)>=report.amount);
 return due.length===1?due[0]:null;
}
