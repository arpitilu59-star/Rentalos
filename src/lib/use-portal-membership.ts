import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function usePortalMembership(
  role: "landlord" | "tenant",
  userId: string | null | undefined,
) {
  return useQuery({
    queryKey: ["portal-membership", userId, role],
    enabled: !!userId,
    // A successful role confirmation can happen while this dashboard is unmounted.
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("myr_user_roles")
        .select("role")
        .eq("user_id", userId!)
        .eq("role", role)
        .maybeSingle();
      if (error) throw error;
      return data?.role === role;
    },
  });
}
