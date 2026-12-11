import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export function TenantMatchApprovals({ owner, onApproved }: { owner: string; onApproved: () => void }) {
  const [notice, setNotice] = useState("");
  const matches = useQuery({
    queryKey: ["tenant-account-matches", owner],
    enabled: Boolean(owner),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_tenant_account_matches", {});
      if (error) throw new Error("Could not load tenant account requests.");
      return data;
    },
  });
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await supabase.rpc("decide_tenant_account_match", { _match: id, _approve: approve });
      if (error) throw new Error(error.message);
      return approve;
    },
    onSuccess: async (approved) => {
      setNotice(approved ? "Account linked. The tenant can now open this room." : "Request declined.");
      await matches.refetch();
      onApproved();
    },
  });
  if (!matches.data?.length && !matches.error && !notice) return null;
  return <section aria-label="Tenant account requests" className="mb-5 space-y-3">
    {Boolean(matches.data?.length) && <h2 className="text-lg font-semibold">Confirm tenant accounts</h2>}
    {matches.data?.map(m => <div key={m.id} className="space-y-2 rounded-xl border bg-card p-4">
      <p className="font-semibold">{m.tenant_name} · Room {m.room_number}</p>
      <p className="break-words text-sm">Verified contacts match {m.tenant_email} and {m.tenant_phone}. Is this your tenant?</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={decide.isPending} onClick={() => decide.mutate({ id: m.id, approve: true })}>Confirm and link room</Button>
        <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: m.id, approve: false })}>Decline</Button>
      </div>
    </div>)}
    <p role="status" className="text-sm">{decide.error?.message || matches.error?.message || notice}</p>
  </section>;
}
