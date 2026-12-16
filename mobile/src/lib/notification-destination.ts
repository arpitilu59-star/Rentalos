export type Notice = { id?: string; kind?: string; title?: string; body?: string|null; link?: string|null };
export type Portal = "tenant" | "landlord";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const own = /^https:\/\/(?:www\.)?rentalos\.in(?=\/)/i;

// Never interpret arbitrary message text or a caller-supplied URL as an app route.
export function notificationDestination(n:Notice,portal:Portal):string|null {
 const text=(n.link||"").trim().replace(own,"");
 const path=text.split(/[?#]/)[0].replace(/\/+$/,"").toLowerCase();
 const kind=(n.kind||"").toLowerCase();
 const legacy=n.body||"";
 const form=text.match(/[?&]form=([^&#]+)/)?.[1]||"";
 if(path==="/review"||kind==="review"||kind==="product_review"||(!path&&/rentalos\.in\/review\b/i.test(legacy)))return "/review";
 if(path==="/survey"||kind==="survey"||(!path&&/rentalos\.in\/survey\b/i.test(legacy))) return uuid.test(form)?"/survey?form="+form:"/survey";
 if(path==="/app-update"||kind==="app_update")return "/app-update";
 if(kind==="announcement"&&(!path||path==="/notifications"))return null;
 if(portal==="tenant"){
  if(text==="/tenant?section=meter")return "/meter";
  if(text==="/tenant?section=bills")return "/bills";
  const thread=text.match(/[?&]t=([^&#]+)/)?.[1]||"";
  if(path==="/myr/roommate-chat"||kind==="roommate_chat")return uuid.test(thread)?"/chat/"+thread:"/(tabs)/inbox";
  const room=path.match(/^\/myr\/room\/([^/]+)$/)?.[1]||"";
  if(uuid.test(room))return "/room/"+room;
  if(path==="/myr/verify"||kind==="tenant_doc_reviewed"||kind==="verification_update")return "/(tabs)/verify";
  if(path==="/myr/profile")return "/(tabs)/profile";
  if(/^\/(?:myr|tenant)\/(?:[^/]+\/)?bookings?\b/.test(path)||kind.startsWith("booking_"))return "/bookings";
  if(/\/(bills?|payments?|rent)$/.test(path)||/^(bill_|payment_|rent_)/.test(kind))return "/bills";
  if(/\/meters?$/.test(path)||kind.startsWith("meter_"))return "/meter";
  if(/\/(maintenance|tickets?)$/.test(path)||/^(maintenance|ticket)/.test(kind))return "/maintenance";
  if(path==="/myr/browse")return "/(tabs)/explore";
  if(path==="/myr/roommates")return "/(tabs)/roommates";
  if(path==="/myr/documents")return "/documents";
  if(path==="/myr/notifications")return "/(tabs)/inbox";
  if(path==="/myr/stay"||path==="/tenant")return "/stay";
 }else{
  const bill=path.match(/^\/bills?\/([^/]+)$/)?.[1]||"";
  if(uuid.test(bill))return "/bill/"+bill;
  if(path==="/payment-verify"||path==="/verify"||kind==="payment_submitted")return "/money?tab=verify";
  if(/^\/meters?\b/.test(path)||kind==="meter_uploaded"||kind==="meter_submitted")return "/money?tab=meters";
  if(/^\/bills?\b/.test(path)||kind==="bill_new"||kind==="rent_due")return "/money?tab=bills";
  if(/^\/deposits?\b/.test(path))return "/money?tab=deposits";
  if(/^\/(?:admin\/)?bookings?\b/.test(path)||kind.startsWith("booking_"))return "/requests?tab=book";
  if(/^\/maintenance\b/.test(path)||/^(maintenance|ticket)/.test(kind))return "/requests?tab=tickets";
  if(path==="/inquiries")return "/requests?tab=chat";
  if(/^\/(moves|tenants)\b/.test(path))return "/tenants";
  if(/^\/(rooms|properties|rental-terms)\b/.test(path)||kind.startsWith("live_feed_"))return "/rooms";
  if(/^\/subscription\b/.test(path)||kind.startsWith("subscription_"))return "/subscription";
  if(/^\/(verify-identity|verifications)\b/.test(path)||kind==="verification_update")return "/verification";
  if(path==="/rentdesk"||kind.startsWith("room_insight_"))return "/(tabs)";
  if(path==="/settings")return "/settings";
 }
 return null;
}
export function publicFormUrl(target:string,hindi:boolean){
 if(target!=="/review"&&target!=="/survey"&&!(target.startsWith("/survey?form=")&&uuid.test(target.slice(13))))return null;
 return "https://www.rentalos.in"+target+(target.includes("?")?"&":"?")+"source=app&lang="+(hindi?"hi":"en");
}
