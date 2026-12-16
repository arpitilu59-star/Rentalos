import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {useState,useRef} from "react";
import {broadcast,recentNotices} from "@/lib/announcements.functions";

export function AdminBroadcast(){
 const send=useServerFn(broadcast),list=useServerFn(recentNotices);
 const h=useQuery({queryKey:["admin-notices"],queryFn:()=>list(),retry:false});
 const [audience,choose]=useState<"tenant"|"landlord"|"both">("both"),[total,count]=useState<number|null>(null),[busy,wait]=useState(false),[msg,tell]=useState("");
 const key=useRef(""), lock=useRef(false);
 if(h.error)return <p role="alert">Could not load announcement history.</p>;
 if(!h.data)return null;
 const style="mt-1 w-full rounded-lg border px-3 py-2 bg-background";
 return <section className="rounded-2xl border bg-card p-5 space-y-3">
 <h2 className="font-semibold text-lg">App notifications</h2><p className="text-sm text-muted-foreground">Preview the audience before sending. The count includes registered accounts with push and account alerts enabled. Delivery depends on device settings.</p>
 <form onChange={()=>{count(null);key.current="";tell("")}} onSubmit={async e=>{
 e.preventDefault();if(lock.current)return;
 const form=e.currentTarget,f=new FormData(form),preview=total===null;
 if(!preview&&!window.confirm("Send this notification to "+total+" eligible accounts now?"))return;
 lock.current=true;wait(true);tell("");key.current ||= crypto.randomUUID();
 try{
 const n=await send({data:{id:key.current,audience,destination:f.get("destination") as "message"|"review"|"survey"|"app-update"|"bookings"|"bills"|"meters",title:String(f.get("title")),body:String(f.get("message")),preview}});
 if(preview)count(n);else{tell("Queued for "+n+" accounts.");form.reset();choose("both");key.current="";count(null);void h.refetch()}
 }catch(error){tell((error as Error).message)}finally{wait(false);lock.current=false}
 }}>
 <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 text-sm">
 <label>Send to<select className={style} name="audience" value={audience} onChange={e=>choose(e.target.value as typeof audience)}><option value="both">Both apps</option><option value="tenant">Tenants</option><option value="landlord">Landlords</option></select></label>
 <label>Open on tap<select key={audience} className={style} name="destination"><option value="message">Read this message</option><option value="survey">Active survey</option><option value="review">Review RentalOS</option><option value="app-update">Check for an update</option>{audience!=="both"&&<><option value="bookings">Bookings</option><option value="bills">Bills</option><option value="meters">Meter readings</option></>}</select></label>
 <label className="sm:col-span-2">Title<input required name="title" maxLength={80} className={style}/></label>
 <label className="sm:col-span-2">Message<textarea required name="message" maxLength={400} rows={3} className={style}/></label>
 <button disabled={busy||total===0} className="bg-primary text-primary-foreground rounded-xl py-2 px-3 disabled:opacity-50">{busy?"Please wait…":total===null?"Preview audience":"Send to "+total+" accounts"}</button>
 <p role="status">{msg}</p></fieldset></form>
 {h.data.map(n=><div key={n.id} className="border-t pt-2 text-sm"><strong>{n.title}</strong> · {n.audience} · {n.destination} · {n.recipients} queued · {new Date(n.created_at).toLocaleString("en-IN")}</div>)}
 </section>
}
