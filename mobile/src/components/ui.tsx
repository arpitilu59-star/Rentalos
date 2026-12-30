import {Ionicons} from "@expo/vector-icons";
import { Frost, GoldSweep, PressSpark, useWinter } from "@/components/winter2027";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "@/components/Text";
import { useColors, R } from "@/theme";

export function Button({
  title,
  onPress,
  busy,
  kind = "primary",
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  kind?: "primary" | "ghost" | "danger";
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const lock = React.useRef({running:false,until:0});
  const invoke = () => {
    if(busy||disabled||lock.current.running||Date.now()<lock.current.until)return;
    lock.current.until=Date.now()+600;
    lock.current.running=true;
    try{
      const result:unknown=onPress();
      if(result&&typeof (result as Promise<unknown>).then==="function"){
        void Promise.resolve(result).finally(()=>{lock.current.running=false});
      }else lock.current.running=false;
    }catch(error){lock.current.running=false;throw error}
  };
  const c = useColors();
  const winter = useWinter();
  const rent = winter && title === "Pay rent";
  const icons:Record<string,keyof typeof Ionicons.glyphMap> = {"Bills":"receipt-outline","Meter":"speedometer-outline","Complaint":"build-outline","❤ Saved":"heart-outline","My requests":"paper-plane-outline","Documents":"documents-outline","My stay · owner · deposit":"home-outline"}
  const symbol=winter && kind==="ghost" ? icons[title]:undefined;
  const quick=!!symbol;
  const action=rent||title==="Find a roommate"&&winter;
  const bg = quick?c.soft:rent ? "#ffda8a" : kind === "primary" ? c.primary : kind === "danger" ? c.danger : c.card;
  const fg = quick?c.primary:rent ? "#461631" : kind === "primary" ? c.onPrimary : kind === "danger" ? c.onDanger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      onPress={invoke}
      disabled={disabled || busy}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: 12,
          minHeight: quick?44:46,
          paddingVertical: quick?7:12,
          paddingHorizontal: quick?5:18,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: kind === "ghost" ? 1 : 0,
          borderColor: c.border,
          opacity: disabled || busy ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {({ pressed }) => <>
      {rent && <GoldSweep />}
      {winter && kind !== "danger" && !busy && <Frost phase={title.length} side="left" capSize={rent||title==="Documents"||title==="My stay · owner · deposit" ? 17 : 0} />}
      <PressSpark pressed={pressed} />
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={{flexDirection:"row",alignItems:"center",gap:quick?4:10,maxWidth:"100%"}}>
          {symbol&&<Ionicons name={symbol} size={14} color={fg}/>}
          <Text style={{color:fg,fontWeight:"700",fontSize:quick?12:15,flexShrink:1,textAlign:"center"}}>
            {quick&&title==="❤ Saved"?"Saved":title}
          </Text>
          {action&&<Ionicons name="arrow-forward" size={16} color={fg}/>}
        </View>
      )}
      </>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const c = useColors();
  const phase = React.useId().split("").reduce((value, ch) => value + ch.charCodeAt(0), 0);
  return (
    <View
      style={[
        {
          backgroundColor: c.card,
          borderRadius: R.l,
          borderWidth: 1,
          borderColor: c.border,
          padding: 16,
        },
        style,
      ]}
    >
      {style?.backgroundColor !== c.hero && <Frost phase={phase} />}
      {children}
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: 40, justifyContent: "center", paddingVertical: 8,
        paddingHorizontal: 13,
        borderRadius: 99,
        marginRight: 8,
        backgroundColor: active ? c.primary : c.card,
        borderWidth: 1,
        borderColor: active ? c.primary : c.border,
      }}
    >
      {active && <Frost phase={label.length} />}
      <Text style={{ color: active ? c.onPrimary : c.text, fontSize: 13, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  const c = useColors();
  return (
    <Text style={{ color: c.muted, textAlign: "center", padding: 28, fontSize: 14 }}>{text}</Text>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  const c = useColors();
  if (!error) return null;
  return (
    <Text style={{ color: c.danger, fontSize: 13, marginVertical: 6 }}>
      {error instanceof Error ? error.message : String(error)}
    </Text>
  );
}

export const screen = StyleSheet.create({
  pad: {
    padding: 18,
    gap: 12,
  },
});
