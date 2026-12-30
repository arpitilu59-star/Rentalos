import { WinterRoot } from "@/components/winter2027";
import { EditorialType } from "@/components/Text";
import { BrandIntro } from "@/components/Brand";
import { withAccountDeadline } from "@/lib/account-deadline";
import {AppUpdate} from "@/components/AppUpdate";
import {openNotice} from "@/lib/open-notice";
import {api as noticeApi} from "@/lib/api";
import { ThemeProvider } from "@/components/ThemePreference";
import React, { useEffect, useRef, useState } from "react";
import { View, Image, Linking } from "react-native";
import { Text } from "@/components/Text";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/lib/auth";
import { useColors } from "@/theme";
import { keepPushRegistration, listenForNotificationTaps, signOutFromDevice } from "@/lib/push";
import { period, clock } from "@/components/winter2027/clock";
import { playVibe } from "@/lib/vibe";
import { biometricAvailable, getBiometricOn, unlock } from "@/lib/security";
import { Button } from "@/components/ui";
import { configured, supabase } from "@/lib/supabase";
import { LangProvider, useT } from "@/lib/i18n";
import { OnboardingProvider, useOnboarding } from "@/lib/onboarding";

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 20_000 } } });

function Gate() {
  const { session, loading, delayed, retry } = useAuth();
  const router = useRouter();
  const c = useColors();
  const t = useT();
  const { done: onboarded } = useOnboarding();
  const [lock, setLock] = useState<"checking" | "open" | "locked" | "error">("checking");
  const [attempt, setAttempt] = useState(0);
  const played = useRef(false);
  const userId = session?.user.id;
  const ready = configured && !loading && onboarded !== null && lock === "open";
  useEffect(() => {
    let active = true;
    async function checkLock() {
      try {
        const enabled = await getBiometricOn();
        const needsUnlock = enabled && (await biometricAvailable());
        if (!active) return;
        const granted = !needsUnlock || (await unlock());
        if (active) setLock(granted ? "open" : "locked");
      } catch {
        if (active) setLock("error");
      }
    }
    void checkLock();
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (lock === "open" && !played.current) {
      played.current = true;
      const event = period(clock.now());
      if (!event.timer && !event.greeting) void playVibe();
    }
  }, [lock]);

  useEffect(() => {
    if (lock === "open" && userId) return keepPushRegistration(userId);
  }, [lock, userId]);

  const membership = useQuery({
    queryKey: ["portal-membership", session?.user.id, "tenant"],
    enabled: configured && !!session && lock === "open",
    staleTime: Infinity,
    retry: false,
    networkMode: "always",
    queryFn: ({ signal }) => withAccountDeadline(signal, async (requestSignal) => {
      const { data, error } = await supabase.rpc("claim_primary_role", { _role: "tenant" }).abortSignal(requestSignal);
      if (error || data !== "tenant") throw error ?? new Error("Account check failed");
      return data;
    }),
  });

  const canNavigate=ready && (!session || membership.isSuccess);
  // Keep a reception QR through sign-in. Never retain a private invitation fragment.
  const deferredJoin=useRef<string|null>(null);
  const canJoin=!!userId&&canNavigate;
  const [joinPath,setJoinPath]=useState("");
  useEffect(()=>{
    if(process.env.EXPO_PUBLIC_PG_INVITES!=="true")return;
    let active=true;
    const read=(url:string|null)=>{
      if(!url||!active)return;
      try{
        const u=new URL(url);
        if(u.origin==="https://www.rentalos.in"&&/^\/join\/(?:property\/[0-9a-f-]{36})?$/i.test(u.pathname)){
          deferredJoin.current=u.pathname;setJoinPath(u.pathname);
        }
      }catch{/* unrelated link */}
    };
    void Linking.getInitialURL().then(read).catch(()=>undefined);
    const sub=Linking.addEventListener("url",e=>read(e.url));
    return ()=>{active=false;sub.remove()};
  },[]);
  useEffect(()=>{
    if(!canJoin||!joinPath||!deferredJoin.current)return;
    const id=setTimeout(()=>{router.replace(joinPath as never);deferredJoin.current=null;setJoinPath("")},0);
    return ()=>clearTimeout(id);
  },[canJoin,joinPath,router]);
  useEffect(()=>{
    if(!canNavigate||!userId)return;
    return listenForNotificationTaps(n=>{
      openNotice(n,"tenant",router);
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
  if (session && lock === "open" && membership.isError) return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: c.bg }}>
      <Text style={{ color: c.text }}>Could not open your account. Check your connection.</Text>
      <Button title={t("Try again")} onPress={() => void membership.refetch()} />
      <Button title={t("Sign out")} onPress={() => void signOutFromDevice()} />
    </View>
  );
  if (loading || (session && lock === "open" && !membership.isSuccess) || lock === "checking" || onboarded === null)
    return (
      <View
        style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}
      >
        <Image source={require("../assets/icon.png")} resizeMode="contain" accessibilityLabel="RentalOS" style={{ width: 136, height: 136 }} />
      </View>
    );
  if (lock !== "open") {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          backgroundColor: c.bg,
          padding: 24,
        }}
      >
        <Text style={{ color: c.text, fontSize: 20, fontWeight: "700" }}>
          {lock === "error" ? "Could not check your device lock." : "Rentalos is locked"}
        </Text>
        <Button
          title={lock === "error" ? "Try again" : "Unlock"}
          onPress={() => {
            setLock("checking");
            setAttempt((value) => value + 1);
          }}
        />
      </View>
    );
  }
  return (
    <>{process.env.EXPO_PUBLIC_DISTRIBUTION !== "play" && <AppUpdate/>}<Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        contentStyle: { backgroundColor: c.bg },
      }}
    >
      <Stack.Protected guard={!session && !onboarded}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="join/index" options={{ title:"Join your PG" }}/>
        <Stack.Screen name="join/property/[property]" options={{ title:"Request invitation" }}/>
        <Stack.Screen name="stay" options={{ title: t("My stay") }} />
        <Stack.Screen name="meter" options={{ title: t("Meter reading") }} />
        <Stack.Screen
          name="notification-settings"
          options={{ title: t("Notification settings") }}
        />
        <Stack.Screen name="documents" options={{ title: t("Documents") }} />
        <Stack.Screen name="room/[id]" options={{ title: t("Room") }} />
        <Stack.Screen name="chat/[id]" options={{ title: t("Chat") }} />
        <Stack.Screen name="book/[roomId]" options={{ title: t("Book this room") }} />
        <Stack.Screen name="bookings" options={{ title: t("My requests") }} />
        <Stack.Screen name="bills" options={{ title: t("Rent & bills") }} />
        <Stack.Screen name="pay/[billId]" options={{ title: t("Pay rent") }} />
        <Stack.Screen name="maintenance" options={{ title: t("Maintenance") }} />
        <Stack.Screen name="saved" options={{ title: t("Saved rooms") }} />
        <Stack.Screen name="roommate-profile" options={{ title: t("My roommate profile") }} />
        <Stack.Screen name="feedback" />
        <Stack.Screen name="support" />
      </Stack.Protected>
    </Stack></>
  );
}

export default function Root() {
  return (
    <QueryClientProvider client={qc}>
      <EditorialType><ThemeProvider><LangProvider>
        <AuthProvider>
          <StatusBar style="auto" />
          <WinterRoot app="tenant">
          <OnboardingProvider>
            <Gate /><BrandIntro />
          </OnboardingProvider>
          </WinterRoot>
        </AuthProvider>
      </LangProvider></ThemeProvider></EditorialType>
    </QueryClientProvider>
  );
}
