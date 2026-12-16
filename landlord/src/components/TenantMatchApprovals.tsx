import { View } from "react-native";
import { showAlert } from "@/lib/localized-alert";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, ErrorText } from "@/components/ui";
import { Text } from "@/components/Text";
import { supabase } from "@/lib/supabase";

type Match = { id: string; tenant_name: string; room_number: string; tenant_email: string; tenant_phone: string };

export function TenantMatchApprovals() {
  const cache = useQueryClient();
  const matches = useQuery({ queryKey: ["tenant-account-matches"], queryFn: async () => {
    const { data, error } = await supabase.rpc("list_tenant_account_matches");
    if (error) throw new Error("Tenant account requests could not be loaded.");
    return (data ?? []) as Match[];
  } });
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await supabase.rpc("decide_tenant_account_match", { _match: id, _approve: approve });
      if (error) throw new Error(error.message);
      return approve;
    },
    onSuccess: async (approved) => {
      await matches.refetch();
      await cache.invalidateQueries({ queryKey: ["tenants"] });
      showAlert(approved ? "Room linked to tenant account" : "Request declined");
    },
  });
  if (!matches.error && !matches.data?.length) return null;
  return <View style={{gap: 10}}>
    <ErrorText error={matches.error ?? decide.error}/>
    {matches.data?.map(m => <Card key={m.id}>
      <Text style={{fontWeight: "700"}}>Confirm tenant · {m.tenant_name} · Room {m.room_number}</Text>
      <Text>Verified email and phone match {m.tenant_email} and {m.tenant_phone}. Link this account?</Text>
      <Button title="Confirm and link room" disabled={decide.isPending} onPress={() => decide.mutate({id: m.id, approve: true})}/>
      <Button title="Decline" kind="ghost" disabled={decide.isPending} onPress={() => decide.mutate({id: m.id, approve: false})}/>
    </Card>)}
  </View>;
}
