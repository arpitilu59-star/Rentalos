import { WinterGreeting, RentTrim, useWinter, Frost } from "@/components/winter2027";
import { InsightsCard } from "@/components/InsightsCard";
import React from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "@/components/Text";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card, ErrorText } from "@/components/ui";
import { SkeletonList } from "@/components/Skeleton";
import { useColors, inr, dmy } from "@/theme";
import { useT } from "@/lib/i18n";

type Home = {
  upcoming: Array<{ id: string; due_date: string; left: number; tenant: string; room: string }>;
  recent: Array<{ id: string; title: string; body: string | null; created_at: string }>;
  properties: number;
  rooms: number;
  beds: number;
  filled: number;
  vacant: number;
  due: number;
  overdue: number;
  collected: number;
  pending: { bookings: number; payments: number; meters: number; tickets: number };
};

export default function HomeTab() {
  const c = useColors();
  const winter=useWinter();
  const t = useT();
  const router = useRouter();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () =>
      api<{ name: string | null; upi: string | null; address: string | null; city: string | null }>(
        "l/me",
      ),
  });
  const q = useQuery({ queryKey: ["home"], queryFn: () => api<Home>("l/home") });
  const d = q.data;
  const stat = (label: string, value: string, go: string, tone?: string) => (
    <Pressable
      style={{ flex: 1, minWidth: "46%" }}
      onPress={() => router.push(go as never)}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
    >
      <Card style={{ gap: 5, backgroundColor: c.soft }}>
        <Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text>
        <Text style={{ color: tone ?? c.text, fontSize: 20, fontWeight: "800" }}>{value}</Text>
      </Card>
    </Pressable>
  );
  const todo = (
    n: number,
    text: string,
    go: string,
    tone: string,
    icon: keyof typeof Ionicons.glyphMap,
  ) =>
    n > 0 ? (
      <Pressable key={text} onPress={() => router.push(go as never)} accessibilityRole="button">
        <Card
          style={{
            flexDirection: "row",
            gap: 12,
            alignItems: "center",
            borderLeftWidth: winter?1:4,
            ...(winter?{padding:12}:{}),
            borderLeftColor: winter?c.border:tone,
          }}
        >
          {winter ? <View style={{padding:7,borderRadius:10,backgroundColor:c.soft}}>
            <Frost phase={4}/><Ionicons name={icon} size={18} color={tone}/>
          </View> : <Ionicons name={icon} size={22} color={tone} />}
          <Text style={{ color: c.text, fontWeight: "700", flex: 1 }}>{text}</Text>
          <Ionicons name="chevron-forward" size={18} color={c.muted} />
        </Card>
      </Pressable>
    ) : null;
  // Highest-priority first: money overdue → verify payments → new bookings → meters → complaints.
  const items = d
    ? [
        todo(
          d.overdue > 0 ? 1 : 0,
          t("{amount} rent overdue hai", { amount: inr(d.overdue) }),
          "/money",
          c.danger,
          "alert-circle-outline",
        ),
        todo(
          d.pending.payments,
          t("{count} payment proof verify karne hain", { count: d.pending.payments }),
          "/money",
          c.gold,
          "shield-checkmark-outline",
        ),
        todo(
          d.pending.bookings,
          t("{count} naye booking requests", { count: d.pending.bookings }),
          "/requests",
          c.gold,
          "mail-unread-outline",
        ),
        todo(
          d.pending.meters,
          t("{count} meter readings approve karni hain", { count: d.pending.meters }),
          "/money",
          c.gold,
          "speedometer-outline",
        ),
        todo(
          d.pending.tickets,
          t("{count} complaints khuli hain", { count: d.pending.tickets }),
          "/requests",
          c.primary,
          "construct-outline",
        ),
      ].filter(Boolean)
    : [];
  const [greetingVisible, setGreetingVisible] = React.useState(true);
  return (
    <ScrollView
      scrollEventThrottle={100}
      onScroll={({nativeEvent}) => setGreetingVisible(nativeEvent.contentOffset.y < 50)}
      contentContainerStyle={winter ? {paddingHorizontal:14,paddingBottom:24,gap:12} : { padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} />}
    >
      <WinterGreeting visible={greetingVisible}>{winter ? (
        <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:3,marginBottom:3}}>
          <Text style={{fontSize:13,fontWeight:"700",color:c.text}}>Namaste,</Text>
          <Text verbatim style={{fontSize:13,fontWeight:"700",color:c.text,flexShrink:1}}>{me.data?.name || "Landlord"}</Text>

        </View>
      ) : <>
        <Text style={{ color: c.muted }}>Namaste</Text>
        <Text editorial style={{ color: c.text, fontSize: 30, fontWeight: "800", letterSpacing: -0.8 }}>
          {me.data?.name ?? "Landlord"}
        </Text>
