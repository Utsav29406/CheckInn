import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Dimensions, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router } from "expo-router";
import Animated, {
  Easing,
  Keyframe,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { fmtTime, img, inr, type Card, type OpenSlots } from "../lib/api";
import { brand, fonts, shadow, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { FoodMark } from "./FoodMark";
import { Icon, Star } from "./Icon";

const { width: W } = Dimensions.get("window");

/** Anything tappable that dips slightly while pressed, like the website's buttons (active:scale). */
export function Press({ onPress, children, style, scale = 0.97, disabled, label }: { onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; scale?: number; disabled?: boolean; label?: string }) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      onPressIn={() => (s.set(withTiming(scale, { duration: 120 })))}
      onPressOut={() => (s.set(withSpring(1, { damping: 14, stiffness: 260 })))}
    >
      <Animated.View style={[style, a]}>{children}</Animated.View>
    </Pressable>
  );
}

/** A dark green radial card (the Club card): radial-gradient(120% 120% at 100% 0%, #1d6650, #061f19 60%). */
export function GreenGlow({ radius = 20 }: { radius?: number }) {
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="gg" cx="100%" cy="0%" rx="120%" ry="120%">
            <Stop offset="0" stopColor="#1d6650" />
            <Stop offset="0.6" stopColor="#061f19" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#gg)" />
      </Svg>
    </View>
  );
}

/** Photo shade: from-black/60 at the bottom to clear in the middle. */
function PhotoShade() {
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="ps" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#000" stopOpacity={0.6} />
          <Stop offset="0.5" stopColor="#000" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#ps)" />
    </Svg>
  );
}

/** Cards are dealt in from the side (card-deal 0.65s, each a little after the one before). */
const deal = (i: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateX: W * 0.6 }, { rotate: "8deg" }] },
    100: { opacity: 1, transform: [{ translateX: 0 }, { rotate: "0deg" }], easing: Easing.bezier(0.2, 0.9, 0.25, 1.12) },
  })
    .duration(650)
    .delay(Math.min(i, 7) * 90);

/** A restaurant in a list (the website's RestaurantCard). deal: its place in the list; it's dealt in and a dome lifts off its photo. */
export function RestaurantCard({ r, open, dealt }: { r: Card; open?: OpenSlots | null; dealt?: number }) {
  const t = useTheme();
  const body = (
    <View style={[{ backgroundColor: t.card, borderRadius: 16, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }, shadow.sm]}>
      <Press onPress={() => router.push(`/restaurant/${r.slug}`)} scale={0.985}>
        <View style={{ aspectRatio: 16 / 9, overflow: "hidden" }}>
          <Image source={img(r.image_url, W - 32)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} recyclingKey={String(r.id)} />
          <PhotoShade />
          {dealt !== undefined && <Cloche d={Math.min(dealt, 7) * 90} />}
          {r.discount_percent > 0 && (
            <View style={[{ position: "absolute", left: 12, top: 12, backgroundColor: brand.gold400, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }, shadow.sm]}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: "#121614" }}>Flat {r.discount_percent}% off</Text>
            </View>
          )}
          <View
            style={{
              position: "absolute",
              right: 12,
              bottom: 12,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: t.dark ? "rgba(21,30,27,0.95)" : "rgba(255,255,255,0.95)",
              borderRadius: 8,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Star size={14} />
            <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>{r.rating.toFixed(1)}</Text>
          </View>
        </View>
        <View style={{ padding: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <FoodMark type={r.food_type} size={16} />
            <Text style={{ flex: 1, fontFamily: fonts.display, fontSize: 18, color: t.text }}>{r.name}</Text>
          </View>
          <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 14, color: t.muted }}>
            {r.cuisines}
          </Text>
          <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}>
              <Icon name="map-pin" size={14} color={t.muted} />
              <Text numberOfLines={1} style={{ fontSize: 14, color: t.muted, flexShrink: 1 }}>
                {r.area}
                {r.city ? `, ${r.city}` : ""}
              </Text>
            </View>
            <Text style={{ fontSize: 14, fontWeight: "500", color: t.text }}>{inr(r.price_for_two)} for two</Text>
          </View>
        </View>
      </Press>
      {open && open.slots.length > 0 && <OpenSlotLinks slug={r.slug} open={open} style={{ marginTop: -4, paddingHorizontal: 16, paddingBottom: 16 }} />}
    </View>
  );
  if (dealt === undefined) return body;
  return <Animated.View entering={deal(dealt)}>{body}</Animated.View>;
}

