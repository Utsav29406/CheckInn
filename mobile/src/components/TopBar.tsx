import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type HostInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, G, Mask, Path, Rect } from "react-native-svg";
import { brand, fonts, useTheme } from "../lib/theme";
import { useSession, nonVegOnScreen } from "../lib/session";
import { openWeb } from "../lib/web";
import { useFx } from "./Fx";
import { Icon } from "./Icon";

/** Height of the top bar under the clock: the page starts below it and scrolls up behind its glass. */
export function useTopBarHeight() {
  return useSafeAreaInsets().top + 64;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/* ---------- Animated cloche mark: the lid lifts, steam rises and a check mark is drawn (first ~10 seconds) ---------- */
export function LogoMark({ size = 40 }: { size?: number }) {
  const t = useTheme();
  const k = size / 48;
  const lid = useSharedValue(0);
  const dash = useSharedValue(24);

  useEffect(() => {
    const io = Easing.inOut(Easing.ease);
    // logo-lid 5s ease-in-out ×2: rests until 55%, lifts by 65%, holds to 85%, settles at 100%.
    lid.set(withRepeat(
      withSequence(withDelay(2750, withTiming(1, { duration: 500, easing: io })), withDelay(1000, withTiming(0, { duration: 750, easing: io }))),
      2,
    ));
    // logo-check 5s ×2: drawn between 60% and 72%, held to 92%, then undrawn.
    dash.set(withRepeat(
      withSequence(withDelay(3000, withTiming(0, { duration: 600, easing: io })), withDelay(1000, withTiming(24, { duration: 400, easing: io }))),
      2,
    ));
  }, [lid, dash]);

  const lidStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -1 * k * lid.value }, { translateY: -8 * k * lid.value }, { rotate: `${-18 * lid.value}deg` }],
  }));
  const check = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        <Circle cx={24} cy={24} r={23} fill={t.dark ? "#2f8a6c" : brand[600]} />
      </Svg>
      {[0, 500, 1000].map((delay, i) => (
        <Steam key={i} size={size} delay={delay} x={18 + i * 6} y={i === 1 ? 12 : 13} />
      ))}
      <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        <AnimatedPath d="M18 27.5l4 4 8-8.5" fill="none" stroke="#e9dcb8" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={24} animatedProps={check} />
      </Svg>
      {/* transform-origin: the lid's bottom-left corner (11, 33). */}
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `${(11 / 48) * 100}% ${(33 / 48) * 100}%` }, lidStyle]}>
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <G>
            <Path d="M11 33a13 13 0 0 1 26 0z" fill="#d6bf8a" />
            <Path d="M14.5 30a9.5 9.5 0 0 1 6-7" fill="none" stroke="#fbf6e9" strokeWidth={1.4} strokeLinecap="round" opacity={0.7} />
            <Circle cx={24} cy={18.5} r={2} fill="#d6bf8a" />
          </G>
        </Svg>
      </Animated.View>
      <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        <Rect x={8} y={33} width={32} height={3} rx={1.5} fill="#e9dcb8" />
      </Svg>
    </View>
  );
}

