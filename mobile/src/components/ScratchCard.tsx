import { useEffect, useRef, useState } from "react";
import { PanResponder, Pressable, Text, View, type HostInstance } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from "react-native-reanimated";
import Svg, { Circle, Defs, G, LinearGradient, Mask, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import { api, ApiError } from "../lib/api";
import { brand, fonts, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { useFx } from "./Fx";
import { Icon } from "./Icon";
import { Spinner } from "./ui";

export type Reveal = { won: boolean; headline: string; detail: string; code?: string; validUntil?: string };
export type ScratchCardView = { id: number; bookingCode: string; restaurantName: string; reveal: Reveal | null; used: boolean };

const HEIGHT = 190;
const BRUSH = 26;
const COLS = 12;
const ROWS = 7;
/** Scratch this much of the foil and the rest falls away, as on the website. */
const CLEAR_TO_REVEAL = 0.45;

/**
 * A gold-foil card scratched off with a finger, as on the website. The prize is drawn on the server the moment
 * scratching starts, so it can't be known beforehand. `onScratching` stops the page scrolling while a finger is on it.
 */
export function ScratchCard({ card, festive = false, onScratching }: { card: ScratchCardView; festive?: boolean; onScratching: (on: boolean) => void }) {
  const t = useTheme();
  const fx = useFx();
  const { token } = useSession();
  const [reveal, setReveal] = useState(card.reveal);
  const [error, setError] = useState<string | null>(null);
  const [foil, setFoil] = useState<"foil" | "fading" | "gone">(card.reveal ? "gone" : "foil");
  const [path, setPath] = useState("");
  const [w, setW] = useState(0);
  const [copied, setCopied] = useState(false);
  const fade = useSharedValue(1);
  const box = useRef<HostInstance>(null);

  // Everything the finger handlers need, kept fresh for them (they are made once).
  const st = useRef({ w, started: false, done: false, cleared: new Set<number>(), d: "", last: null as [number, number] | null, token, onScratching });
  useEffect(() => {
    st.current.w = w;
    st.current.token = token;
    st.current.onScratching = onScratching;
  });

  const start = () => {
    const s = st.current;
    if (s.started) return;
    s.started = true;
    setError(null);
    api<{ reveal: Reveal }>("/api/app/offers/scratch", { token: s.token, method: "POST", body: { id: card.id } }).then(
      (r) => setReveal(r.reveal),
      (e) => {
        // Let them try again: the foil comes back whole.
        s.started = false;
        s.done = false;
        s.cleared.clear();
        s.d = "";
        setPath("");
        setFoil("foil");
        fade.set(1);
        setError(e instanceof ApiError ? e.message : "Couldn't reach CheckInn. Check your connection and try again.");
      },
    );
  };
  const finish = () => {
    const s = st.current;
    if (s.done) return;
    s.done = true;
    setFoil("fading");
    fade.set(withTiming(0, { duration: 500 }));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  };
  const handlers = useRef({ start, finish });
  useEffect(() => {
    handlers.current = { start, finish };
  });

  useEffect(() => {
    if (foil !== "fading") return;
    const id = setTimeout(() => setFoil("gone"), 550);
    return () => clearTimeout(id);
  }, [foil]);

  // A win bursts into confetti once the foil is off and the prize is known.
  const celebrated = useRef(Boolean(card.reveal));
  useEffect(() => {
    if (!reveal?.won || foil === "foil" || celebrated.current) return;
    celebrated.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    box.current?.measureInWindow((x, y, bw, bh) => bw && fx.confetti(x + bw / 2, y + bh / 2, bw));
  }, [reveal, foil, fx]);

  // The refs are read only inside the gesture callbacks, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => {
    const scratch = (x: number, y: number) => {
      const s = st.current;
      if (s.done || !s.w) return;
      const from = s.last ?? [x, y];
      s.d += s.last ? ` L${x.toFixed(1)} ${y.toFixed(1)}` : ` M${x.toFixed(1)} ${y.toFixed(1)} L${(x + 0.1).toFixed(1)} ${y.toFixed(1)}`;
      s.last = [x, y];
      // Mark the grid squares the brush passed over, so we know how much is scratched.
      const steps = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / 8));
      const cw = s.w / COLS;
      const ch = HEIGHT / ROWS;
      for (let i = 0; i <= steps; i++) {
        const px = from[0] + ((x - from[0]) * i) / steps;
        const py = from[1] + ((y - from[1]) * i) / steps;
        for (let c = 0; c < COLS; c++)
          for (let r = 0; r < ROWS; r++) if (Math.hypot((c + 0.5) * cw - px, (r + 0.5) * ch - py) < BRUSH) s.cleared.add(r * COLS + c);
      }
      setPath(s.d);
      if (s.cleared.size / (COLS * ROWS) >= CLEAR_TO_REVEAL) handlers.current.finish();
    };
    const end = () => {
      st.current.last = null;
      st.current.onScratching(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !st.current.done,
      onMoveShouldSetPanResponder: () => !st.current.done,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        st.current.onScratching(true);
        handlers.current.start();
        scratch(e.nativeEvent.locationX, e.nativeEvent.locationY);
      },
      onPanResponderMove: (e) => scratch(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  const foilStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const gold = festive ? [brand.gold300, brand.gold500, brand.gold600] : [brand.gold300, brand.gold400, brand.gold500];

  return (
    <View>
      <View ref={box} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: HEIGHT, borderRadius: 20, overflow: "hidden" }}>
        {/* Under the foil: the prize. */}
        {!reveal ? (
          <View style={{ flex: 1, backgroundColor: t.sand, alignItems: "center", justifyContent: "center" }}>{foil !== "foil" ? <Spinner size={22} color={t.green} /> : null}</View>
        ) : reveal.won ? (
          <View style={{ flex: 1, backgroundColor: brand[900], alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }}>
            <Animated.View entering={foil === "gone" && card.reveal ? undefined : ZoomIn.springify().damping(12)}>
              <Icon name="gift" size={30} color={brand.gold400} />
            </Animated.View>
            <Text style={{ marginTop: 8, textAlign: "center", fontFamily: fonts.display, fontSize: 21, lineHeight: 27, color: "#fff" }}>{reveal.headline}</Text>
            <Text style={{ marginTop: 2, textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>{reveal.detail}</Text>
            {reveal.code ? (
              <Pressable
                onPress={async () => {
                  await Clipboard.setStringAsync(reveal.code!).catch(() => {});
                  Haptics.selectionAsync().catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
                style={{ marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: brand.gold400, paddingHorizontal: 12, paddingVertical: 6 }}
              >
                <Text style={{ fontFamily: fonts.mono, fontSize: 15, fontWeight: "700", letterSpacing: 1.5, color: brand.gold300 }}>{reveal.code}</Text>
                <Icon name={copied ? "check" : "copy"} size={14} color={brand.gold300} />
              </Pressable>
            ) : null}
            <Text style={{ marginTop: 8, fontSize: 11, color: "rgba(255,255,255,0.55)" }}>
              {card.used ? "Used on a booking" : `Taken off automatically when you book${reveal.validUntil ? ` · until ${reveal.validUntil}` : ""}`}
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1, backgroundColor: t.sand, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }}>
            <Icon name="sparkles" size={28} color={t.muted} />
            <Text style={{ marginTop: 8, fontFamily: fonts.display, fontSize: 20, color: t.text }}>{reveal.headline}</Text>
            <Text style={{ marginTop: 2, textAlign: "center", fontSize: 13, color: t.muted }}>{reveal.detail}</Text>
          </View>
        )}

        {/* The foil, with the scratched lines cut out of it. */}
        {foil !== "gone" && w > 0 && (
          <Animated.View {...pan.panHandlers} style={[{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }, foilStyle]}>
            <Svg width={w} height={HEIGHT}>
              <Defs>
                <LinearGradient id={`foil${card.id}`} x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={gold[0]} />
                  <Stop offset="0.55" stopColor={gold[1]} />
                  <Stop offset="1" stopColor={gold[2]} />
                </LinearGradient>
                <Mask id={`scratch${card.id}`} x="0" y="0" width={w} height={HEIGHT} maskUnits="userSpaceOnUse">
                  <Rect x="0" y="0" width={w} height={HEIGHT} fill="#fff" />
                  {path ? <Path d={path} stroke="#000" strokeWidth={BRUSH * 2} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
                </Mask>
              </Defs>
              <G mask={`url(#scratch${card.id})`}>
                <Rect x="0" y="0" width={w} height={HEIGHT} fill={`url(#foil${card.id})`} />
                {Array.from({ length: 14 }, (_, i) => (
                  <Circle key={i} cx={(i * 53 + 17) % w} cy={(i * 37 + 11) % HEIGHT} r={1.6} fill="#fff" opacity={0.55} />
                ))}
                <SvgText x={w / 2} y={HEIGHT / 2 - 4} fill={brand[900]} fontSize={22} fontWeight="700" textAnchor="middle" fontFamily={fonts.display}>
                  {festive ? "Diwali scratch card" : "Scratch card"}
                </SvgText>
                <SvgText x={w / 2} y={HEIGHT / 2 + 20} fill={brand[700]} fontSize={13} textAnchor="middle" opacity={0.8}>
                  Scratch here with your finger
                </SvgText>
              </G>
            </Svg>
          </Animated.View>
        )}
      </View>
      {error && (
        <Animated.View entering={FadeIn.duration(200)} style={{ marginTop: 8, borderRadius: 10, backgroundColor: t.redBg, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text style={{ color: t.red, fontSize: 13 }}>{error}</Text>
        </Animated.View>
      )}
    </View>
  );
}