/** A gold serving dome over the photo that lifts away, letting a little steam out. */
function Cloche({ d }: { d: number }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    // cloche-lift 0.75s: a nudge up at 25%, then up and away.
    lift.set(withDelay(d + 600, withTiming(1, { duration: 750, easing: Easing.bezier(0.2, 0.8, 0.2, 1) })));
  }, [lift, d]);
  const lid = useAnimatedStyle(() => {
    const p = lift.value;
    const a = Math.min(1, p / 0.25);
    const b = Math.max(0, (p - 0.25) / 0.75);
    return {
      opacity: p >= 1 ? 0 : 1 - b,
      transform: [{ translateY: -5 * a + (-140 / 100) * 70 * b }, { rotate: `${-4 * a - 20 * b}deg` }],
    };
  });
  const w = Math.min(160, (W - 32) * 0.38);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
      <View style={{ position: "absolute", top: "34%", flexDirection: "row", gap: 6 }}>
        {[0, 250, 500].map((k) => (
          <Wisp key={k} delay={d + 950 + k} repeat={2} />
        ))}
      </View>
      <Animated.View style={[{ width: w, height: (w * 70) / 86 }, lid]}>
        <Svg width="100%" height="100%" viewBox="0 0 86 70">
          <Path d="M11 64a32 32 0 0 1 64 0z" fill="#d6bf8a" />
          <Path d="M19 56a24 24 0 0 1 16-20" stroke="#fff" strokeWidth={3} fill="none" opacity={0.55} strokeLinecap="round" />
          <Rect x={7} y={62} width={72} height={6} rx={3} fill="#bb9d5e" />
          <Circle cx={43} cy={30} r={4.5} fill="#bb9d5e" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** One line of steam: rises, stretches and fades (cloche-steam). */
function Wisp({ delay, repeat, color = "rgba(255,255,255,0.9)", w = 3, h = 18, duration = 1400 }: { delay: number; repeat: number; color?: string; w?: number; h?: number; duration?: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.out(Easing.quad) }), repeat, false)));
  }, [p, delay, repeat, duration]);
  const style = useAnimatedStyle(() => {
    const v = p.value;
    const o = v <= 0 || v >= 1 ? 0 : v < 0.2 ? (v / 0.2) * 0.9 : 0.9 * (1 - (v - 0.2) / 0.8);
    return { opacity: o, transform: [{ translateY: -24 * v }, { scaleY: 1 + 0.4 * v }, { skewX: `${-12 * v}deg` }] };
  });
  return <Animated.View style={[{ width: w, height: h, borderRadius: 3, backgroundColor: color }, style]} />;
}

/** Tap-to-book times: each opens the restaurant page with the booking sheet on that time. */
export function OpenSlotLinks({ slug, open, label = true, style }: { slug: string; open: OpenSlots; label?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  if (!open.slots.length) return null;
  return (
    <View style={style}>
      {label && (
        <Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.9, color: t.muted }}>OPEN TABLES {open.today ? "TODAY" : "TOMORROW"}</Text>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: label ? 8 : 0 }}>
        {open.slots.map((s) => (
          <SlotLink key={s} label={fmtTime(s)} onPress={() => router.push({ pathname: "/restaurant/[slug]", params: { slug, date: open.date, slot: s } })} />
        ))}
      </View>
    </View>
  );
}

