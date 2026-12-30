import { WinterTab, WinterHeader, useWinter } from "@/components/winter2027";
import { Brand } from "@/components/Brand";
import React from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/theme";
import { useT } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

const icon =
  (name: React.ComponentProps<typeof Ionicons>["name"]) =>
  ({ color, size, focused }: { focused: boolean; color: import("react-native").ColorValue; size: number }) => (
    <WinterTab focused={focused}><Ionicons name={name} size={size} color={color} /></WinterTab>
  );

export default function TabsLayout() {
  const c = useColors();
  const winter=useWinter();
  const t = useT();
  const unread = useQuery({
    queryKey: ["unread-count"],
    refetchInterval: 30000,
    queryFn: async () => {
      const { count } = await supabase
        .from("myr_notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      return count ?? 0;
    },
  });
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarActiveBackgroundColor: c.soft,
        tabBarItemStyle: { borderRadius: 12, marginHorizontal: 3, marginVertical: 4 },
        tabBarStyle: {
          backgroundColor: c.card,
          borderTopColor: c.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11 },
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ ...(winter ? {headerBackground: ()=><WinterHeader/>, headerTitleAlign:"left" as const}:{}), headerTitle: () => <Brand compact />, title: t("Home"), tabBarIcon: icon("home") }} />
      <Tabs.Screen name="explore" options={{ headerTitle: () => <Brand compact />, title: t("Explore"), tabBarIcon: icon("search") }} />
      <Tabs.Screen
        name="verify"
        options={{ href: null, title: t("Document verification") }}
      />
      <Tabs.Screen
        name="roommates"
        options={{ title: t("Roommates"), tabBarLabel: t("Match"), tabBarAccessibilityLabel: t("Find a roommate"), tabBarIcon: icon("people") }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: t("Inbox"),
          tabBarIcon: icon("chatbubbles"),
          tabBarBadge: unread.data ? unread.data : undefined,
        }}
      />
      <Tabs.Screen name="profile" options={{ title: t("Profile"), tabBarIcon: icon("person") }} />
    </Tabs>
  );
}
