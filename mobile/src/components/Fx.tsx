import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dimensions, PixelRatio, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { captureScreen, releaseCapture } from "react-native-view-shot";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Image as SvgImage, Mask, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { brand, fonts, useThemeToggle } from "../lib/theme";

/*
 * Effects drawn over the whole app, as on the website: the short message under the top bar (pref-toast), Veg mode's
 * green wash, the paper confetti when an offer is applied (paperBlast), the welcome card after signing in, and the
 * light/dark change spreading out from the button.
 */

interface Fx {
  toast: (text: string) => void;
  wash: (x: number, y: number) => void;
  confetti: (x: number, y: number, width: number) => void;
  welcome: (name: string, line?: string) => void;
  /** Flips light/dark, the new colour spreading in a circle from (x, y). */
  themeWipe: (x: number, y: number) => void;
}

const Ctx = createContext<Fx | null>(null);
export const useFx = () => useContext(Ctx)!;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const { width: W } = Dimensions.get("window");

export function FxProvider({ children }: { children: ReactNode }) {
  const [toastMsg, setToastMsg] = useState<{ id: number; text: string } | null>(null);
  const [washes, setWashes] = useState<{ id: number; x: number; y: number }[]>([]);
  const [blasts, setBlasts] = useState<{ id: number; x: number; y: number; w: number }[]>([]);
  const [hello, setHello] = useState<{ id: number; name: string; line: string } | null>(null);
  const [wipe, setWipe] = useState<{ id: number; x: number; y: number; uri: string } | null>(null);
  const wiping = useRef(false);
  const n = useRef(0);
  const toggle = useThemeToggle();
  const toggleRef = useRef(toggle);
  useEffect(() => {
    toggleRef.current = toggle;
  }, [toggle]);
  const wipeShown = useCallback(() => toggleRef.current(), []);
  const wipeEnd = useCallback(() => {
    setWipe((cur) => {
      if (cur) releaseCapture(cur.uri);
      return null;
    });
    wiping.current = false;
  }, []);

  const value = useMemo<Fx>(
    () => ({
      toast: (text) => setToastMsg({ id: ++n.current, text }),
      wash: (x, y) => setWashes((w) => [...w, { id: ++n.current, x, y }]),
      confetti: (x, y, w) => setBlasts((b) => [...b, { id: ++n.current, x, y, w }]),
      welcome: (name, line = "You're signed in to CheckInn") => setHello({ id: ++n.current, name, line }),
      // As the website's view transition: a picture of the page as it is stays on top while the theme changes
      // underneath, then a circle growing from the button cuts through it to show the page in its new colours.
      themeWipe: (x, y) => {
        if (wiping.current) return;
        wiping.current = true;
        // A 2x picture instead of the full 3x one: about half the pixels, so it is made and drawn noticeably sooner.
        const { width, height } = Dimensions.get("window");
        const scale = Math.min(2, PixelRatio.get());
        captureScreen({ format: "jpg", quality: 0.7, width: Math.round(width * scale), height: Math.round(height * scale) }).then(
          (uri) => setWipe({ id: ++n.current, x, y, uri }),
          () => {
            wiping.current = false;
            toggleRef.current();
          },
        );
      },
    }),
    [],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {washes.map((w) => (
          <Wash key={w.id} x={w.x} y={w.y} onEnd={() => setWashes((all) => all.filter((a) => a.id !== w.id))} />
        ))}
        {blasts.map((b) => (
          <Blast key={b.id} x={b.x} y={b.y} w={b.w} onEnd={() => setBlasts((all) => all.filter((a) => a.id !== b.id))} />
        ))}
        {toastMsg && <Toast key={toastMsg.id} text={toastMsg.text} onEnd={() => setToastMsg(null)} />}
        {hello && <Welcome key={hello.id} name={hello.name} line={hello.line} onEnd={() => setHello(null)} />}
        {wipe && (
          <ThemeWipe
            key={wipe.id}
            x={wipe.x}
            y={wipe.y}
            uri={wipe.uri}
            onShown={wipeShown}
            onEnd={wipeEnd}
          />
        )}
      </View>
    </Ctx.Provider>
  );
}