/** One wisp of steam: rises and fades, 2.6s, four times. */
function Steam({ size, delay, x, y }: { size: number; delay: number; x: number; y: number }) {
  const k = size / 48;
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), 4, false)));
  }, [p, delay]);
  const style = useAnimatedStyle(() => {
    const out = (v: number) => 1 - (1 - v) * (1 - v);
    const v = p.value;
    const o = v <= 0 || v >= 1 ? 0 : v < 0.35 ? 0.9 * out(v / 0.35) : 0.9 * (1 - out((v - 0.35) / 0.65));
    return { opacity: o, transform: [{ translateY: (3 - 10 * out(v)) * k }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Path d={`M${x} ${y}c-1.5-1.5 1.5-3 0-4.5`} fill="none" stroke="#e9dcb8" strokeWidth={1.6} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

export function Logo() {
  const t = useTheme();
  return (
    <Pressable onPress={() => router.navigate("/")} accessibilityLabel="CheckInn home" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <LogoMark />
      <Text style={{ fontFamily: fonts.display, fontSize: 24, color: t.text, letterSpacing: -0.4 }}>
        Check<Text style={{ fontFamily: fonts.displayItalic, color: t.gold }}>Inn</Text>
      </Text>
    </Pressable>
  );
}

/* ---------- Veg mode switch: the knob springs across, leaves burst out and a green wash spreads ---------- */
const LEAF_COLOURS = ["#22a052", "#15803d", "#4ade80"];

export function VegSwitch() {
  const t = useTheme();
  const fx = useFx();
  const { veg, setVeg } = useSession();
  const ref = useRef<HostInstance>(null);
  const on = useSharedValue(veg ? 1 : 0);
  const press = useSharedValue(0);
  const [bursts, setBursts] = useState<number[]>([]);

  useEffect(() => {
    // transform 0.45s cubic-bezier(0.3, 1.5, 0.5, 1): a little overshoot.
    on.set(withTiming(veg ? 1 : 0, { duration: 450, easing: Easing.bezier(0.3, 1.5, 0.5, 1) }));
  }, [veg, on]);

  const toggle = () => {
    const next = !veg;
    Haptics.selectionAsync().catch(() => {});
    if (next) {
      ref.current?.measureInWindow((x, y, w, h) => fx.wash(x + w / 2, y + h / 2));
      setBursts((b) => [...b, Date.now()]);
      const n = nonVegOnScreen.count;
      fx.toast(n ? `Veg mode on · ${n} non-veg ${n === 1 ? "place" : "places"} hidden` : "Veg mode on · pure veg places only");
    } else fx.toast("Veg mode off · showing all places");
    setVeg(next);
  };

  const track = useAnimatedStyle(() => ({ backgroundColor: on.value > 0.5 ? "#15803d" : t.dark ? "#33403b" : "#d5d9d6" }));
  const knob = useAnimatedStyle(() => ({
    width: 20 + 4 * press.value,
    transform: [{ translateX: 22 * on.value - 4 * press.value * on.value }],
  }));
  const nonMark = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, on.value), transform: [{ scale: 1 - on.value }, { rotate: `${90 * on.value}deg` }] }));
  const vegMark = useAnimatedStyle(() => ({ opacity: Math.min(1, on.value), transform: [{ scale: on.value }, { rotate: `${-90 + 90 * on.value}deg` }] }));

  return (
    <Pressable
      ref={ref}
      onPress={toggle}
      onPressIn={() => (press.set(withTiming(1, { duration: 200 })))}
      onPressOut={() => (press.set(withTiming(0, { duration: 200 })))}
      accessibilityRole="switch"
      accessibilityState={{ checked: veg }}
      accessibilityLabel="Veg mode: pure veg restaurants only"
      hitSlop={6}
      style={{ alignItems: "center", gap: 2 }}
    >
      <Text style={{ fontSize: 8.5, fontWeight: "800", letterSpacing: 0.7, color: veg ? t.vegText : t.muted }}>VEG</Text>
      <Animated.View style={[{ width: 46, height: 24, borderRadius: 999 }, track]}>
        <Animated.View
          style={[
            { position: "absolute", top: 2, left: 2, height: 20, borderRadius: 10, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
            { shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
            knob,
          ]}
        >
          <Animated.View style={[{ position: "absolute" }, nonMark]}>
            <Mark color="#9aa19d" />
          </Animated.View>
          <Animated.View style={[{ position: "absolute" }, vegMark]}>
            <Mark color="#15803d" />
          </Animated.View>
        </Animated.View>
      </Animated.View>
      {bursts.map((id) => (
        <Leaves key={id} onEnd={() => setBursts((b) => b.filter((x) => x !== id))} />
      ))}
    </Pressable>
  );
}

function Mark({ color }: { color: string }) {
  return (
    <Svg width={12} height={12} viewBox="0 0 16 16">
      <Rect x={1} y={1} width={14} height={14} rx={2} fill="#fff" stroke={color} strokeWidth={1.6} />
      <Circle cx={8} cy={8} r={3.6} fill={color} />
    </Svg>
  );
}

function Leaves({ onEnd }: { onEnd: () => void }) {
  const [leaves] = useState(() =>
    Array.from({ length: 9 }, (_, i) => {
      const a = Math.PI * (0.15 + 0.7 * Math.random());
      const d = 26 + Math.random() * 30;
      return {
        i,
        x: Math.cos(a + Math.PI) * d * (Math.random() < 0.5 ? -1 : 1),
        y: Math.sin(a) * d * 0.9 + 8,
        r: Math.random() * 360 - 180,
        color: LEAF_COLOURS[i % 3],
      };
    }),
  );
  useEffect(() => {
    const id = setTimeout(onEnd, 850);
    return () => clearTimeout(id);
  }, [onEnd]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: "50%", top: "60%" }}>
      {leaves.map((l) => (
        <Leaf key={l.i} {...l} />
      ))}
    </View>
  );
}