</>}
      </WinterGreeting>
      <ErrorText error={q.error ?? me.error} />
      {!d ? (
        <SkeletonList n={3} height={80} />
      ) : (
        <>
          <Pressable accessibilityRole="button" onPress={() => router.push("/money" as never)} style={{backgroundColor:c.hero, borderRadius:18, padding:20, gap:6,...(winter?{paddingLeft:16,paddingRight:87,minHeight:108,borderWidth:1,borderColor:"#f6dfad80",justifyContent:"center" as const}:{})}}>
            <RentTrim />
            <Text style={{color:winter?"#ffe6ac":c.heroMuted,fontWeight:winter?"700":"400",fontSize:winter?13:15}}>Is mahine collect hua</Text>
            <Text style={{color:c.heroText, fontSize:winter?28:32, fontWeight:"700",letterSpacing:-1}}>{inr(d.collected)}</Text>
          </Pressable>
          <View style={winter?{backgroundColor:c.card,borderRadius:19,borderWidth:1,borderColor:c.border,paddingHorizontal:12,paddingVertical:3}:{marginBottom:8}}>
            {winter&&<Frost phase={3}/>}
            {([
              ["Bhare / khali beds",d.filled+" / "+d.vacant,"/tenants"],
              ["Booking requests",String(d.pending.bookings),"/requests"],
              ["Verify payments",String(d.pending.payments),"/money"],
              ["Maintenance",String(d.pending.tickets),"/requests"],
            ] as const).map(([label,value,dest],index)=>(
              <Pressable key={label} accessibilityRole="button" onPress={()=>router.push(dest as never)}
                style={{flexDirection:"row",alignItems:"center",gap:winter?9:12,minHeight:winter?48:52,paddingVertical:winter?6:10,borderBottomWidth:winter&&index===3?0:1,borderBottomColor:winter?c.border+"75":c.border}}>
                {winter&&<View style={{height:32,width:32,borderRadius:10,justifyContent:"center",alignItems:"center",backgroundColor:c.soft}}>
                  <Ionicons name={(['bed-outline','calendar-outline','shield-checkmark-outline','construct-outline'] as const)[index]} size={17} color={c.primary}/>
                  <Frost phase={index+1} capSize={index===0?14:0} side="left"/>
                </View>}
                <Text style={{flex:1,fontSize:winter?14:16,color:c.text}}>{label}</Text>
                <Text style={{fontWeight:"700",fontSize:16,color:c.text}}>{value}</Text>
                <Ionicons name="chevron-forward" size={15} color={c.muted}/>
              </Pressable>
            ))}
          </View>
          {d.properties === 0 || d.rooms === 0 ? (
            <Card>
              <Text style={{ color: c.text, fontWeight: "800" }}>Shuru karne ke steps</Text>
              {[
                [d.properties > 0, "Property add karein", "/rooms"],
                [d.rooms > 0, "Room / beds add karein", "/rooms"],
                [d.filled > 0, "Pehla tenant add karein", "/tenants"],
                [d.collected > 0, "Pehla payment collect karein", "/money"],
              ].map(([done, label, href]) => (
                <Pressable
                  key={String(label)}
                  onPress={() => router.push(href as never)}
                  style={{ minHeight: 44, paddingVertical: 9, justifyContent: "center", flexDirection: "row", alignItems: "center", gap: 10 }}
                >
                  <Ionicons name={done ? "checkmark-circle" : "ellipse-outline"} size={19} color={done ? c.ok : c.muted} />
                  <Text style={{ flex: 1, color: done ? c.ok : c.text }}>
                    {String(label)}
                  </Text>
                </Pressable>
              ))}
            </Card>
          ) : null}
          <Text style={{ color: c.text, fontSize: 16, fontWeight: "800" }}>Action required</Text>
          {items.length ? (
            items
          ) : (
            <Card>
              <Text style={{ color: c.muted }}>Abhi koi kaam pending nahi hai. 🎉</Text>
            </Card>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {stat("Rooms / beds", `${d.rooms} / ${d.beds}`, "/rooms")}
            {stat("Baaki rent", inr(d.due), "/money", d.due ? c.warn : c.text)}
          </View>
          {d.upcoming.length ? (
            <>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: "800", marginTop: 4 }}>
                Agle 7 din mein due
              </Text>
              {d.upcoming.map((u) => (
                <Pressable key={u.id} onPress={() => router.push("/money" as never)}>
                  <Card style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ color: c.text, flex: 1 }}>
                      {u.tenant} · Room {u.room}
                    </Text>
                    <Text style={{ color: c.text, fontWeight: "700" }}>
                      {inr(u.left)} · {dmy(u.due_date)}
                    </Text>
                  </Card>
                </Pressable>
              ))}
            </>
          ) : null}
          {d.recent.length ? (
            <>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: "800", marginTop: 4 }}>
                Haal ki activity
              </Text>
              {d.recent.map((r) => (
                <Pressable key={r.id} onPress={() => router.push("/notifications" as never)}>
                  <Card style={{ gap: 5, backgroundColor: c.soft }}>
                    <Text style={{ color: c.text, fontWeight: "700" }}>{r.title}</Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>{dmy(r.created_at)}</Text>
                  </Card>
                </Pressable>
              ))}
            </>
          ) : null}
          {me.data && !me.data.upi ? (
            <Pressable onPress={() => router.push("/settings" as never)}>
              <Card style={{ borderColor: c.warn }}>
                <Text style={{ color: c.text, fontWeight: "700" }}>UPI ID add karein</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  Bina UPI ID ke tenants rent nahi bhej paate aur room list nahi hoga.
                </Text>
              </Card>
            </Pressable>
          ) : null}
          {me.data && me.data.upi && (!me.data.address || !me.data.city) ? (
            <Pressable onPress={() => router.push("/settings" as never)}>
              <Card style={{ borderColor: c.warn }}>
                <Text style={{ color: c.text, fontWeight: "700" }}>
                  Address aur city add karein
                </Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  Ye tenants ko jaane wale bill PDF mein dikhte hain.
                </Text>
              </Card>
            </Pressable>
          ) : null}
          <InsightsCard />
          <Pressable onPress={() => router.push("/reports" as never)}>
            <Card style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: c.text, fontWeight: "700" }}>
                📊 Reports (income, baaki, occupancy)
              </Text>
              <Text style={{ color: c.primary, fontWeight: "700" }}>Dekhein ›</Text>
            </Card>
          </Pressable>
        </>
      )}
      <Pressable onPress={() => router.push("/settings" as never)}>
        <Text style={{ color: c.primary, fontWeight: "700", textAlign: "center", padding: 8 }}>
          Settings
        </Text>
      </Pressable>
    </ScrollView>
  );
}
