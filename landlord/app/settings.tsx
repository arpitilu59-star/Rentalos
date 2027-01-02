import {AccountClosure} from "@/components/AccountClosure";
import {openNotice} from "@/lib/open-notice";
import {UpdateButton} from "@/components/AppUpdate";
import { signOutFromDevice } from "@/lib/push";
import { WhatsAppProfile } from "@/components/WhatsAppProfile";
import {ProfileEmail} from "@/components/ProfileEmail";
import React, { useEffect, useState } from "react";
import { ScrollView, View, Pressable } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { Text } from "@/components/Text";
import { Button, Card, ErrorText } from "@/components/ui";
import { Field } from "@/lib/ui2";
import { useColors } from "@/theme";
import { ThemePicker } from "@/components/ThemePreference";
import { LangPicker } from "@/components/LangPicker";

type Profile = {
  full_name: string | null;
  business_name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  upi: string | null;
  bank_details: string | null;
};
const tabs = [
  "Profile",
  "Help & feedback",
  "Document verification",
  "Bank details",
  "Language",
  "Appearance",
  "Account",
];
export default function Settings() {
  const c = useColors();
  const router = useRouter();
  const qc = useQueryClient();
  const [tab, setTab] = useState("Profile");
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<Profile>("l/me") });
  const [form, setForm] = useState<Profile>({
    full_name: "",
    business_name: "",
    phone: "",
    address: "",
    city: "",
    upi: "",
    bank_details: "",
  });
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (me.data && !dirty) setForm(me.data);
  }, [me.data, dirty]);
  const save = useMutation({
    mutationFn: () =>
      api(
        "l/profile/save",
        tab === "Bank details"
          ? { upi_id: form.upi, bank_details: form.bank_details }
          : {
              full_name: form.full_name,
              business_name: form.business_name,
              phone: form.phone,
              address: form.address,
              city: form.city,
            },
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me"] });
      setDirty(false);
    },
  });
  const field = (key: keyof Profile, label: string, multiline = false) => (
    <Field
      label={label}
      value={form[key] ?? ""}
      onChange={(v) => {
        setForm((f) => ({ ...f, [key]: v }));
        setDirty(true);
        save.reset();
      }}
      multiline={multiline}
      maxLength={multiline ? 400 : 160}
    />
  );
  const link = (title: string, path: string) => (
    <Button kind="ghost" title={title} onPress={() => router.push(path as never)} />
  );
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={{ color: c.text, fontSize: 28, fontWeight: "800" }}>Settings</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {tabs.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === name }}
            onPress={() => {
              setTab(name);
              save.reset();
            }}
            style={{
              padding: 13,
              borderRadius: 16,
              backgroundColor: tab === name ? c.primary : c.card,
              borderColor: c.border,
              borderWidth: 1,
            }}
          >
            <Text style={{ color: tab === name ? c.onPrimary : c.text, fontWeight: "600" }}>
              {name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Card style={{ gap: 14 }}>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: "700" }}>{tab}</Text>
        {(tab === "Profile" || tab === "Bank details") && (
          <>
            <ErrorText error={me.error} />
            {me.isPending ? (
              <Text style={{ color: c.muted }}>Loading…</Text>
            ) : me.isError ? (
              <Button
                title="Try again"
                onPress={() => {
                  void me.refetch();
                }}
              />
            ) : (
              <>
                {tab === "Profile" ? (
                  <>
                    {field("full_name", "Full name")}
                    {field("business_name", "Business / property name")}
                    {field("phone", "Phone")}
                    {field("address", "Address", true)}
                    {field("city", "City")}
                    <ProfileEmail />
                  </>
                ) : (
                  <>
                    <Text style={{ color: c.muted }}>
                      These payment details are shown on your bills.
                    </Text>
                    {field("upi", "UPI ID")}
                    {field("bank_details", "Account holder, account number, bank & IFSC", true)}
                  </>
                )}
                <ErrorText error={save.error} />
                {save.isSuccess && <Text style={{ color: c.ok }}>Saved successfully</Text>}
                <Button title="Save changes" busy={save.isPending} onPress={() => save.mutate()} />
              </>
            )}
          </>
        )}
        {tab === "Profile" && <AccountClosure/>}
        {tab === "Profile" && <WhatsAppProfile savedPhone={me.data?.phone} />}
        {tab === "Help & feedback" && (
          <>
            {link("Help & support", "/support")}
            {link("Share feedback", "/feedback")}
            <Text style={{ color: c.muted }}>support@rentalos.in · +91 9252199283</Text>
          </>
        )}
        {tab === "Document verification" && (
          <>
            <Text style={{ color: c.muted }}>
              Review your submitted documents and verification status.
            </Text>
            {link("Open document verification", "/verification")}
          </>
        )}
        {tab === "Bank details" && (
          <Text style={{ color: c.muted, fontSize: 12 }}>
            Never add your PIN, OTP or bank password.
          </Text>
        )}
        {tab === "Language" && <LangPicker />}
        {tab === "Appearance" && <ThemePicker />}
        {tab === "Account" && (
          <>
            {process.env.EXPO_PUBLIC_DISTRIBUTION !== "play" && <UpdateButton/>}
            <Button kind="ghost" title="Take the survey" onPress={()=>openNotice({link:"/survey"},"landlord",router)}/>
            <Button kind="ghost" title="Review RentalOS" onPress={()=>openNotice({link:"/review"},"landlord",router)}/>
            {link("Plan & features", "/subscription")}
            {link("Partner CSV import", "/partner-import")}
            <Button
              kind="ghost"
              title="Sign out"
              onPress={() => {
                void signOutFromDevice();
              }}
            />
          </>
        )}
      </Card>
      <Text style={{ color: c.muted, fontSize: 12 }}>
        Additional charges are managed beside each room’s rent.
      </Text>
    </ScrollView>
  );
}
