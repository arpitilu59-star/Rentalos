import {openNotice} from "@/lib/open-notice";
import {UpdateButton} from "@/components/AppUpdate";
import { signOutFromDevice } from "@/lib/push";
import { WhatsAppProfile } from "@/components/WhatsAppProfile";
import {ProfileEmail} from "@/components/ProfileEmail";
import { reviewTime } from "@/lib/review-time";
import React, { useEffect, useState } from "react";
import { Alert, Linking, ScrollView, Switch, View } from "react-native";
import { showAlert } from "@/lib/localized-alert";
import { useT } from "@/lib/i18n";
import { Text, TextInput } from "@/components/Text";
import { useRouter } from "expo-router";
import { WEB } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button, Card, ErrorText, screen } from "@/components/ui";
import { api } from "@/lib/api";
import { ThemePicker } from "@/components/ThemePreference";
import { LangPicker } from "@/components/LangPicker";
import { contactKey, useTenantContact, saveTenantContact } from "@/lib/tenant-contact";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useColors, R } from "@/theme";
import { biometricAvailable, getBiometricOn, setBiometricOn, unlock } from "@/lib/security";
import { isVibeMuted, setVibeMuted, playVibe } from "@/lib/vibe";

export default function Profile() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const { session } = useAuth();
  const [bio, setBio] = useState(false);
  const [bioOk, setBioOk] = useState(false);
  const [sound, setSound] = useState(true);
  const qc = useQueryClient();
  const contact = useTenantContact();
  const [draftName, setName] = useState<string | null>(null);
  const [draftPhone, setPhone] = useState<string | null>(null);
  const name = draftName ?? contact.data?.full_name ?? "";
  const phone = draftPhone ?? contact.data?.mobile ?? "";
  const [del, setDel] = useState(false);
  const [delText, setDelText] = useState("");
  const docs = useQuery({
    queryKey: ["kyc"],
    enabled: !!session,
    queryFn: () => api<{verified:boolean;docs:{status:string}[]}>("kyc"),
  });
  const save = useMutation({
    mutationFn: () => saveTenantContact(session!.user.id, name, phone),
    onSuccess: (data) => {
      qc.setQueryData(contactKey(session?.user.id), data);
      setName(null);
      setPhone(null);
      void qc.invalidateQueries({ queryKey: ["home"] });
    },
  });
  const input = { backgroundColor: c.bg, borderColor: c.border, borderWidth: 1, borderRadius: R.m, padding: 12, color: c.text };
  useEffect(() => {
    (async () => {
      setBioOk(await biometricAvailable());
      setBio(await getBiometricOn());
      setSound(!(await isVibeMuted()));
    })();
  }, []);

  const row = (
    label: string,
    sub: string,
    value: boolean,
    on: (v: boolean) => void,
    disabled?: boolean,
  ) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 8,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: c.text, fontWeight: "600" }}>{label}</Text>
        <Text style={{ color: c.muted, fontSize: 12 }}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={on}
        disabled={disabled}
        trackColor={{ true: c.primary }}
      />
    </View>
  );

  return (
    <ScrollView contentContainerStyle={screen.pad} keyboardShouldPersistTaps="handled">
      <Card style={{gap:10}}>
        <View style={{ flexDirection: "row", alignItems:"center", gap:14, marginBottom:6 }}>
          <View style={{height:52,width:52,borderRadius:26,backgroundColor:c.soft,alignItems:"center",justifyContent:"center"}}>
            <Text verbatim style={{fontWeight:"700",fontSize:24,color:c.primary}}>{Array.from((contact.data?.full_name || session?.user.email || "R").trim())[0]?.toUpperCase()}</Text>
          </View>
          <View style={{flex:1}}>
            <Text editorial style={{color:c.text,fontSize:23}}>My profile</Text>
            <Text verbatim style={{color:c.muted,fontSize:13}}>{session?.user.email || session?.user.phone}</Text>
          </View>
        </View>
        <ErrorText error={contact.error ?? save.error} />
        {contact.isError && <Button title="Retry" onPress={() => void contact.refetch()} />}
        <Text style={{color:c.text}}>Full name</Text>
        <TextInput accessibilityLabel="Full name" value={name} onChangeText={v=>{save.reset();setName(v);}}
          autoComplete="name" maxLength={80} style={input} editable={!!contact.data && !save.isPending}/>
        <Text style={{color:c.text}}>Mobile number</Text>
        <TextInput accessibilityLabel="Mobile number" value={phone} onChangeText={v=>{save.reset();setPhone(v);}}
          placeholder="+91" placeholderTextColor={c.muted} autoComplete="tel" keyboardType="phone-pad" maxLength={22}
          style={input} editable={!!contact.data && !save.isPending} />
        {save.isSuccess && <Text accessibilityLiveRegion="polite" style={{color:c.primary}}>Saved successfully</Text>}
        <Button title="Save changes" busy={save.isPending}
          disabled={!contact.data || (draftName === null && draftPhone === null) || (!!name.trim() && name.trim().length < 2)}
          onPress={()=>save.mutate()} />
        <ProfileEmail />
        <View style={{ marginTop: 6, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 14, gap:8 }}>
          <Text style={{color:c.text,fontWeight:"700"}}>Document verification</Text>
          <ErrorText error={docs.error} />
          {docs.data && <Text style={{color:c.muted}}>{docs.data.verified ? "Verified" :
            docs.data.docs.some(doc=>doc.status==="pending") ? reviewTime() :
            docs.data.docs.length ? "Review your documents" : "No documents uploaded yet."}</Text>}
          <Button kind="ghost" title={docs.data?.docs.length ? "View documents" : "Verify identity with a document"} onPress={() => router.push("/(tabs)/verify")} />
          <Button kind="ghost" title="Documents & receipts" onPress={() => router.push("/documents")} />
        </View>
      </Card>
      <WhatsAppProfile key={session?.user.id} savedPhone={contact.data?.mobile} />
      <Text editorial style={{color:c.text,fontSize:22}}>Settings</Text>
      <Card>
        {row(
          "Fingerprint / face lock",
          bioOk ? "App kholte waqt unlock maange" : "Is phone par set nahi hai",
          bio,
          async (v) => {
            if (v && !(await unlock())) return;
            await setBiometricOn(v);
            setBio(v);
          },
          !bioOk,
        )}
        {row("Welcome sound", "App kholte hi halki si vibe tone", sound, async (v) => {
          setSound(v);
          await setVibeMuted(!v);
          if (v) void playVibe(true);
        })}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: "700" }}>Language</Text>
        <LangPicker />
        <ThemePicker />
        {process.env.EXPO_PUBLIC_DISTRIBUTION !== "play" && <UpdateButton/>}
            <Button kind="ghost" title="Take the survey" onPress={()=>openNotice({link:"/survey"},"tenant",router)}/>
            <Button kind="ghost" title="Review RentalOS" onPress={()=>openNotice({link:"/review"},"tenant",router)}/>
      </Card>
      <Button
        kind="ghost"
        title="Notification settings"
        onPress={() => router.push("/notification-settings")}
      />
      <Button kind="ghost" title="Rent & bills" onPress={() => router.push("/bills")} />
      <Button kind="ghost" title="Meter reading bhejein" onPress={() => router.push("/meter")} />
      <Button
        kind="ghost"
        title="Maintenance complaints"
        onPress={() => router.push("/maintenance")}
      />
      <Button kind="ghost" title="Saved rooms" onPress={() => router.push("/saved")} />
      <Button kind="ghost" title="My booking requests" onPress={() => router.push("/bookings")} />
      <Button
        kind="ghost"
        title="My roommate profile"
        onPress={() => router.push("/roommate-profile")}
      />
      <Button kind="ghost" title="Open full website" onPress={() => Linking.openURL(WEB)} />
      <Button
        kind="ghost"
        title="Help & support"
        onPress={() => router.push("/support" as never)}
      />
      <Button
        kind="ghost"
        title="Privacy policy"
        onPress={() => Linking.openURL(`${WEB}/privacy`)}
      />
      <Button
        kind="ghost"
        title="Delete my account"
        onPress={() =>
          Alert.prompt
            ? Alert.prompt(
                t("Account delete karein?"),
                t("Ye wapas nahi ho sakta. Confirm karne ke liye DELETE likhein."),
                async (t) => {
                  try {
                    await api("account/delete", { confirm: t });
                    await signOutFromDevice();
                  } catch (e) {
                    showAlert("Error", e instanceof Error ? e.message : "Try again");
                  }
                },
              )
            : setDel(true)
        }
      />
      {del && (
        <Card style={{ gap: 8 }}>
          <Text style={{ color: c.danger, fontWeight: "700" }}>
            Account permanently delete hoga.
          </Text>
          <TextInput
            value={delText}
            onChangeText={setDelText}
            placeholder="Confirm ke liye DELETE likhein"
            placeholderTextColor={c.muted}
            autoCapitalize="characters"
            style={{
              backgroundColor: c.bg,
              borderColor: c.border,
              borderWidth: 1,
              borderRadius: R.m,
              padding: 12,
              color: c.text,
            }}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              kind="ghost"
              title="Cancel"
              onPress={() => {
                setDel(false);
                setDelText("");
              }}
            />
            <Button
              kind="danger"
              title="Delete"
              style={{ flex: 1 }}
              disabled={delText !== "DELETE"}
              onPress={async () => {
                try {
                  await api("account/delete", { confirm: delText });
                  await signOutFromDevice();
                } catch (e) {
                  showAlert("Error", e instanceof Error ? e.message : "Try again");
                }
              }}
            />
          </View>
        </Card>
      )}
      <Button
        kind="danger"
        title="Sign out"
        onPress={() =>
          showAlert(t("Sign out?"), "", [
            { text: t("Cancel"), style: "cancel" },
            { text: t("Sign out"), style: "destructive", onPress: () => signOutFromDevice() },
          ])
        }
      />
    </ScrollView>
  );
}
