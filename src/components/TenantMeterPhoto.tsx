import {useState} from "react";
import {supabase} from "@/integrations/supabase/client";

async function jpeg(file:File){
 const image=await createImageBitmap(file);
 try{
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,1500/Math.max(image.width,image.height));
  canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext("2d");
  if(!ctx)throw new Error("Try a different photo.");
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL("image/jpeg",0.88).split(",")[1];
 }finally{image.close()}
}
export function TenantMeterPhoto({id}:{id:string}){
 const [busy,wait]=useState(false),[note,tell]=useState("");
 return <form className="max-w-xl grid gap-3 rounded-2xl border bg-card p-5 mb-5" onSubmit={async e=>{
  e.preventDefault();if(busy)return;
  const form=e.currentTarget,fields=new FormData(form);
  wait(true);tell("");
  try{
   const {data}=await supabase.auth.getSession();
   if(!data.session)throw new Error("Sign in again to submit a reading.");
   const photo_base64=await jpeg(fields.get("image") as File);
   const r=await fetch("/api/app/meter/submit",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},body:JSON.stringify({tenant_id:id,photo_base64,reading:Number(fields.get("reading"))})});
   const result=await r.json();
   if(!r.ok||!result.ok)throw new Error(result.error||"Submission failed. Please retry.");
   form.reset();tell("Photo checked. Waiting for landlord approval before this reading can be billed.");
  }catch(error){tell(error instanceof Error?error.message:"Please select a clear photo.")}finally{wait(false)}
 }}>
 <h2 className="font-semibold">Submit your meter reading</h2>
 <p className="text-sm text-muted-foreground">Take a close-up of just the digits in good light. We check the photo against your reading. Your landlord reviews it before billing.</p>
 <label className="text-sm">Reading in kWh<input className="block rounded-lg border bg-background px-3 py-2 mt-1" name="reading" required type="number" min="0" step="0.01" max="9999999.99"/></label>
 <input type="file" name="image" aria-label="Photo of meter digits" accept="image/*" required className="min-w-0 max-w-full text-sm"/>
 <button type="submit" disabled={busy} className="justify-self-start rounded-lg bg-primary text-primary-foreground px-4 py-2">{busy?"Checking photo…":"Check & send for approval"}</button>
 <p role="status" className="text-sm">{note}</p></form>
}
