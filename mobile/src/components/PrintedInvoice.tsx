import { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Dimensions, PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import Svg, { Defs, Path, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";
import QRCode from "qrcode";
import { SITE, fmtTime, inr, type Booking } from "../lib/api";
import { brand, fonts } from "../lib/theme";
import { Icon } from "./Icon";

/*
 * Straight after booking, as on the website: the screen turns dark green, a slot opens and the invoice prints out of it
 * in small steps like a till printer (a tick on each step), while the button fills up. Tearing it off (drag the paper,
 * or tap) brings up a card underneath. Done (or ✕) shows the booking page.
 */

const { width: W } = Dimensions.get("window");
const PAPER = "#fbf9f4";
const INK = "#1b1f1d";
const DIM = "#7a807c";
const MUTED = "#646a66";
const mono = fonts.mono;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Stage = "print" | "tear" | "torn" | "closing";

/** What the printed invoice shows: the same details as the PDF invoice in the confirmation email. */
function invoiceOf(b: Booking) {
  const lines: { label: string; sub?: string; amount: string }[] = [];
  if (b.fee_per_guest > 0) lines.push({ label: "Table booking fee", sub: `${inr(b.fee_per_guest)} × ${b.guests} ${b.guests === 1 ? "guest" : "guests"}`, amount: inr(b.fee_per_guest * b.guests) });
  if (b.coupon_discount > 0) lines.push({ label: `Offer${b.coupon_code ? ` ${b.coupon_code}` : ""}`, amount: `−${inr(b.coupon_discount)}` });
  if (b.discount_percent > 0) lines.push({ label: "Your bill", sub: `Flat ${b.discount_percent}% off at the table`, amount: `${b.discount_percent}% off` });
  const status =
    b.amount === 0 && b.coupon_discount > 0
      ? { label: "To pay", note: "Covered by your offer", pill: "FREE" }
      : b.payment_status === "paid"
        ? { label: "Paid", note: "Paid", pill: "PAID" }
        : b.payment_status === "due"
          ? { label: "To pay", note: "At the restaurant", pill: "CONFIRMED" }
          : { label: "Total", note: "No booking fee", pill: "CONFIRMED" };
  const d = new Date(`${b.date}T00:00:00Z`);
  const now = new Date();
  return {
    lines,
    status,
    day: DAYS[d.getUTCDay()],
    when: `${SHORT_DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} · ${fmtTime(b.slot)} · ${b.guests} ${b.guests === 1 ? "guest" : "guests"}`,
    issued: `${now.getDate()} ${MONTHS[now.getMonth()]} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
    place: [b.restaurant.area, b.restaurant.city].filter(Boolean).join(", "),
    waiting: b.amount > 0 && b.payment_status === "due",
  };
}

/** The booking's link as a QR code, drawn as one path. */
function qrPath(text: string) {
  try {
    const q = QRCode.create(text, { errorCorrectionLevel: "M" });
    const n = q.modules.size;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { n, d };
  } catch {
    return null;
  }
}

/** The paper's torn, zigzag edge: teeth `w` wide and 9px deep, pointing down (bottom edge) or up (top edge). */
function Teeth({ width, w, up }: { width: number; w: number; up?: boolean }) {
  const n = Math.ceil(width / w);
  const pts = Array.from({ length: n }, (_, i) => (up ? `${i * w},9 ${i * w + w / 2},0 ${(i + 1) * w},9` : `${i * w},0 ${i * w + w / 2},9 ${(i + 1) * w},0`)).join(" ");
  return (
    <Svg width={width} height={9} style={{ marginTop: up ? 0 : -0.5, marginBottom: up ? -0.5 : 0 }}>
      <Polygon points={up ? `0,9 ${pts} ${width},9` : `0,0 ${pts} ${width},0`} fill={PAPER} />
    </Svg>
  );
}

export function PrintedInvoice({ b, onDone }: { b: Booking; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const inv = useMemo(() => invoiceOf(b), [b]);
  const qr = useMemo(() => qrPath(`${SITE}/bookings/${b.code}`), [b.code]);
  const [stage, setStage] = useState<Stage>("print");
  const [progress, setProgress] = useState(0);
  const [paperH, setPaperH] = useState(0);
  const [feedH, setFeedH] = useState(0);
  const stageRef = useRef(stage);
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  const bg = useSharedValue(0);
  const title = useSharedValue(0);
  const slot = useSharedValue(0);
  const feed = useSharedValue(0);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const rot = useSharedValue(0);
  const sheet = useSharedValue(0);

  const paperW = Math.min(352, W - 52);
  const scale = paperH && feedH ? Math.min(1, (feedH - 16) / paperH) : 1;

  // Print: the paper feeds down in 16 steps (a pause every 4), and the button fills with it.
  useEffect(() => {
    bg.set(withTiming(1, { duration: 450 }));
    title.set(withDelay(200, withTiming(1, { duration: 500 })));
    slot.set(withDelay(450, withTiming(1, { duration: 450, easing: Easing.bezier(0.3, 1.4, 0.5, 1) })));
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 1000;
    for (let i = 1; i <= 16; i++) {
      timers.push(
        setTimeout(() => {
          setProgress(i / 16);
          Haptics.selectionAsync().catch(() => {});
        }, at),
      );
      at += i % 4 === 0 ? 260 : 150;
    }
    timers.push(setTimeout(() => setStage((s) => (s === "print" ? "tear" : s)), at + 450));
    return () => timers.forEach(clearTimeout);
  }, [bg, title, slot]);

  useEffect(() => {
    feed.set(withTiming(progress, { duration: 110, easing: Easing.bezier(0.2, 0.9, 0.3, 1) }));
  }, [progress, feed]);

  const tear = (dir: number) => {
    if (stageRef.current !== "tear") return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setStage("torn");
    dx.set(withSpring(0));
    dy.set(withSpring(18));
    rot.set(withSpring(dir > 0 ? 2 : -2));
    sheet.set(withDelay(300, withTiming(1, { duration: 700, easing: Easing.bezier(0.2, 1.1, 0.3, 1) })));
  };
  const tearRef = useRef(tear);
  useEffect(() => {
    tearRef.current = tear;
  });

  const close = () => {
    if (stageRef.current === "closing") return;
    setStage("closing");
    bg.set(withTiming(0, { duration: 420, easing: Easing.in(Easing.quad) }, (d) => d && runOnJS(onDone)()));
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  // Drag the paper sideways (or down) to tear it.
  // The refs are read only inside the gesture callbacks, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => stageRef.current === "tear",
      onPanResponderMove: (_, g) => {
        dx.set(g.dx * 0.35);
        dy.set(Math.max(0, g.dy) * 0.25);
        rot.set(g.dx * 0.03);
        if (Math.abs(g.dx) > 70 || g.dy > 80) tearRef.current(g.dx || 1);
      },
      onPanResponderRelease: () => {
        if (stageRef.current !== "tear") return;
        dx.set(withSpring(0));
        dy.set(withSpring(0));
        rot.set(withSpring(0));
      },
    }),
  );

  const bgStyle = useAnimatedStyle(() => ({ opacity: bg.value }));
  const titleStyle = useAnimatedStyle(() => ({ opacity: title.value }));
  const slotStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: slot.value }] }));
  const feedStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (-1.01 + 1.01 * feed.value) * paperH * scale }] }));
  const paperStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }, { translateY: dy.value }, { rotate: `${rot.value}deg` }] }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - sheet.value) * 400 }] }));

  const printing = stage === "print";
  const torn = stage === "torn" || stage === "closing";
  const rule = (solid?: boolean) => <View style={{ height: 0, borderTopWidth: solid ? 2.5 : 1.5, borderStyle: solid ? "solid" : "dashed", borderColor: solid ? "#121614" : "rgba(27,31,29,0.33)", marginVertical: 10 }} />;
  const ln = (a: string, z: string, dim?: boolean) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
      <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: mono, fontSize: dim ? 11 : 13, lineHeight: dim ? 16 : 19, color: dim ? DIM : INK }}>
        {a}
      </Text>
      <Text style={{ fontFamily: mono, fontSize: dim ? 11 : 13, lineHeight: dim ? 16 : 19, color: dim ? DIM : INK }}>{z}</Text>
    </View>
  );

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 60 }, bgStyle]}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="pi" cx="50%" cy="30%" rx="120%" ry="70%">
            <Stop offset="0" stopColor="#0d4536" />
            <Stop offset="0.7" stopColor={brand[900]} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#pi)" />
      </Svg>

      <Pressable onPress={close} accessibilityLabel="Close" style={{ position: "absolute", left: 16, top: insets.top + 14, zIndex: 4, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}>
        <Icon name="x" size={20} color="#fff" />
      </Pressable>
      <Animated.Text style={[{ position: "absolute", left: 0, right: 0, top: insets.top + 22, textAlign: "center", fontWeight: "600", fontSize: 16, color: "#fff" }, titleStyle]}>
        {torn ? `See you on ${inv.day}` : "Table booked"}
      </Animated.Text>
      <Animated.View
        style={[
          { position: "absolute", top: insets.top + 70, alignSelf: "center", width: Math.min(400, W - 28), height: 16, borderRadius: 10, backgroundColor: "#020c09", zIndex: 2 },
          slotStyle,
        ]}
      >
        <View style={{ position: "absolute", left: 10, right: 10, bottom: 3, height: 2, borderRadius: 2, backgroundColor: brand.gold500, opacity: 0.55 }} />
      </Animated.View>

      <View
        onLayout={(e) => setFeedH(e.nativeEvent.layout.height)}
        style={{ position: "absolute", top: insets.top + 78, bottom: insets.bottom + 104, alignSelf: "center", width: paperW, overflow: torn ? "visible" : "hidden", zIndex: 1 }}
      >
        <Animated.View style={[feedStyle, { opacity: paperH ? 1 : 0 }]}>
          <View style={{ transform: [{ scale }], transformOrigin: "top" }}>
            <Animated.View {...pan.panHandlers} style={paperStyle} onLayout={(e) => !paperH && setPaperH(e.nativeEvent.layout.height)}>
              {torn && <Teeth width={paperW} w={11} up />}
              <View style={{ backgroundColor: PAPER, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontFamily: fonts.display, fontSize: 17, color: "#121614" }}>
                    Check<Text style={{ fontFamily: fonts.displayItalic, color: brand.gold500 }}>Inn</Text>
                  </Text>
                  <Text style={{ fontFamily: mono, fontSize: 10.5, color: MUTED }}>INVOICE · {inv.issued}</Text>
                </View>
                <Text style={{ fontFamily: fonts.displayItalic, fontSize: 28, lineHeight: 30, color: brand[600], marginTop: 12, marginBottom: 4 }}>{b.restaurant.name}</Text>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#121614" }}>{inv.when}</Text>
                {rule(true)}
                {ln("Billed to", b.name)}
                {ln(inv.place, `INV-${b.code}`, true)}
                {inv.lines.length > 0 && (
                  <>
                    {rule()}
                    {inv.lines.map((l) => (
                      <View key={l.label}>
                        {ln(l.label, l.amount)}
                        {l.sub ? ln(l.sub, "", true) : null}
                      </View>
                    ))}
                  </>
                )}
                {rule()}
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                  <Text style={{ fontFamily: mono, fontWeight: "700", fontSize: 15, color: INK }}>{inv.status.label}</Text>
                  <Text style={{ fontFamily: mono, fontWeight: "700", fontSize: 22, color: INK }}>{inr(b.amount)}</Text>
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontFamily: mono, fontSize: 11, color: DIM }}>{inv.status.note}</Text>
                  <View style={{ backgroundColor: brand[50], borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 9.5, fontWeight: "700", letterSpacing: 0.5, color: brand[600] }}>{inv.status.pill}</Text>
                  </View>
                </View>
                {inv.waiting && (
                  <>
                    {rule()}
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 15, fontWeight: "700", color: "#121614" }}>1 scratch card</Text>
                        <Text style={{ fontFamily: mono, fontSize: 11, color: DIM }}>Unlocks when you pay at the restaurant</Text>
                      </View>
                      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: brand.gold500, borderWidth: 1.5, borderColor: brand.gold600, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontFamily: fonts.display, fontSize: 16, color: brand[900] }}>₹</Text>
                      </View>
                    </View>
                  </>
                )}
                {rule()}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {qr && (
                    <Svg width={78} height={78} viewBox={`0 0 ${qr.n} ${qr.n}`}>
                      <Path d={qr.d} fill="#121614" />
                    </Svg>
                  )}
                  <View>
                    <Text style={{ fontFamily: mono, fontSize: 11, color: DIM }}>Show at the door</Text>
                    <Text style={{ fontFamily: mono, fontSize: 15, fontWeight: "700", letterSpacing: 1, color: "#121614" }}>{b.code}</Text>
                  </View>
                </View>
              </View>
              <Teeth width={paperW} w={14} />
            </Animated.View>
          </View>
        </Animated.View>
      </View>

      {torn && (
        <Animated.View
          style={[
            { position: "absolute", alignSelf: "center", width: Math.min(400, W - 24), bottom: insets.bottom + 104, zIndex: 3, backgroundColor: "#fff", borderRadius: 28, padding: 18, paddingBottom: 20 },
            { shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: -10 } },
            sheetStyle,
          ]}
        >
          {inv.waiting ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <Icon name="gift" size={40} color={brand.gold500} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 21, color: "#121614" }}>A scratch card is waiting</Text>
                <Text style={{ fontSize: 14, color: MUTED }}>Pay the booking fee at the restaurant and it unlocks. Win up to a free table booking.</Text>
              </View>
            </View>
          ) : (
            <>
              <Text style={{ fontFamily: fonts.display, fontSize: 21, color: "#121614" }}>Your table is booked</Text>
              <Text style={{ fontSize: 14, color: MUTED }}>{b.email ? "The invoice is in your email too. " : ""}Show the code at the door.</Text>
            </>
          )}
        </Animated.View>
      )}

      <Pressable
        disabled={printing}
        onPress={() => (stage === "tear" ? tear(1) : close())}
        style={{
          position: "absolute",
          alignSelf: "center",
          width: Math.min(400, W - 36),
          bottom: insets.bottom + 28,
          height: 60,
          borderRadius: 999,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 4,
          backgroundColor: printing ? "rgba(255,255,255,0.08)" : stage === "tear" ? "#faf8f3" : brand.gold400,
        }}
      >
        {printing && <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${progress * 100}%`, backgroundColor: "rgba(255,255,255,0.12)" }} />}
        <Text style={{ fontWeight: "600", fontSize: 16, color: printing ? "#fff" : stage === "tear" ? brand[700] : brand[900] }}>
          {printing ? "Printing your invoice" : stage === "tear" ? "Tear off" : "Done"}
        </Text>
      </Pressable>
    </Animated.View>
  );
}
