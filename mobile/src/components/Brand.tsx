import { useWinter } from "@/components/winter2027";
import { clock, period } from "@/components/winter2027/clock";
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Image, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/theme";

const mark = require("../../assets/editorial/r.webp");
const seasonal = require("../../assets/seasonal/winter-2027/icon.png");
const partner = false;

export function Brand({ compact = false }: { compact?: boolean }) {
  const c = useColors();
  const winter=useWinter();
  return (
    <View accessible accessibilityLabel={partner ? "RentalOS Partner" : "RentalOS"} style={styles.row}>
      {winter && compact && winter.stage!=="winter" && <Image source={require("./winter2027/cap.png")} resizeMode="contain" style={{position:"absolute",left:-6,top:-9,width:22,height:22,zIndex:2,transform:[{rotate:"-22deg"}]}}/>}
      <Image source={compact && winter ? require("./winter2027/roof.webp") : period(clock.now()).winter ? seasonal : mark} resizeMethod="resize"
        style={[styles.mark, compact && {width: 29, height: 29},compact && winter && {width:26,height:26,tintColor:winter.night?"#fffbec":"#792042"}]} resizeMode="contain" />
      <Text allowFontScaling={false} style={[styles.suffix, {color:c.primary}, compact && {top: 3,fontSize:22,letterSpacing:-1.05},compact && winter && {fontSize:21,top:2,color:winter.night?"#fff":"#782035"}]}>entalos</Text>
      {partner && <Text style={[styles.tag, compact && {fontSize:11,marginLeft:6}, { color: "#362409", backgroundColor: c.goldLight }]}>Partner</Text>}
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
  const festive = period(clock.now()).winter;
  const slide = (values: number[]) => progress.interpolate({
    inputRange: [80, 320, 610, 830], outputRange: values, extrapolate: "clamp",
  });
  const opacity = progress.interpolate({ inputRange: [940, 1060], outputRange: [1, 0], extrapolate: "clamp" });
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.row, { opacity, backgroundColor: c.bg, zIndex: 1000 }]}>
      <Animated.View style={{ width: 46, height: 46, transform: [{ translateX: slide([0, -52, -52, 0]) }] }}>
        <View style={styles.clip}>
          <Animated.Text allowFontScaling={false} style={[styles.suffix, { color: c.primary,
            opacity: slide([0, 1, 1, 0]), transform: [{ translateX: slide([-8, 0, 0, -8]) }] }]}>entalos</Animated.Text>
        </View>
        <Image source={festive ? seasonal : mark} resizeMethod="resize" style={styles.mark} resizeMode="contain" />
        {festive && (
          <Animated.View pointerEvents="none" accessible={false}
            style={{ position:"absolute", left:partner ? 16 : 18.5, top:22, opacity:slide([0, 0.95, 0.55, 0]) }}>
            {partner ? (
              <Animated.View style={{width:2, height:6, borderRadius:1, backgroundColor:"#fff4ad",
                transform:[{translateX:slide([0, 4, 11, 12])},{rotate:"20deg"}]}} />
            ) : (
              [0, 1, 2, 3].map(i => <View key={i} style={{position:"absolute",width:1.9,height:1.9,
                backgroundColor:"#fffdde",left:(i%2)*2.5,top:0.8+Math.floor(i/2)*2.5}}/>)
            )}
          </Animated.View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  mark: { height: 46, width: 46, borderRadius: 5 },
  suffix: { top: 6, fontWeight: "800", fontSize: 31, letterSpacing: -1.3 },
  clip: { position: "absolute", left: 46, width: 128, height: 46, overflow: "hidden", justifyContent: "center" },
  tag: { marginLeft: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, fontWeight: "700" },
});
