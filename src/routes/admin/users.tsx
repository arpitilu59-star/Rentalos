import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { sendAccountSupport, adminListUsers, adminListTenants } from "@/lib/admin.functions";
import { useState } from "react";

export const Route = createFileRoute("/admin/users")({ component: AdminUsers });

function AdminUsers() {
  const [tab, setTab] = useState<"landlords" | "tenants">("landlords");
  const fetchUsers = useServerFn(adminListUsers);
  const fetchTenants = useServerFn(adminListTenants);
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => fetchUsers(), enabled: tab === "landlords" });
  const tenants = useQuery({ queryKey: ["admin-tenants"], queryFn: () => fetchTenants(), enabled: tab === "tenants" });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">All Users</h1>
        <div className="inline-flex rounded-lg border border-border p-0.5 text-xs">
          {(["landlords", "tenants"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-md capitalize ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <SupportMail/>
      <div className="rounded-2xl bg-card border border-border overflow-hidden">
        {tab === "landlords" ? (
          users.isLoading ? <P>Loading…</P> :
          (users.data?.length ?? 0) === 0 ? <P>No landlords yet.</P> : (
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr><Th>Name</Th><Th>Email</Th><Th>Phone</Th><Th>City</Th><Th>Joined</Th></tr>
              </thead>
              <tbody>
                {users.data!.map((u) => (
                  <tr key={u.id} className="border-t border-border">
                    <Td>{u.full_name ?? "—"}</Td><Td>{u.email ?? "—"}</Td>
                    <Td>{u.phone ?? "—"}</Td><Td>{u.city ?? "—"}</Td>
                    <Td>{new Date(u.created_at).toLocaleDateString("en-IN")}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          tenants.isLoading ? <P>Loading…</P> :
          (tenants.data?.length ?? 0) === 0 ? <P>No tenants yet.</P> : (
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr><Th>Name</Th><Th>Phone</Th><Th>Email</Th><Th>Persons</Th><Th>Move-in</Th><Th>Active</Th></tr>
              </thead>
              <tbody>
                {tenants.data!.map((t) => (
                  <tr key={t.id} className="border-t border-border">
                    <Td>{t.name}</Td><Td>{t.phone}</Td><Td>{t.email ?? "—"}</Td>
                    <Td>{t.persons}</Td><Td>{new Date(t.move_in_date).toLocaleDateString("en-IN")}</Td>
                    <Td>{t.active ? "Yes" : "No"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => <th className="text-left font-medium px-3 py-2">{children}</th>;
const Td = ({ children }: { children: React.ReactNode }) => <td className="px-3 py-2 align-top">{children}</td>;
const P = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-muted-foreground p-4">{children}</p>;

function SupportMail(){
 const send=useServerFn(sendAccountSupport);
 const [email,setEmail]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 async function submit(kind:"reply"|"recover"){
  if(busy||!window.confirm((kind==="recover"?"Send a one-time recovery link to ":"Send this reply to ")+email+"?"))return;
  setBusy(true);setStatus("");
  try{await send({data:{email,kind,...(kind==="reply"?{message}:{})}});setStatus("Message accepted by the email service.");setMessage("");}
  catch{setStatus("Could not confirm sending. Check your permission, the verified email, the recovery deadline and the one-minute sending limit.");}
  finally{setBusy(false)}
 }
 return <details className="rounded-2xl border bg-card p-5">
 <summary className="font-semibold cursor-pointer">Account support and recovery</summary>
 <p className="my-3 text-sm">Use the account’s verified email. Send recovery links only on request during the 60-day period. Never ask for passwords, approvals or codes.</p>
 <input type="email" aria-label="Registered email" placeholder="Registered email" className="w-full bg-background border rounded-lg p-3" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/>
 <textarea className="my-3 w-full bg-background border rounded-lg p-3" rows={4} aria-label="Support reply" placeholder="Describe how to resolve the issue" value={message} maxLength={2500} disabled={busy} onChange={e=>setMessage(e.target.value)}/>
 <div className="flex flex-wrap gap-3"><button disabled={busy||!email||!message.trim()} className="rounded-xl bg-primary text-primary-foreground px-4 py-2 disabled:opacity-50" onClick={()=>submit("reply")}>Send reply</button>
 <button className="rounded-xl border px-4 py-2" disabled={busy||!email} onClick={()=>submit("recover")}>Send recovery link</button></div>
 <p role="status">{status}</p></details>
}