/** A time chip: outlined, fills green while pressed (active:bg-brand-600). */
function SlotLink({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  const [down, setDown] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setDown(true)}
      onPressOut={() => setDown(false)}
      style={{ borderWidth: 1, borderColor: t.dark ? t.green : brand[600], backgroundColor: down ? brand[600] : "transparent", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}
    >
      <Text style={{ fontSize: 12, fontWeight: "600", color: down ? "#fff" : t.green }}>{label}</Text>
    </Pressable>
  );
}

/** The explore chips: plain, or filled green with an ✕ when on. */
export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: ReactNode }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 999,
        borderWidth: 1,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderColor: on ? brand[600] : t.line,
        backgroundColor: on ? brand[600] : t.card,
      }}
    >
      {icon}
      <Text style={{ fontSize: 13, fontWeight: "500", color: on ? "#fff" : t.text }}>{label}</Text>
      {on && <Icon name="x" size={14} color="#fff" />}
    </Pressable>
  );
}

/** Section titles in iPhone's own style (bold San Francisco) with a "See all" link. */
export function SectionHead({ title, onSeeAll }: { title: string; onSeeAll?: () => void }) {
  const t = useTheme();
  const ios = Platform.OS === "ios";
  return (
    <View style={{ marginHorizontal: 16, marginTop: 28, marginBottom: 12, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
      <Text style={ios ? { fontSize: 22, fontWeight: "700", letterSpacing: -0.4, color: t.text } : { fontSize: 22, fontWeight: "500", color: t.text }}>{title}</Text>
      {onSeeAll && (
        <Pressable onPress={onSeeAll} hitSlop={8}>
          <Text style={ios ? { fontSize: 17, color: t.dark ? t.green : brand[500] } : { fontSize: 14, fontWeight: "500", color: t.green }}>See all</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Shown on lists while Veg mode is on. */
export function VegNote({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <Animated.View
      entering={new Keyframe({ 0: { opacity: 0, transform: [{ translateY: -6 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.bezier(0.3, 1.2, 0.5, 1) } }).duration(450)}
      style={[{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: t.vegBg }, style]}
    >
      <Svg width={15} height={15} viewBox="0 0 16 16">
        <Rect x={1} y={1} width={14} height={14} rx={2} fill="#fff" stroke={t.vegText} strokeWidth={1.6} />
        <Circle cx={8} cy={8} r={3.6} fill={t.vegText} />
      </Svg>
      <Text style={{ fontSize: 13, fontWeight: "600", color: t.vegText }}>Veg mode is on: showing pure veg places only</Text>
    </Animated.View>
  );
}

/** Turning Veg mode off: the non-veg places come back in (veg-back). */
export const vegBack = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.94 }, { translateY: 10 }] },
  100: { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }], easing: Easing.bezier(0.2, 0.9, 0.3, 1.1) },
}).duration(500);

/** Turning Veg mode on: each non-veg place fades and shrinks away, one after another. */
export const vegFold = (i: number) =>
  new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }, { translateX: 0 }] },
    100: { opacity: 0, transform: [{ scale: 0.92 }, { translateX: -16 }], easing: Easing.bezier(0.4, 0, 0.6, 1) },
  })
    .duration(320)
    .delay(Math.min(i, 6) * 60);

/* ---------- Loading placeholders (the website's Skeletons) ---------- */