/* ---------- The short message under the top bar ---------- */
function Toast({ text, onEnd }: { text: string; onEnd: () => void }) {
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  useEffect(() => {
    // translate 0.4s cubic-bezier(0.3,1.4,0.5,1), shown 2s, then away.
    p.set(withSequence(
      withTiming(1, { duration: 400, easing: Easing.bezier(0.3, 1.4, 0.5, 1) }),
      withDelay(2000, withTiming(0, { duration: 350 }, (done) => done && runOnJS(onEnd)())),
    ));
  }, [p, onEnd]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 1.4), transform: [{ translateY: -14 + 14 * p.value }] }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: insets.top + 76, left: 0, right: 0, alignItems: "center" }}>
      <Animated.View
        style={[
          { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 15, borderRadius: 999, backgroundColor: "#0f3d2e" },
          { shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 8 } },
          style,
        ]}
      >
        <Svg width={14} height={14} viewBox="0 0 16 16">
          <Rect x={1} y={1} width={14} height={14} rx={2} fill="#fff" stroke="#22a052" strokeWidth={1.6} />
          <Circle cx={8} cy={8} r={3.6} fill="#22a052" />
        </Svg>
        <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{text}</Text>
      </Animated.View>
    </View>
  );
}

/* ---------- Veg mode's green wash spreading from the switch ---------- */
function Wash({ x, y, onEnd }: { x: number; y: number; onEnd: () => void }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }, (d) => d && runOnJS(onEnd)()));
  }, [p, onEnd]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.7 ? 1 : 1 - (p.value - 0.7) / 0.3,
    transform: [{ scale: p.value * 60 }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: x - 20, top: y - 20, width: 40, height: 40 }, style]}>
      <Svg width={40} height={40}>
        <Defs>
          <RadialGradient id="w" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="rgb(34,160,82)" stopOpacity={0.26} />
            <Stop offset="0.6" stopColor="rgb(34,160,82)" stopOpacity={0.1} />
            <Stop offset="0.72" stopColor="rgb(34,160,82)" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={20} cy={20} r={20} fill="url(#w)" />
      </Svg>
    </Animated.View>
  );
}

/* ---------- Paper confetti: pieces shoot up, then flutter down under gravity ---------- */
const COLOURS = ["#1d6650", "#12493b", "#d6bf8a", "#bb9d5e", "#f6e3a8", "#ffffff", "#e0a43a"];

function Blast({ x, y, w, onEnd }: { x: number; y: number; w: number; onEnd: () => void }) {
  const [pieces] = useState(
    () =>
      Array.from({ length: 70 }, (_, i) => {
        const size = 6 + Math.random() * 6;
        return {
          i,
          w: size,
          h: size * (1.4 + Math.random() * 0.8),
          color: COLOURS[i % COLOURS.length],
          startX: (Math.random() - 0.5) * w * 0.8,
          vx: (Math.random() - 0.5) * 900,
          vy: -(450 + Math.random() * 550),
          spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720),
          flips: 3 + Math.random() * 5,
          duration: 1700 + Math.random() * 900,
        };
      }),
  );
  useEffect(() => {
    const id = setTimeout(onEnd, 2700);
    return () => clearTimeout(id);
  }, [onEnd]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p) => (
        <Piece key={p.i} ox={x} oy={y} {...p} />
      ))}
    </View>
  );
}

