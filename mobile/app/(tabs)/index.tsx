import { Ionicons } from "@expo/vector-icons";
import { WinterGreeting, RentTrim, useWinter, Frost } from "@/components/winter2027";
import { activeLocale } from "@/lib/current-language";
import React from "react";
import { AppState, Image, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "@/components/Text";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { publicRooms } from "@/lib/public-rooms";
import { cover } from "@/lib/rooms";
import { roomVideoQuery, RoomVideoCover } from "@/components/RoomVideo";
import { Button, Card, ErrorText, screen } from "@/components/ui";
import { useColors, inr } from "@/theme";

type Home = {
  name: string | null;
  verified?: boolean;
  tenancies: Array<{
    id: string;
    rent_share?: number | null;
    rooms: {
      room_number: string;
      rent_amount: number;
      properties: { name: string; myr_city: string | null; city: string | null } | null;
    } | null;
  }>;
  outstanding: number;
  nextDue: { total_amount: number; amount_paid: number; due_date: string } | null;
  pendingBookings: Array<{
    id: string;
    status: string;
    rooms: { room_number: string; rent_amount: number; properties: { name: string } | null } | null;
  }>;
};

export default function HomeTab() {
  const c = useColors();
  const winter=useWinter();
  const router = useRouter();
  const invites=useQuery({queryKey:["pg-pending"],enabled:process.env.EXPO_PUBLIC_PG_INVITES==="true",retry:false,queryFn:()=>api<{invites:unknown[]}>("pg/pending")});
  const q = useQuery({ queryKey: ["home"], queryFn: () => api<Home>("home") });
  const [greetingVisible, setGreetingVisible] = React.useState(true);
  const [heroVisible, setHeroVisible] = React.useState(true);
  const d = q.data;
  const due = d?.nextDue ? (d.nextDue.total_amount ?? 0) - (d.nextDue.amount_paid ?? 0) : 0;

  return (
    <ScrollView
      contentContainerStyle={winter ? {paddingHorizontal:14,paddingBottom:24,gap:12} : screen.pad}
      scrollEventThrottle={120}
      onScroll={({nativeEvent}) => { setGreetingVisible(nativeEvent.contentOffset.y < 50); setHeroVisible(nativeEvent.contentOffset.y < 260); }}
      refreshControl={
        <RefreshControl
          refreshing={q.isRefetching}
          onRefresh={() => q.refetch()}
          tintColor={c.primary}
        />
      }
    >

      <WinterGreeting visible={greetingVisible}>{winter ? (
        <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:3,marginBottom:3}}>
          <Text style={{fontSize:13,fontWeight:"700",color:c.text}}>Namaste,</Text>
          <Text verbatim style={{fontSize:13,fontWeight:"700",color:c.text,flexShrink:1}}>{d?.name?.trim() || "Welcome"}</Text>
          {d?.verified && <Ionicons name="checkmark-circle" size={15} color={winter.night?"#ffdc91":c.primary} accessibilityLabel="Verified"/>}
        </View>
      ) : <>
        <Text style={{ color: c.muted, fontSize: 14 }}>Namaste</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text editorial style={{ color: c.text, fontSize: 30, letterSpacing: -0.8, fontWeight: "800" }}>
            {d?.name ? d.name.trim() : "Welcome"}
          </Text>
          {d?.verified && (
            <Text
              style={{
                color: c.onPrimary,
                backgroundColor: c.primary,
                paddingHorizontal: 9,
                paddingVertical: 3,
                borderRadius: 99,
                fontSize: 11,
                fontWeight: "800",
                overflow: "hidden",
              }}
            >
              ✔ Verified
            </Text>
          )}
        </View>
</>}
      </WinterGreeting>
      {d && d.tenancies.length === 0 && d.pendingBookings.length === 0 && (
        <View style={{ borderRadius: 18, overflow: "hidden", backgroundColor: c.hero }}>
          <FeaturedRoom visible={heroVisible} />

          <View style={{ padding: 18, gap: 8 }}>
            <Text style={{ color: c.heroText, fontSize: 23, fontWeight: "800", letterSpacing: -0.5 }}>
              Apna room dhoondhein
            </Text>
            <Text style={{ color: c.heroMuted, lineHeight: 20 }}>
              Search by city or locality
            </Text>
            <Button kind="ghost" title="Explore rooms" style={{ alignSelf: "flex-start", marginTop: 4 }}
              onPress={() => router.push("/(tabs)/explore")} />
          </View>
        </View>
      )}
      {d && !d.tenancies.length && !d.pendingBookings.length && d.verified === false && (
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: "700" }}>Verified tenant banein</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>
              ID upload karein — owners ka bharosa badhta hai.
            </Text>
          </View>
          <Button title="Verify" onPress={() => router.push("/(tabs)/verify")} />
        </Card>
      )}
      <ErrorText error={q.error} />
      {d && d.tenancies.length > 0 && (
        <Card style={{ backgroundColor: c.hero, borderColor: winter ? "#f2ca8280":c.hero, padding: winter?15:22 }}>
            <RentTrim />
          <Text style={{ color: winter?"#ffe29a":c.goldLight, fontSize: 12, fontWeight: "700" }}>
            {due > 0 ? "Next bill" : "ALL CLEAR"}
          </Text>
          <Text style={{ color: c.heroText, fontSize: winter?31:34, fontWeight: "800", marginTop: 4, ...(winter ? {paddingRight:80,letterSpacing:-1}: {}) }}>
            {due > 0 ? inr(due) : "No dues"}
          </Text>
          {d.nextDue && due > 0 && (
            <Text style={{ color: c.heroMuted, marginTop: 2 }}>
              Due{" "}
              {new Date(d.nextDue.due_date).toLocaleDateString(activeLocale(), {
                day: "numeric",
                month: "short",
              })}
            </Text>
          )}
          {due > 0 && (
            <Button
              title="Pay rent"
              kind="ghost"
              style={{ marginTop: winter?10:18 }}
              onPress={() => router.push("/bills")}
            />
          )}
        </Card>
      )}
      {process.env.EXPO_PUBLIC_PG_INVITES==="true"&&<Button kind={invites.data?.invites.length?"primary":"ghost"} title={invites.data?.invites.length?"Review PG invitations":"Join your PG"} onPress={()=>router.push("/join" as never)}/>}
      {d?.tenancies.map((t) => (
        <Card key={t.id} style={winter?{padding:13}:undefined}>
          {winter && <View pointerEvents="none" style={{position:"absolute",top:0,left:6,width:68}}><Frost phase={2}/></View>}
          <Text style={{ color: c.text, fontWeight: "700", fontSize: 16 }}>
            {t.rooms?.properties?.name ?? "Your room"}
          </Text>
          <Text style={{ color: c.muted, marginTop: 2 }}>
            Room {t.rooms?.room_number} · {inr(t.rent_share ?? t.rooms?.rent_amount)}/mo ·{" "}
            {t.rooms?.properties?.myr_city || t.rooms?.properties?.city}
          </Text>
          <Button
            kind="ghost"
            title="My stay · owner · deposit"
            style={{ marginTop: 12 }}
            onPress={() => router.push("/stay")}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            <Button
              kind="ghost"
              title="Bills"
              style={{ flexGrow: 1 }}
              onPress={() => router.push("/bills")}
            />
            <Button
              kind="ghost"
              title="Meter"
              style={{ flexGrow: 1 }}
              onPress={() => router.push("/meter")}
            />
            <Button
              kind="ghost"
              title="Complaint"
              style={{ flexGrow: 1 }}
              onPress={() => router.push("/maintenance")}
            />
          </View>
        </Card>
      ))}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button
          kind="ghost"
          title="❤ Saved"
          style={{ flexGrow: 1 }}
          onPress={() => router.push("/saved")}
        />
        <Button
          kind="ghost"
          title="My requests"
          style={{ flexGrow: 1 }}
          onPress={() => router.push("/bookings")}
        />
        <Button
          kind="ghost"
          title="Documents"
          style={{ flexGrow: 1 }}
          onPress={() => router.push("/documents")}
        />
      </View>
      {d && d.pendingBookings.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={{ color: c.muted, fontWeight: "700", fontSize: 12 }}>BOOKING REQUESTS</Text>
          {d.pendingBookings.map((b) => (
            <Card key={b.id}>
              <Text style={{ color: c.text, fontWeight: "600" }}>
                {b.rooms?.properties?.name} · Room {b.rooms?.room_number}
              </Text>
              <Text
                style={{
                  color: b.status === "rejected" ? c.danger : c.warn,
                  marginTop: 2,
                  textTransform: "capitalize",
                }}
              >
                {b.status}
              </Text>
            </Card>
          ))}
        </View>
      )}
      <Card>
        <Text style={{ color: c.text, fontWeight: "700", fontSize: 16 }}>Roommate chahiye?</Text>
        <Text style={{ color: c.muted, marginTop: 4 }}>
          Apni aadaton se match karein. Chat aur video call app ke andar — number share nahi hota.
        </Text>
        <Button
          kind={winter?"primary":"ghost"}
          title="Find a roommate"
          style={{ marginTop: 12 }}
          onPress={() => router.push("/(tabs)/roommates")}
        />
      </Card>
    </ScrollView>
  );
}

