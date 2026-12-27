import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { useAuth } from "./auth";

export type TenantContact = { full_name: string | null; mobile: string | null };
export const contactKey = (id?: string) => ["tenant-contact", id] as const;

export function useTenantContact() {
  const { session } = useAuth();
  const id = session?.user.id;
  return useQuery({
    queryKey: contactKey(id),
    enabled: !!id,
    queryFn: async (): Promise<TenantContact> => {
      if (!id) throw new Error("Please sign in again.");
      const { data, error } = await supabase.from("tenant_contacts").select("full_name,mobile").eq("id", id).single();
      if (error || !data) throw new Error("Could not load your profile. Please try again.");
      return {
        full_name: data.full_name || session?.user.user_metadata?.full_name || "",
        mobile: data.mobile || session?.user.phone || "",
      };
    },
  });
}

// The editable contact field never grants WhatsApp or tenancy access.
export async function saveTenantContact(id: string, name: string, mobile: string): Promise<TenantContact> {
  const digits = mobile.replace(/[\s()-]/g, "");
  const phone = /^[6-9]\d{9}$/.test(digits) ? "+91" + digits : /^91[6-9]\d{9}$/.test(digits) ? "+" + digits : digits;
  if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("Enter your mobile number with country code.");
  const { data, error } = await supabase.from("tenant_contacts")
    .update({ full_name: name.trim() || null, mobile: phone || null })
    .eq("id",id).select("full_name,mobile").single();
  if (error || !data) throw new Error("Could not save your profile. Please try again.");
  return data;
}