function Piece(p: { ox: number; oy: number; w: number; h: number; color: string; startX: number; vx: number; vy: number; spin: number; flips: number; duration: number }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.set(withTiming(1, { duration: p.duration, easing: Easing.linear }));
  }, [s, p.duration]);
  const style = useAnimatedStyle(() => {
    const t = (s.value * p.duration) / 1000;
    // Air drag: sideways speed fades, so pieces drift down instead of flying off the screen.
    const x = p.startX + (p.vx * (1 - Math.exp(-2.2 * t))) / 2.2;
    const y = p.vy * t + 0.5 * 1400 * t * t;
    return {
      opacity: s.value < 0.75 ? 1 : 1 - (s.value - 0.75) / 0.25,
      transform: [{ translateX: x }, { translateY: y }, { rotate: `${p.spin * s.value}deg` }, { scaleY: Math.cos(p.flips * Math.PI * 2 * s.value) }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: "absolute", left: p.ox - p.w / 2, top: p.oy - p.h / 2, width: p.w, height: p.h, backgroundColor: p.color, borderRadius: 1 },
        style,
      ]}
    />
  );
}

/* ---------- Welcome card after signing in ---------- */
const SHOW_MS = 4500;

function Welcome({ name, line, onEnd }: { name: string; line: string; onEnd: () => void }) {
  const insets = useSafeAreaInsets();
  const enter = useSharedValue(0);
  const leave = useSharedValue(0);
  const avatar = useSharedValue(0);
  const tick = useSharedValue(0);
  const draw = useSharedValue(12);
  const title = useSharedValue(0);
  const sub = useSharedValue(0);
  const shine = useSharedValue(-1);
  const timer = useSharedValue(1);
  const [cardW, setCardW] = useState(W - 32);

  const go = useCallback(() => {
    leave.set(withTiming(1, { duration: 350, easing: Easing.in(Easing.quad) }, (d) => d && runOnJS(onEnd)()));
  }, [leave, onEnd]);

  useEffect(() => {
    const pop = (delay: number, dur: number, k: number) => withDelay(delay, withTiming(1, { duration: dur, easing: Easing.bezier(0.3, k, 0.5, 1) }));
    enter.set(withTiming(1, { duration: 700, easing: Easing.bezier(0.18, 1.25, 0.4, 1) }));
    avatar.set(pop(200, 550, 1.6));
    tick.set(pop(550, 450, 1.8));
    draw.set(withDelay(800, withTiming(0, { duration: 350, easing: Easing.out(Easing.quad) })));
    title.set(withDelay(300, withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) })));
    sub.set(withDelay(420, withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) })));
    shine.set(withDelay(600, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) })));
    timer.set(withTiming(0, { duration: SHOW_MS, easing: Easing.linear }));
    const id = setTimeout(go, SHOW_MS);
    return () => clearTimeout(id);
  }, [enter, avatar, tick, draw, title, sub, shine, timer, go]);

  const card = useAnimatedStyle(() => ({
    opacity: enter.value * (1 - leave.value),
    transform: [
      { translateY: (-1.2 + 1.2 * enter.value) * 90 - leave.value * 0.6 * 90 },
      { scale: (0.92 + 0.08 * enter.value) * (1 - 0.05 * leave.value) },
    ],
  }));
  const av = useAnimatedStyle(() => ({ opacity: Math.min(1, avatar.value), transform: [{ scale: 0.3 + 0.7 * avatar.value }] }));
  const tk = useAnimatedStyle(() => ({ opacity: Math.min(1, tick.value), transform: [{ scale: 0.3 + 0.7 * tick.value }] }));
  const tkPath = useAnimatedProps(() => ({ strokeDashoffset: draw.value }));
  const ti = useAnimatedStyle(() => ({ opacity: title.value, transform: [{ translateY: 6 - 6 * title.value }] }));
  const li = useAnimatedStyle(() => ({ opacity: sub.value, transform: [{ translateY: 6 - 6 * sub.value }] }));
  const sh = useAnimatedStyle(() => ({ transform: [{ translateX: shine.value * cardW }] }));
  const tm = useAnimatedStyle(() => ({ transform: [{ scaleX: timer.value }] }));

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: insets.top + 14, left: 16, right: 16 }}>
      <Animated.View style={card}>
        <Pressable
          onPress={go}
          onLayout={(e) => setCardW(e.nativeEvent.layout.width)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            overflow: "hidden",
            borderRadius: 16,
            borderWidth: 1,
            borderColor: "rgba(187,157,94,0.3)",
            backgroundColor: brand[900],
            paddingVertical: 14,
            paddingLeft: 14,
            paddingRight: 20,
            shadowColor: brand[900],
            shadowOpacity: 0.4,
            shadowRadius: 25,
            shadowOffset: { width: 0, height: 20 },
          }}
        >
          <Animated.View style={[{ width: 44, height: 44 }, av]}>
            <Svg width={44} height={44} style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient id="g" cx="0%" cy="0%" r="140%">
                  <Stop offset="0" stopColor={brand.gold300} />
                  <Stop offset="1" stopColor={brand.gold500} />
                </RadialGradient>
              </Defs>
              <Circle cx={22} cy={22} r={22} fill="url(#g)" />
            </Svg>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: brand[900] }}>{(name.trim()[0] ?? "C").toUpperCase()}</Text>
            </View>
            <Animated.View
              style={[
                { position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: brand[500], borderWidth: 2, borderColor: brand[900], alignItems: "center", justifyContent: "center" },
                tk,
              ]}
            >
              <Svg width={12} height={12} viewBox="0 0 12 12">
                <AnimatedPath d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={12} animatedProps={tkPath} />
              </Svg>
            </Animated.View>
          </Animated.View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Animated.Text numberOfLines={1} style={[{ fontFamily: fonts.display, fontSize: 17, color: "#fff" }, ti]}>
              Welcome back, {name.split(" ")[0]}
            </Animated.Text>
            <Animated.Text numberOfLines={1} style={[{ fontSize: 13, color: "rgba(233,220,184,0.9)" }, li]}>
              {line}
            </Animated.Text>
          </View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sh]}>
            <Svg width="100%" height="100%">
              <Defs>
                <RadialGradient id="s" cx="50%" cy="50%" rx="18%" ry="120%">
                  <Stop offset="0" stopColor="rgb(233,220,184)" stopOpacity={0.22} />
                  <Stop offset="1" stopColor="rgb(233,220,184)" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#s)" />
            </Svg>
          </Animated.View>
          <Animated.View
            style={[{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: brand.gold500, transformOrigin: "left" }, tm]}
          />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/* ---------- Light/dark: the page in its new colours opens out from the button in a circle (theme-wipe) ---------- */
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function ThemeWipe({ x, y, uri, onShown, onEnd }: { x: number; y: number; uri: string; onShown: () => void; onEnd: () => void }) {
  const { width, height } = useWindowDimensions();
  const r = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 4;
  const p = useSharedValue(0);
  const started = useRef(false);
  const hole = useAnimatedProps(() => ({ r: p.value }));

  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    const twoFrames = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then));
    // The picture reports it has loaded a moment before it is on the screen; changing the colours then showed the new
    // page for a frame before the picture covered it (the blink). So: two frames for the picture to be drawn, then the
    // theme changes under it, two frames for the new colours, then the circle opens over 0.65s, quick from the first
    // frame and settling softly at the edges.
    twoFrames(() => {
      onShown();
      twoFrames(() => p.set(withTiming(r, { duration: 650, easing: Easing.bezier(0.2, 0.65, 0.25, 1) }, (d) => d && runOnJS(onEnd)())));
    });
  }, [onShown, onEnd, p, r]);

  // If the picture never reports that it has loaded, carry on anyway.
  useEffect(() => {
    const id = setTimeout(start, 400);
    return () => clearTimeout(id);
  }, [start]);

  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <Mask id="wipe-hole" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <Rect x={0} y={0} width={width} height={height} fill="#fff" />
          <AnimatedCircle cx={x} cy={y} r={0} fill="#000" animatedProps={hole} />
        </Mask>
      </Defs>
      <SvgImage href={{ uri }} x={0} y={0} width={width} height={height} preserveAspectRatio="none" mask="url(#wipe-hole)" onLoad={start} />
    </Svg>
  );
}

export type { SharedValue };