/** A sand-coloured block that pulses (animate-pulse). */
export function Bone({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const p = useSharedValue(1);
  useEffect(() => {
    p.set(withRepeat(withSequence(withTiming(0.5, { duration: 1000, easing: Easing.bezier(0.4, 0, 0.6, 1) }), withTiming(1, { duration: 1000, easing: Easing.bezier(0.4, 0, 0.6, 1) })), -1));
  }, [p]);
  const a = useAnimatedStyle(() => ({ opacity: p.value }));
  return <Animated.View style={[{ backgroundColor: t.sand, borderRadius: 16 }, style, a]} />;
}

/** The restaurants list loading: a bobbing serving dome where the cards will be dealt. */
export function DomeLoader() {
  const t = useTheme();
  const bob = useSharedValue(0);
  useEffect(() => {
    bob.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }), -1, true));
  }, [bob]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: -8 * bob.value }, { rotate: `${-3 * bob.value}deg` }] }));
  return (
    <View style={{ alignItems: "center", gap: 12, paddingVertical: 80 }}>
      <Animated.View style={[{ width: 80, height: 64, alignItems: "center" }, a]}>
        <View style={{ position: "absolute", top: 0, flexDirection: "row", gap: 8, left: 28 }}>
          {[0, 400, 800].map((k) => (
            <Wisp key={k} delay={k} repeat={-1} color="#bb9d5e" w={3} h={11} duration={1200} />
          ))}
        </View>
        <Svg width={80} height={64} viewBox="0 0 86 72">
          <Path d="M11 66a32 32 0 0 1 64 0z" fill="#d6bf8a" />
          <Path d="M19 58a24 24 0 0 1 16-20" stroke="#fff" strokeWidth={3} fill="none" opacity={0.55} strokeLinecap="round" />
          <Rect x={7} y={64} width={72} height={6} rx={3} fill="#bb9d5e" />
          <Circle cx={43} cy={32} r={4.5} fill="#bb9d5e" />
        </Svg>
      </Animated.View>
      <Text style={{ fontSize: 14, color: t.muted }}>Finding tables near you…</Text>
    </View>
  );
}

/** A page heading and a column of cards. */
export function PageSkeleton() {
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 24 }}>
      <Bone style={{ height: 32, width: "66%" }} />
      <Bone style={{ height: 16, width: "50%", marginTop: 12 }} />
      {[0, 1, 2, 3].map((i) => (
        <Bone key={i} style={{ height: 112, marginTop: i ? 16 : 32 }} />
      ))}
    </View>
  );
}

/* ---------- Bottom sheet (the website's BottomSheet): slides up, the page dims behind ---------- */
export function Sheet({
  open,
  onClose,
  label,
  eyebrow,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const ios = Platform.OS === "ios";
  return (
    <SlideUp open={open} onClose={onClose}>
      <View style={{ maxHeight: Dimensions.get("window").height * 0.88, backgroundColor: t.bg, borderTopLeftRadius: ios ? 12 : 28, borderTopRightRadius: ios ? 12 : 28 }}>
        <View style={{ alignSelf: "center", marginTop: 6, width: 36, height: 5, borderRadius: 3, backgroundColor: t.dark ? "#48484a" : "#c7c7cc" }} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 }}>
          <View>
            {eyebrow && <Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 1.6, color: t.gold }}>{eyebrow.toUpperCase()}</Text>}
            <Text style={{ fontFamily: fonts.display, fontSize: 24, color: t.text }}>{label}</Text>
          </View>
          {/* iPhone sheets close with a plain "Done" in the corner. */}
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Text style={{ fontSize: 17, fontWeight: "600", color: t.dark ? t.green : brand[500] }}>Done</Text>
          </Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {footer && <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hair, paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 16 }}>{footer}</View>}
      </View>
    </SlideUp>
  );
}

/**
 * The sliding part of a sheet: a dim backdrop that fades (0.3s) and a panel that slides up from the bottom
 * (0.45s cubic-bezier(.2,.8,.2,1)), and back down when closed.
 */
