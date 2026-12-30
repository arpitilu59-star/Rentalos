import { WinterRoot } from "@/components/winter2027";
import { EditorialType } from "@/components/Text";
import { BrandIntro } from "@/components/Brand";
import { withAccountDeadline } from "@/lib/account-deadline";
import {AppUpdate} from "@/components/AppUpdate";
import {openNotice} from "@/lib/open-notice";
import {api as noticeApi} from "@/lib/api";
import { signOutFromDevice } from "@/lib/push";
import { Button } from "@/components/ui";
import { ThemeProvider } from "@/components/ThemePreference";
import { LangProvider, useT } from "@/lib/i18n";
import React,{useEffect} from "react";
import { Image, View } from "react-native";
import { Text } from "@/components/Text";
import {Stack,useRouter} from "expo-router";
import { listenForNotificationTaps } from "@/lib/push";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/lib/auth";
import { configured, supabase } from "@/lib/supabase";
import { useColors } from "@/theme";

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } });

function Gate() {
  const { session, loading, delayed, retry } = useAuth();
  const router=useRouter();
  const userId=session?.user.id;
  const c = useColors();
  const t = useT();

  const membership = useQuery({
    queryKey: ["portal-membership", session?.user.id, "landlord"],
    enabled: configured && !!session,
    staleTime: Infinity,
    retry: false,
    networkMode: "always",
    queryFn: ({ signal }) => withAccountDeadline(signal, async (requestSignal) => {
      const { data, error } = await supabase.rpc("claim_primary_role", { _role: "landlord" }).abortSignal(requestSignal);
      if (error || data !== "landlord") throw error ?? new Error("Account check failed");
      return data;
    }),
  });

  const canNavigate=configured&&!loading&&(!session||membership.isSuccess);
  useEffect(()=>{
    if(!canNavigate||!userId)return;
    return listenForNotificationTaps(n=>{
      openNotice(n,"landlord",router);
      if(n.id)void noticeApi("notif/read",{id:n.id}).then(()=>{
        void qc.invalidateQueries({queryKey:["notifs"]});
        void qc.invalidateQueries({queryKey:["unread-count"]});
      }).catch(()=>undefined)
    })
  },[canNavigate,userId,router]);

  if (!configured) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: c.bg }}>
        <Text style={{ color: c.text, fontSize: 16 }}>
          The app could not start. Contact support.
        </Text>
      </View>
    );
  }
  if (loading && delayed) return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: c.bg }}>
      <Text style={{ color: c.text }}>Check your internet connection and try again.</Text>
      <Button title={t("Try again")} onPress={retry} />
    </View>
  );
  if (session && membership.isError) return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: c.bg }}>
      <Text style={{ color: c.text }}>Could not open your account. Check your connection.</Text>
      <Button title={t("Try again")} onPress={() => void membership.refetch()} />
      <Button title={t("Sign out")} onPress={() => void signOutFromDevice()} />
    </View>
  );
  if (loading || (session && !membership.isSuccess))
    return (
      <View
        style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}
      >
        <Image source={require("../assets/icon.png")} resizeMode="contain" accessibilityLabel="RentalOS Partner" style={{ width: 136, height: 136 }} />
      </View>
    );
  const head = {
    headerStyle: { backgroundColor: c.bg },
    headerTintColor: c.text,
    contentStyle: { backgroundColor: c.bg },
  };
  return (
    <>{process.env.EXPO_PUBLIC_DISTRIBUTION !== "play" && <AppUpdate/>}<Stack screenOptions={head}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="property-form" options={{ title: t("Property") }} />
        <Stack.Screen name="bulk-invite" options={{ title: "Bulk assign & invite" }} />
        <Stack.Screen name="room-form" options={{ title: t("Room") }} />
        <Stack.Screen name="listing/[roomId]" options={{ title: t("Room list karein") }} />
        <Stack.Screen name="terms/[propertyId]" options={{ title: t("Rental terms") }} />
        <Stack.Screen name="photos" options={{ title: t("Live photos") }} />
        <Stack.Screen name="tenant-form" options={{ title: t("Tenant") }} />
        <Stack.Screen name="bill/[id]" options={{ title: t("Bill") }} />
        <Stack.Screen name="tenant-statement" options={{ title: t("Tenant statement") }} />
        <Stack.Screen name="terms-history" options={{ title: t("Terms versions") }} />
        <Stack.Screen name="partner-import" options={{ title: t("Partner import") }} />
        <Stack.Screen name="bill-new" options={{ title: t("Naya bill") }} />
        <Stack.Screen name="videos" options={{ title: t("Room video") }} />
        <Stack.Screen name="expenses" options={{ title: t("Kharche") }} />
        <Stack.Screen name="tenant-verify" options={{ title: t("Verification request") }} />
        <Stack.Screen name="reports" options={{ title: t("Reports") }} />
        <Stack.Screen name="meter-analysis" options={{ title: t("Meter analysis") }} />
        <Stack.Screen name="inquiry/[id]" options={{ title: t("Message") }} />
        <Stack.Screen name="meter-add" options={{ title: t("Meter reading") }} />
        <Stack.Screen name="subscription" options={{ title: t("Plan & features") }} />
        <Stack.Screen name="verification" options={{ title: t("Verification") }} />
        <Stack.Screen name="settings" options={{ title: t("Settings") }} />
        <Stack.Screen name="notifications" options={{ title: t("Notifications") }} />
        <Stack.Screen name="deposit-form" options={{ title: t("Deposit") }} />
        <Stack.Screen name="move-form" options={{ title: t("Move-in / Move-out") }} />
        <Stack.Screen name="profile" />
        <Stack.Screen name="feedback" />
        <Stack.Screen name="support" />
      </Stack.Protected>
    </Stack></>
  );
}

export default function Root() {
  return (
    <QueryClientProvider client={qc}>
      <EditorialType><ThemeProvider><LangProvider><AuthProvider>
        <StatusBar style="auto" />
        <WinterRoot app="partner"><Gate /><BrandIntro /></WinterRoot>
      </AuthProvider></LangProvider></ThemeProvider></EditorialType>
    </QueryClientProvider>
  );
}
