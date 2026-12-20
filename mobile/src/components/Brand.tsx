import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Image, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/theme";

const mark = require("../../assets/adaptive-icon.png");
const partner = false;

export function Brand() {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={partner ? "RentalOS Partner" : "RentalOS"} style={styles.row}>
      <Image source={mark} style={styles.mark} resizeMode="contain" />
      <Text allowFontScaling={false} style={[styles.suffix, { color: c.primary }]}>entalos</Text>
      {partner && <Text style={[styles.tag, { color: "#362409", backgroundColor: c.goldLight }]}>Partner</Text>}
    </View>
  );
}

export function BrandIntro() {
  const c = useColors();
  const [done, setDone] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let stopped = false;
    const finish = () => { if (!stopped) setDone(true); };
    const animation = Animated.timing(progress, {
      toValue: 1060, duration: 1060, easing: Easing.linear, useNativeDriver: true,
    });
    const timeout = setTimeout(finish, 1250);
    const sub = AppState.addEventListener("change", state => { if (state !== "active") finish(); });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (reduced) finish();
      else if (!stopped) animation.start(finish);
    }, finish);
    return () => { stopped = true; animation.stop(); clearTimeout(timeout); sub.remove(); };
  }, [progress]);
  if (done) return null;
  const slide = (values: number[]) => progress.interpolate({
    inputRange: [80, 320, 610, 830], outputRange: values, extrapolate: "clamp",
  });
  const opacity = progress.interpolate({ inputRange: [940, 1060], outputRange: [1, 0], extrapolate: "clamp" });
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.row, { opacity, backgroundColor: c.bg, zIndex: 1000 }]}>
      <Animated.View style={{ width: 68, height: 68, transform: [{ translateX: slide([0, -52, -52, 0]) }] }}>
        <View style={styles.clip}>
          <Animated.Text allowFontScaling={false} style={[styles.suffix, { color: c.primary,
            opacity: slide([0, 1, 1, 0]), transform: [{ translateX: slide([-8, 0, 0, -8]) }] }]}>entalos</Animated.Text>
        </View>
        <Image source={mark} style={styles.mark} resizeMode="contain" />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  mark: { height: 68, width: 68, borderRadius: 16 },
  suffix: { fontWeight: "800", fontSize: 31, letterSpacing: -1.3 },
  clip: { position: "absolute", left: 68, width: 128, height: 68, overflow: "hidden", justifyContent: "center" },
  tag: { marginLeft: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, fontWeight: "700" },
});
