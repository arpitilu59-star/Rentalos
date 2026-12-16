import {useQuery} from "@tanstack/react-query";
import type {Place} from "@/lib/nearby.server";
export function Places({roomId}:{roomId:string}){
 const q=useQuery({queryKey:["nearby",roomId],staleTime:3600000,retry:false,queryFn:async({signal})=>{
   const res=await fetch("/api/rooms/"+roomId+"/nearby",{signal});
   if(!res.ok)throw new Error("Map temporarily unavailable");
   return await res.json() as {places:Place[];reason?:string};
 }});
 return <section className="rounded-2xl border bg-card p-4 space-y-2">
 <h2 className="font-semibold">Around this room</h2>
 {q.isPending?<p className="text-sm text-muted-foreground">Checking places within 5 km…</p>:q.error?<button type="button" className="text-sm underline text-primary" onClick={()=>void q.refetch()}>Map unavailable · Retry</button>:!q.data?.places.length?<p className="text-sm text-muted-foreground">{q.data?.reason==="no-pin"?"Distances will appear when a map pin is available.":"No nearby places mapped within 5 km."}</p>:<>
 <ul className="divide-y text-sm">{q.data.places.map(p=><li key={p.category} className="flex items-center justify-between gap-4 py-2"><div><strong>{p.category}</strong>{p.name&&<div className="text-muted-foreground">{p.name}</div>}</div><span className="font-semibold tabular-nums whitespace-nowrap">{p.metres>=1000?(p.metres/1000).toFixed(1)+" km":p.metres+" m"}</span></li>)}</ul>
 <p className="text-xs text-muted-foreground">Approximate straight-line distances. Travel distances vary. <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p></>}
 </section>
}