export function SlideUp({ open, onClose, children, inline }: { open: boolean; onClose: () => void; children: ReactNode; inline?: boolean }) {
  const [shown, setShown] = useState(open);
  const [h, setH] = useState(Dimensions.get("window").height);
  const p = useSharedValue(0);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!open || !inline || Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [open, inline]);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open) p.set(withTiming(1, { duration: 450, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
    else p.set(withTiming(0, { duration: 350, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }, (d) => d && runOnJS(setShown)(false)));
  }, [open, p]);
  const back = useAnimatedStyle(() => ({ opacity: p.value }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * h }] }));
  const inner = (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(6,31,25,0.45)" }, back]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, bottom: 0 }, panel]} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {children}
      </Animated.View>
    </>
  );
  // inline: drawn inside the screen (under the app's effects layer, so the offer confetti shows over it).
  if (inline) {
    if (!shown) return null;
    return <View style={[StyleSheet.absoluteFill, { zIndex: 60 }]}>{inner}</View>;
  }
  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {inner}
    </Modal>
  );
}

/** Segmented tabs (the website's Tabs and meal switch): a sand track with the chosen one raised in white. */
export function Segmented<T extends string>({ items, value, onChange, style, ios }: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle>; ios?: boolean }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const idx = Math.max(0, items.findIndex((i) => i.id === value));
  const x = useSharedValue(idx);
  useEffect(() => {
    x.set(withTiming(idx, { duration: 250, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
  }, [idx, x]);
  const pad = ios ? 2 : 4;
  const seg = w ? (w - pad * 2 - (ios ? 0 : 4 * (items.length - 1))) / items.length : 0;
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * (seg + (ios ? 0 : 4)) }] }));
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ flexDirection: "row", gap: ios ? 0 : 4, padding: pad, borderRadius: ios ? 9 : 12, backgroundColor: ios ? t.field : t.sand }, style]}
    >
      {seg > 0 && (
        <Animated.View
          style={[
            { position: "absolute", left: pad, top: pad, bottom: pad, width: seg, borderRadius: ios ? 7 : 8, backgroundColor: t.dark ? "#2c3833" : "#fff" },
            shadow.sm,
            thumb,
          ]}
        />
      )}
      {items.map((i) => (
        <Pressable key={i.id} onPress={() => onChange(i.id)} style={{ flex: 1, paddingVertical: ios ? 6 : 8, alignItems: "center" }} accessibilityRole="tab" accessibilityState={{ selected: i.id === value }}>
          <Text style={{ fontSize: ios ? 13 : 14, fontWeight: "600", color: i.id === value ? t.text : t.muted }}>{i.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Signed out: a short note with the button that opens the sign-in screen. */
export function SignInPrompt({ title, text }: { title: string; text: string }) {
  const t = useTheme();
  const { signIn } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ marginTop: 56, alignItems: "center", paddingHorizontal: 24 }}>
      <Icon name="user" size={44} color={t.muted} />
      <Text style={{ marginTop: 12, fontFamily: fonts.display, fontSize: 22, color: t.text, textAlign: "center" }}>{title}</Text>
      <Text style={{ marginTop: 4, fontSize: 14, color: t.muted, textAlign: "center" }}>{text}</Text>
      <Press
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          await signIn().catch(() => false);
          setBusy(false);
        }}
        style={{ marginTop: 20, borderRadius: 999, backgroundColor: brand[600], paddingHorizontal: 24, paddingVertical: 10, opacity: busy ? 0.7 : 1 }}
      >
        <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>Sign in</Text>
      </Press>
      <Text style={{ marginTop: 10, fontSize: 12, color: t.muted }}>New here? You can create an account there too.</Text>
    </View>
  );
}

/** A spinning loader (lucide loader-2 with animate-spin). */
export function Spinner({ size = 16, color }: { size?: number; color: string }) {
  const r = useSharedValue(0);
  useEffect(() => {
    r.set(withRepeat(withTiming(1, { duration: 1000, easing: Easing.linear }), -1));
  }, [r]);
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: `${360 * r.value}deg` }] }));
  return (
    <Animated.View style={a}>
      <Icon name="loader" size={size} color={color} />
    </Animated.View>
  );
}
