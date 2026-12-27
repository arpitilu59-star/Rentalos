import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { ProfileEmail } from "./ProfileEmail";
import { Button } from "./ui/button";

export function TenantContact() {
  const { user } = useAuth();
  return user ? <ContactForm key={user.id} id={user.id} phone={user.phone} /> : null;
}

function ContactForm({ id, phone }: { id: string; phone?: string }) {
  const qc = useQueryClient();
  const key = ["tenant-contact", id];
  const contact = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tenant_contacts")
        .select("full_name,mobile")
        .eq("id", id)
        .single();
      if (error || !data) throw new Error("Could not load your profile.");
      return data;
    },
  });
  const [name, setName] = useState<string>();
  const [number, setNumber] = useState<string>();
  const fullName = name ?? contact.data?.full_name ?? "";
  const mobile = number ?? contact.data?.mobile ?? phone ?? "";
  const save = useMutation({
    mutationFn: async () => {
      const digits = mobile.replace(/[\s()-]/g, "");
      const normalized = /^[6-9]\d{9}$/.test(digits)
        ? "+91" + digits
        : /^91[6-9]\d{9}$/.test(digits)
          ? "+" + digits
          : digits;
      if (normalized && !/^\+[1-9]\d{7,14}$/.test(normalized))
        throw new Error("Enter a mobile number with the country code.");
      const { data, error } = await supabase
        .from("tenant_contacts")
        .update({ full_name: fullName.trim() || null, mobile: normalized || null })
        .eq("id", id)
        .select("full_name,mobile")
        .single();
      if (error || !data) throw new Error("Could not save changes. Please try again.");
      return data;
    },
    onSuccess: (saved) => {
      qc.setQueryData(key, saved);
      setName(undefined);
      setNumber(undefined);
    },
  });
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5">
      <h2>Contact details</h2>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (contact.data && !save.isPending) save.mutate();
        }}
      >
        <fieldset disabled={!contact.data || save.isPending} className="grid min-w-0 gap-4">
          <label className="grid gap-1 text-sm font-medium">
            Full name
            <input
              className="rounded-xl border bg-background p-3"
              autoComplete="name"
              maxLength={80}
              minLength={2}
              value={fullName}
              onChange={(e) => {
                setName(e.target.value);
                save.reset();
              }}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Mobile number
            <input
              type="tel"
              autoComplete="tel"
              placeholder="+91"
              className="rounded-xl border bg-background p-3"
              maxLength={22}
              value={mobile}
              onChange={(e) => {
                setNumber(e.target.value);
                save.reset();
              }}
            />
          </label>
          <Button className="w-fit" disabled={name === undefined && number === undefined}>
            {save.isPending ? "Saving…" : "Save changes"}
          </Button>
        </fieldset>
        {contact.isError && (
          <Button type="button" variant="outline" onClick={() => void contact.refetch()}>
            Retry loading profile
          </Button>
        )}
        {save.isError && (
          <p className="text-destructive text-sm" role="alert">
            {save.error.message}
          </p>
        )}
        {save.isSuccess && (
          <p className="text-sm" role="status">
            Contact details saved.
          </p>
        )}
      </form>
      <ProfileEmail />
    </section>
  );
}