function Leaf({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: 800, easing: Easing.bezier(0.2, 0.7, 0.3, 1) }));
  }, [p]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    transform: [{ translateX: x * p.value }, { translateY: y * p.value }, { rotate: `${r * p.value}deg` }, { scale: 0.4 + 0.6 * p.value }],
  }));
  return (
    <Animated.View
      style={[
        { position: "absolute", left: -4.5, top: -4.5, width: 9, height: 9, backgroundColor: color, borderTopRightRadius: 7.2, borderBottomLeftRadius: 7.2 },
        style,
      ]}
    />
  );
}

/* ---------- Light / dark: the sun turns into a moon ---------- */
export function ThemeButton() {
  const t = useTheme();
  const fx = useFx();
  const ref = useRef<HostInstance>(null);
  const d = useSharedValue(t.dark ? 1 : 0);
  const spin = useSharedValue(t.dark ? 1 : 0);

  useEffect(() => {
    const e = Easing.bezier(0.3, 1.3, 0.5, 1);
    d.set(withTiming(t.dark ? 1 : 0, { duration: 500, easing: Easing.bezier(0.3, 1.4, 0.5, 1) }));
    spin.set(withTiming(t.dark ? 1 : 0, { duration: 600, easing: e }));
  }, [t.dark, d, spin]);

  const core = useAnimatedProps(() => ({ r: 5 + 3.5 * d.value }));
  const bite = useAnimatedProps(() => ({ cx: 24 - 8.5 * d.value, cy: 7.5 * d.value }));
  const rays = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, d.value), transform: [{ rotate: `${90 * d.value}deg` }, { scale: 1 - 0.6 * d.value }] }));
  const wrap = useAnimatedStyle(() => ({ transform: [{ rotate: `${360 * spin.value}deg` }] }));
  const color = t.dark ? brand.gold300 : brand[600];

  return (
    <RoundButton
      innerRef={ref}
      label={t.dark ? "Switch to light mode" : "Switch to dark mode"}
      onPress={() => ref.current?.measureInWindow((x, y, w, h) => fx.themeWipe(x + w / 2, y + h / 2))}
    >
      <Animated.View style={[{ width: 20, height: 20 }, wrap]}>
        <Svg width={20} height={20} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
          <Mask id="bite">
            <Rect width={24} height={24} fill="#fff" />
            <AnimatedCircle cx={24} cy={0} r={7} fill="#000" animatedProps={bite} />
          </Mask>
          <AnimatedCircle cx={12} cy={12} r={5} fill={color} mask="url(#bite)" animatedProps={core} />
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, rays]}>
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M4.6 19.4L6 18M18 6l1.4-1.4" stroke={color} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </RoundButton>
  );
}

/** The round 38px buttons in the top bar (.theme-btn): they dip when pressed. */
export function RoundButton({ children, onPress, label, innerRef }: { children: React.ReactNode; onPress: () => void; label: string; innerRef?: React.Ref<HostInstance> }) {
  const t = useTheme();
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      ref={innerRef}
      onPress={onPress}
      onPressIn={() => (s.set(withTiming(0.92, { duration: 200 })))}
      onPressOut={() => (s.set(withSpring(1)))}
      accessibilityLabel={label}
      hitSlop={4}
    >
      <Animated.View
        style={[
          { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: t.dark ? "rgba(255,255,255,0.07)" : "rgba(18,73,59,0.07)" },
          style,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** The top bar: logo, Veg mode, light/dark and the Club crown, over clear glass the page scrolls behind. */
export function TopBar() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 50, paddingTop: insets.top }}>
      <BlurView
        intensity={Platform.OS === "ios" ? 40 : 0}
        tint={t.dark ? "dark" : "light"}
        style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "ios" ? t.bar : t.bg }]}
      />
      <View style={[StyleSheet.absoluteFill, { top: undefined, height: StyleSheet.hairlineWidth, backgroundColor: t.dark ? "rgba(255,255,255,0.06)" : "rgba(6,31,25,0.06)" }]} />
      <View style={{ height: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 }}>
        <Logo />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <VegSwitch />
          <ThemeButton />
          <RoundButton label="CheckInn Club" onPress={() => openWeb("/membership")}>
            <Icon name="crown" size={20} color={t.dark ? brand.gold300 : brand[600]} />
          </RoundButton>
        </View>
      </View>
    </View>
  );
}
