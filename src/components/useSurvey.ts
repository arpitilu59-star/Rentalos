import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getSurvey } from "@/lib/community.functions";
export function useSurvey(id?: string, enabled = true) {
  const read = useServerFn(getSurvey);
  return useQuery({
    queryKey: ["survey", id ?? "featured"],
    queryFn: () => read({ data: { id } }),
    enabled,
    staleTime: 15000,
    retry: 1,
    refetchOnWindowFocus: "always",
    refetchInterval: 60000,
  });
}
