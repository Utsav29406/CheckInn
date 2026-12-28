import { useEffect, useState } from "react";
import { Dimensions, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, Path, RadialGradient, Rect, Stop, Circle } from "react-native-svg";
import { brand, fonts } from "../lib/theme";

/*
 * The opening animation, once each time the app opens ("the table is set"), as on the website: a plate on the dark
 * table lifts slightly as if presented, the fork and knife slide in either side and a green tick appears on the plate,
 * the name rises letter by letter, then the plate floods out to fill the screen in cream and the cover fades onto the
 * app. A tap skips it.
 * Timeline: plate 0.1s · cutlery 0.45s · tick 0.75s · name 1.0s · tag 1.45s · flood 1.85s · cover fades 2.35s.
 */

const { width: W, height: H } = Dimensions.get("window");
const CREAM = "#faf8f3";
const out = Easing.bezier(0.2, 0.8, 0.2, 1);
const LETTERS = [..."Check"].map((c) => ({ c, inn: false })).concat([..."Inn"].map((c) => ({ c, inn: true })));

export function Opening() {
  const [done, setDone] = useState(false);
  const cover = useSharedValue(1);
  const glow = useSharedValue(0);
  const plate = useSharedValue(1);
  const plateOp = useSharedValue(1);
  const cut = useSharedValue(0);
  const cutOp = useSharedValue(1);
  const wipe = useSharedValue(1);
  const tag = useSharedValue(0);
  const textOp = useSharedValue(1);
  const flood = useSharedValue(0);

  useEffect(() => {
    glow.set(withDelay(400, withTiming(1, { duration: 800 })));
    // opening-present (scale 1.08 at 45%), then the swell to 1.4 as the flood starts, then fades into it.
    plate.set(withSequence(
      withDelay(100, withTiming(1.08, { duration: 270, easing: Easing.bezier(0.3, 0.7, 0.3, 1) })),
      withTiming(1, { duration: 330, easing: Easing.bezier(0.3, 0.7, 0.3, 1) }),
      withDelay(1150, withTiming(1.4, { duration: 500, easing: Easing.bezier(0.7, 0, 0.3, 1) })),
    ));
    plateOp.set(withDelay(2150, withTiming(0, { duration: 200 })));
    cut.set(withDelay(450, withTiming(1, { duration: 500, easing: out })));
    cutOp.set(withDelay(1750, withTiming(0, { duration: 250 })));
    wipe.set(withDelay(750, withTiming(0, { duration: 400, easing: Easing.bezier(0.3, 0.7, 0.2, 1) })));
    tag.set(withDelay(1450, withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) })));
    textOp.set(withDelay(1750, withTiming(0, { duration: 250 })));
    flood.set(withDelay(1850, withTiming(1, { duration: 600, easing: Easing.bezier(0.7, 0, 0.3, 1) })));
    cover.set(withDelay(2350, withTiming(0, { duration: 250 }, (d) => d && runOnJS(setDone)(true))));
  }, [cover, glow, plate, plateOp, cut, cutOp, wipe, tag, textOp, flood]);

  const skip = () => {
    cover.set(withTiming(0, { duration: 250, easing: Easing.out(Easing.quad) }, (d) => d && runOnJS(setDone)(true)));
  };

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.value }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  const plateStyle = useAnimatedStyle(() => ({ opacity: plateOp.value, transform: [{ scale: plate.value }] }));
  const fork = useAnimatedStyle(() => ({ opacity: cut.value * cutOp.value, transform: [{ translateX: -40 * (1 - cut.value) }] }));
  const knife = useAnimatedStyle(() => ({ opacity: cut.value * cutOp.value, transform: [{ translateX: 40 * (1 - cut.value) }] }));
  const wipeStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: wipe.value }] }));
  const tagStyle = useAnimatedStyle(() => ({ opacity: tag.value }));
  const textStyle = useAnimatedStyle(() => ({ opacity: textOp.value }));
  const big = Math.max(W, H) * 2.2;
  const floodStyle = useAnimatedStyle(() => ({ opacity: flood.value > 0.01 ? 1 : 0, transform: [{ scale: 0.02 + 0.98 * flood.value }] }));

  if (done) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 100 }, coverStyle]}>
      <Pressable onPress={skip} style={StyleSheet.absoluteFill} accessibilityLabel="Skip">
        {/* radial-gradient(120% 80% at 50% 42%, #0d4536 0%, brand-900 68%) */}
        <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="bg" cx="50%" cy="42%" rx="120%" ry="80%">
              <Stop offset="0" stopColor="#0d4536" />
              <Stop offset="0.68" stopColor={brand[900]} />
            </RadialGradient>
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="rgb(214,191,138)" stopOpacity={0.26} />
              <Stop offset="0.65" stopColor="rgb(214,191,138)" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={W} height={H} fill="url(#bg)" />
        </Svg>
        <Animated.View style={[{ position: "absolute", left: W / 2 - 160, top: H / 2 - 210, width: 320, height: 320 }, glowStyle]}>
          <Svg width={320} height={320}>
            <Circle cx={160} cy={160} r={160} fill="url(#glow)" />
          </Svg>
        </Animated.View>
        {/* The plate becomes the page: a cream disc scaled up from behind the plate. */}
        <Animated.View
          style={[{ position: "absolute", left: W / 2 - big / 2, top: H / 2 - 42 - big / 2, width: big, height: big, borderRadius: big / 2, backgroundColor: CREAM }, floodStyle]}
        />
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <View style={{ width: 120, height: 120 }}>
            <Animated.View
              style={[
                {
                  position: "absolute",
                  inset: 0,
                  borderRadius: 60,
                  overflow: "hidden",
                  backgroundColor: CREAM,
                  shadowColor: "#000",
                  shadowOpacity: 0.45,
                  shadowRadius: 15,
                  shadowOffset: { width: 0, height: 10 },
                },
                plateStyle,
              ]}
            >
              {/* The plate's rim: inset 9px #efe8d8 and a gold line at 10.5px. */}
              <View style={{ position: "absolute", inset: 0, borderRadius: 60, borderWidth: 9, borderColor: "#efe8d8" }} />
              <View style={{ position: "absolute", inset: 9, borderRadius: 51, borderWidth: 1.5, borderColor: brand.gold400 }} />
              <Svg width={120} height={120} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
                <Path d="M33 52l11 11 23-25" fill="none" stroke={brand[500]} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
              {/* A plate-coloured strip over the tick shrinks away to the right, so the tick appears as if drawn. */}
              <Animated.View style={[{ position: "absolute", top: "25%", bottom: "25%", left: "28%", width: "46%", backgroundColor: CREAM, transformOrigin: "right" }, wipeStyle]} />
            </Animated.View>
            <Animated.View style={[{ position: "absolute", top: 5, left: -36, width: 22, height: 110 }, fork]}>
              <Svg width={22} height={110} viewBox="0 0 22 110">
                <Path d="M5 4v30M11 4v30M17 4v30M5 34q6 10 12 0M11 40v66" fill="none" stroke={brand.gold300} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </Animated.View>
            <Animated.View style={[{ position: "absolute", top: 5, right: -36, width: 22, height: 110 }, knife]}>
              <Svg width={22} height={110} viewBox="0 0 22 110">
                <Path d="M11 106V50" fill="none" stroke={brand.gold300} strokeWidth={3.2} strokeLinecap="round" />
                <Path d="M11 50C4 40 5 14 15 4v46z" fill={brand.gold300} stroke={brand.gold300} strokeWidth={3.2} strokeLinejoin="round" />
              </Svg>
            </Animated.View>
          </View>
          <Animated.View style={[{ marginTop: 22, alignItems: "center" }, textStyle]}>
            <View style={{ flexDirection: "row" }}>
              {LETTERS.map((l, i) => (
                <Letter key={i} i={i} c={l.c} inn={l.inn} />
              ))}
            </View>
            <Animated.Text style={[{ marginTop: 12, fontSize: 11.2, fontWeight: "600", letterSpacing: 2.9, color: brand.gold300 }, tagStyle]}>
              BOOK THE FINEST TABLES
            </Animated.Text>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Letter({ i, c, inn }: { i: number; c: string; inn: boolean }) {
  const p: SharedValue<number> = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(1000 + i * 45, withTiming(1, { duration: 500, easing: out })));
  }, [p, i]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: 16 * (1 - p.value) }] }));
  return (
    <Animated.View style={style}>
      <Text style={{ fontFamily: inn ? fonts.displayItalic : fonts.display, fontSize: 38.4, lineHeight: 44, color: inn ? brand.gold400 : "#fff" }}>{c}</Text>
    </Animated.View>
  );
}
