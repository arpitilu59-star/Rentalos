import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {submitRoomReview} from "@/lib/trust.functions";

export function StayForm({roomId,room}:{roomId:string;room:string}){
 const save=useServerFn(submitRoomReview);
 const [busy,setBusy]=useState(false),[note,setNote]=useState("");
 return <details className="rounded-2xl border bg-card p-4">
 <summary className="cursor-pointer font-semibold text-primary">Review your stay in room {room}</summary>
 <form className="grid gap-3 pt-3" onSubmit={async e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setNote("");
   try{await save({data:{room_id:roomId,rating:Number(f.get("rating")),matched_expectations:f.get("matched")==="yes",body:String(f.get("body")??"")}});
   setNote("Your review has been published on this room’s page.")}
   catch(err){setNote((err as Error).message)}finally{setBusy(false)}
 }}>
 <p className="text-sm text-muted-foreground">This review appears only on this room. A new review replaces your earlier one. Leave out personal details.</p>
 <label>Rate your stay <select required name="rating" defaultValue="" className="rounded-lg border bg-background p-2"><option value="" disabled>Choose stars</option>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} ★</option>)}</select></label>
 <fieldset>Did the room match the listing? {["Yes","No"].map(v=><label key={v} className="ml-3"><input required type="radio" name="matched" value={v.toLowerCase()}/> {v}</label>)}</fieldset>
 <label>Your experience<textarea required name="body" maxLength={1000} rows={3} className="block w-full rounded-xl border p-3 bg-background"/></label>
 {note&&<p role="status">{note}</p>}
 <button disabled={busy} className="justify-self-start rounded-lg bg-primary px-4 py-2 text-primary-foreground">{busy?"Saving…":"Publish room review"}</button>
 </form></details>
}