// Show at most one muted preview to new tenants. The local hero is always available
// while online assets load, and is never presented as a picture of a specific room.
function FeaturedRoom({visible}: {visible:boolean}) {
  const router = useRouter();
  const focused = useIsFocused();
  const [active, setActive] = React.useState(AppState.currentState === "active");
  React.useEffect(() => {
    const sub = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  const ready = visible && focused && active;
  const list = useInfiniteQuery({...publicRooms(), enabled:ready, retry:false});
  const rooms = list.data?.pages[0]?.slice(0, 2) ?? [];
  const media = useQueries({ queries: rooms.map(r => ({...roomVideoQuery(r.id), enabled: ready, retry:false})) });
  const room = rooms.find((_,i) => media[i]?.data?.previewUrl && media[i]?.data?.posterUrl);
  if (!ready || !room) {
    return <Image source={require("../../assets/editorial/home.webp")} accessible={false}
      style={{width:"100%",height:170}} />;
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={room.properties?.name || String(room.room_number)}
      onPress={() => router.push({pathname:"/room/[id]",params:{id:room.id}})}>
      <RoomVideoCover key={room.id} roomId={room.id} active fallback={cover(room)}/>
      <View pointerEvents="none" style={{position:"absolute", left:10, right:10, bottom:9,alignItems:"flex-start"}}>
        <Text numberOfLines={1} style={{color:"white", backgroundColor:"#241510db",borderRadius:8,paddingVertical:6,paddingHorizontal:10}}>
          {room.properties?.name} · {inr(room.rent_amount)}  →
        </Text>
      </View>
    </Pressable>
  );
}
