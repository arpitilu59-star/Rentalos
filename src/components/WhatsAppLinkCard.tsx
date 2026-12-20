import { MessageCircle } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { getMyWhatsAppLink, unlinkWhatsApp } from "@/lib/whatsapp.link.functions";
import { useAuth } from "@/lib/auth";

export function WhatsAppLinkCard() {
  const { user }=useAuth();
  const status=useServerFn(getMyWhatsAppLink);
  const disconnect=useServerFn(unlinkWhatsApp);
  const q=useQuery({queryKey:["whatsapp-link",user?.id],queryFn:()=>status(),enabled:!!user});
  const remove=useMutation({mutationFn:()=>disconnect(),onSuccess:()=>q.refetch()});
  if(!user)return null;
  return <section className="space-y-3 rounded-xl border bg-card p-5">
    <h2 className="flex items-center gap-2 text-base font-semibold"><MessageCircle className="size-5"/>WhatsApp</h2>
    <p>Connect once from the Android app for each role. Sign in, open Profile, choose Connect WhatsApp and confirm from your own number. Send START to use chat or STOP to pause it.</p>
    <div className="flex flex-wrap gap-4 text-primary font-semibold">
      <a href="/downloads/tenant.apk">Download RentalOS</a>
      <a href="/downloads/landlord.apk">Download Partner</a>
    </div>
    {q.data?.link?.verified && <><p>Linked number ending in {q.data.link.phone_e164.slice(-4)}</p>
      <button type="button" className="min-h-11 text-destructive" disabled={remove.isPending}
        onClick={()=>{if(window.confirm("Disconnect WhatsApp for both roles and cancel all pending chat confirmations?"))remove.mutate()}}>Disconnect WhatsApp</button></>}
    {(q.error||remove.error)&&<p role="alert">Could not update WhatsApp. Please retry.</p>}
  </section>;
}
