import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function usePortalMembership(role: "landlord" | "tenant", userId: string | null | undefined) {
  return useQuery({
    queryKey: ["portal-membership", userId, role],
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("claim_primary_role", { _role: role });
      if (error) throw error;
      return data;
    },
  });
}
