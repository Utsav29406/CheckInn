import { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { inr } from "../lib/api";
import { brand, fonts, useTheme } from "../lib/theme";
import {
  TEST,
  UPI_APPS,
  cardBrand,
  cardProblem,
  digits,
  formatCardNumber,
  formatExpiry,
  upiValid,
  type CheckInnPayBody,
  type CheckInnPayMethod,
  type UpiAppId,
} from "../lib/checkinnpay";
import { Icon } from "./Icon";
import { SlideUp, Spinner } from "./ui";

/*
 * The CheckInn Pay window, as on the website on phones (components/CheckInnPay): CheckInn's own demo gateway. UPI by
 * handing off to a UPI app or by UPI ID (an "approve in your app" request), or card with a bank OTP step. No money
 * moves and no app really opens; the server (`pay`) decides every outcome.
 */

type Stage = "details" | "otp" | "opening" | "approve" | "processing" | "success" | "declined";
type Result = { paid: boolean; error?: string; invalid?: boolean };
const UPI_WAIT_S = 5;

export function CheckInnPay({
  open,
  amount,
  label,
  success,
  pay,
  onDone,
}: {
  open: boolean;
  amount: number;
  /** What's being paid for, under "CheckInn Pay". */
  label: string;
  /** Shown under "Payment successful". */
  success: string;
  pay: (body: CheckInnPayBody) => Promise<Result>;
  onDone: (paid: boolean) => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [method, setMethod] = useState<CheckInnPayMethod>("upi");
  const [upiMode, setUpiMode] = useState<"app" | "id">("app");
  const [stage, setStage] = useState<Stage>("details");
  const [card, setCard] = useState({ number: "", expiry: "", cvv: "", name: "" });
  const [otp, setOtp] = useState("");
  const [vpa, setVpa] = useState("");
  const [upiApp, setUpiApp] = useState<UpiAppId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(UPI_WAIT_S);
  const busy = stage === "processing" || stage === "success";

  // A fresh window each time it opens or closes.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setStage("details");
    setError(null);
    setOtp("");
  }

  const openRef = useRef(open);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    openRef.current = open;
    if (!open && doneTimer.current) {
      clearTimeout(doneTimer.current);
      doneTimer.current = null;
    }
  }, [open]);
  useEffect(() => {
    return () => {
      if (doneTimer.current) clearTimeout(doneTimer.current);
    };
  }, []);

  const finish = useCallback(
    async (body: CheckInnPayBody) => {
      if (!openRef.current) return;
      setStage("processing");
      // A moment of "processing", as a bank would take.
      const [result] = await Promise.all([
        Promise.resolve()
          .then(() => pay(body))
          .catch((): Result => ({ paid: false, error: "Couldn't reach CheckInn Pay. Check your connection." })),
        new Promise((r) => setTimeout(r, 1300)),
      ]);
      if (!openRef.current) return;
      if (result.paid) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setStage("success");
        doneTimer.current = setTimeout(() => {
          doneTimer.current = null;
          if (openRef.current) onDone(true);
        }, 1400);
      } else if (result.invalid) {
        setError(result.error ?? "Check your details.");
        setStage("details");
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setError(result.error ?? "The payment was declined. No money was taken.");
        setStage("declined");
      }
    },
    [pay, onDone],
  );
  const approveBody = (): CheckInnPayBody => ({ method: "upi", upi: upiApp ? { app: upiApp } : { vpa } });

  // UPI: the request waits in the payer's app; here it's approved after a few seconds, or straight away with "I've paid".
  const autoApprove = useRef<() => void>(() => {});
  useEffect(() => {
    autoApprove.current = () => finish(approveBody());
  });
  useEffect(() => {
    if (!open || stage !== "approve") return;
    let left = UPI_WAIT_S;
    const timer = setInterval(() => {
      left -= 1;
      setWait(left);
      if (left <= 0) {
        clearInterval(timer);
        autoApprove.current();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [open, stage]);
  // "Opening" the chosen app, then waiting for the payer to pay there.
  useEffect(() => {
    if (!open || stage !== "opening") return;
    const timer = setTimeout(() => {
      setWait(UPI_WAIT_S);
      setStage("approve");
    }, 1400);
    return () => clearTimeout(timer);
  }, [open, stage]);

  const continueCard = () => {
    const problem = cardProblem(card);
    if (problem) return setError(problem);
    if (!card.name.trim()) return setError("Enter the name on the card.");
    setError(null);
    setOtp("");
    setStage("otp");
  };
  const continueUpi = () => {
    if (!upiValid(vpa)) return setError("Enter a UPI ID like name@bank.");
    setError(null);
    setUpiApp(null);
    setWait(UPI_WAIT_S);
    setStage("approve");
  };

  const appName = UPI_APPS.find((a) => a.id === upiApp)?.name ?? "your UPI app";
  const cBrand = cardBrand(card.number);
  const field = { borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: t.text };
  const chip = (text: string, onPress: () => void) => (
    <Pressable key={text} onPress={onPress} style={{ borderRadius: 999, borderWidth: 1, borderColor: t.line, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ fontSize: 11, fontWeight: "500", color: t.muted }}>{text}</Text>
    </Pressable>
  );
  const primary = (text: string, onPress: () => void, style?: object) => (
    <Pressable onPress={onPress} style={({ pressed }) => [{ borderRadius: 12, backgroundColor: pressed ? brand[700] : brand[600], paddingVertical: 13, paddingHorizontal: 20, alignItems: "center" }, style]}>
      <Text style={{ color: "#fff", fontWeight: "600", fontSize: 15 }}>{text}</Text>
    </Pressable>
  );
  const secondary = (text: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", paddingVertical: 11, paddingHorizontal: 20 }}>
      <Text style={{ fontSize: 14, fontWeight: "500", color: t.text }}>{text}</Text>
    </Pressable>
  );
  const err = error ? <Text style={{ fontSize: 14, color: t.red }}>{error}</Text> : null;
  const tab = (on: boolean, text: string, icon: string, onPress: () => void, small?: boolean) => (
    <Pressable
      key={text}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        setError(null);
        onPress();
      }}
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        borderRadius: small ? 8 : 12,
        paddingVertical: small ? 8 : 11,
        ...(small
          ? { backgroundColor: on ? t.card : "transparent", ...(on ? { shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } } : null) }
          : { borderWidth: 1, borderColor: on ? brand[500] : t.line, backgroundColor: on ? t.brand50 : t.card }),
      }}
    >
      <Icon name={icon as never} size={small ? 14 : 16} color={on ? (small ? t.text : t.green) : t.muted} />
      <Text style={{ fontSize: small ? 12 : 14, fontWeight: "600", color: on ? (small ? t.text : t.green) : t.muted }}>{text}</Text>
    </Pressable>
  );

  return (
    <SlideUp open={open} onClose={() => !busy && onDone(false)} inline>
      <KeyboardAvoidingView behavior={Platform.OS === "android" ? "padding" : undefined} enabled={Platform.OS === "android"}>
      <View style={{ maxHeight: Dimensions.get("window").height * 0.92, backgroundColor: t.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" }}>
        {/* Header: who is being paid, how much, for what. */}
        <View style={{ paddingVertical: 16, paddingLeft: 20, paddingRight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="cpay" cx="100%" cy="0%" rx="120%" ry="140%" fx="100%" fy="0%">
                <Stop offset="0" stopColor="#1d6650" />
                <Stop offset="0.7" stopColor="#061f19" />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#cpay)" />
          </Svg>
          <View style={{ flexShrink: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="shield" size={16} color={brand.gold300} />
              <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>CheckInn Pay</Text>
              <View style={{ borderRadius: 999, backgroundColor: brand.gold400, paddingHorizontal: 8, paddingVertical: 1 }}>
                <Text style={{ fontSize: 10, fontWeight: "700", letterSpacing: 1, color: brand[900] }}>DEMO</Text>
              </View>
            </View>
            <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
              {label}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontSize: 11, letterSpacing: 1, color: "rgba(255,255,255,0.55)" }}>AMOUNT</Text>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, color: "#fff" }}>{inr(amount)}</Text>
          </View>
          {!busy && (
            <Pressable onPress={() => onDone(false)} accessibilityLabel="Cancel payment" hitSlop={8} style={{ position: "absolute", right: 12, top: 12, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" }}>
              <Icon name="x" size={16} color="rgba(255,255,255,0.7)" />
            </Pressable>
          )}
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          {stage === "details" && (
            <View style={{ gap: 16 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {tab(method === "upi", "UPI", "smartphone", () => setMethod("upi"))}
                {tab(method === "card", "Card", "credit-card", () => setMethod("card"))}
              </View>

              {method === "card" ? (
                <View style={{ gap: 10 }}>
                  <View>
                    <TextInput
                      style={[field, { fontFamily: fonts.mono, letterSpacing: 1.5, paddingRight: 90 }]}
                      keyboardType="number-pad"
                      placeholder="Card number"
                      placeholderTextColor={t.muted}
                      value={card.number}
                      onChangeText={(v) => setCard({ ...card, number: formatCardNumber(v) })}
                    />
                    {cBrand && (
                      <View style={{ position: "absolute", right: 10, top: 0, bottom: 0, justifyContent: "center" }}>
                        <View style={{ borderRadius: 4, backgroundColor: t.sand, paddingHorizontal: 8, paddingVertical: 2 }}>
                          <Text style={{ fontSize: 10.5, fontWeight: "600", color: t.ink80 }}>{cBrand}</Text>
                        </View>
                      </View>
                    )}
                  </View>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TextInput
                      style={[field, { flex: 1, fontFamily: fonts.mono }]}
                      keyboardType="number-pad"
                      placeholder="MM / YY"
                      placeholderTextColor={t.muted}
                      value={card.expiry}
                      onChangeText={(v) => setCard({ ...card, expiry: formatExpiry(v) })}
                    />
                    <TextInput
                      style={[field, { flex: 1, fontFamily: fonts.mono }]}
                      keyboardType="number-pad"
                      secureTextEntry
                      placeholder="CVV"
                      placeholderTextColor={t.muted}
                      maxLength={4}
                      value={card.cvv}
                      onChangeText={(v) => setCard({ ...card, cvv: digits(v).slice(0, 4) })}
                    />
                  </View>
                  <TextInput style={field} placeholder="Name on card" placeholderTextColor={t.muted} value={card.name} onChangeText={(v) => setCard({ ...card, name: v.slice(0, 60) })} />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <Text style={{ fontSize: 11, color: t.muted }}>Test cards:</Text>
                    {chip("Pays", () => setCard({ number: TEST.cardSuccess, expiry: "12 / 30", cvv: "123", name: "Test Diner" }))}
                    {chip("Declined", () => setCard({ number: TEST.cardDecline, expiry: "12 / 30", cvv: "123", name: "Test Diner" }))}
                  </View>
                  {err}
                  {primary(`Pay ${inr(amount)}`, continueCard, { marginTop: 4 })}
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  <View style={{ flexDirection: "row", gap: 4, borderRadius: 12, backgroundColor: t.sand, padding: 4 }}>
                    {tab(upiMode === "app", "UPI app", "app-window", () => setUpiMode("app"), true)}
                    {tab(upiMode === "id", "UPI ID", "at-sign", () => setUpiMode("id"), true)}
                  </View>
                  {upiMode === "app" ? (
                    <View style={{ gap: 8 }}>
                      <Text style={{ fontSize: 14, color: t.text }}>
                        Pay <Text style={{ fontWeight: "700" }}>{inr(amount)}</Text> in a UPI app on this phone
                      </Text>
                      {UPI_APPS.map((a) => (
                        <Pressable
                          key={a.id}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setError(null);
                            setUpiApp(a.id);
                            setStage("opening");
                          }}
                          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12, borderWidth: 1, borderColor: pressed ? brand[500] : t.line, backgroundColor: t.card, paddingHorizontal: 14, paddingVertical: 12 })}
                        >
                          <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: t.brand50, alignItems: "center", justifyContent: "center" }}>
                            {a.id === "other" ? <Icon name="smartphone" size={16} color={t.green} /> : <Text style={{ fontSize: 12, fontWeight: "700", color: t.green }}>{a.name.charAt(0)}</Text>}
                          </View>
                          <Text style={{ flex: 1, fontSize: 14, fontWeight: "500", color: t.text }}>{a.name}</Text>
                          <Icon name="chevron-right" size={16} color={t.muted} />
                        </Pressable>
                      ))}
                      <Text style={{ fontSize: 11, color: t.muted }}>Demo: no app really opens; the next screen stands in for it.</Text>
                    </View>
                  ) : (
                    <View style={{ gap: 10 }}>
                      <TextInput
                        style={field}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="email-address"
                        placeholder="UPI ID, e.g. name@okbank"
                        placeholderTextColor={t.muted}
                        value={vpa}
                        onChangeText={(v) => setVpa(v.trim().slice(0, 100))}
                        onSubmitEditing={continueUpi}
                      />
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                        <Text style={{ fontSize: 11, color: t.muted }}>Test IDs:</Text>
                        {chip(TEST.upiSuccess, () => setVpa(TEST.upiSuccess))}
                        {chip(TEST.upiDecline, () => setVpa(TEST.upiDecline))}
                      </View>
                      {err}
                      {primary("Send payment request", continueUpi, { marginTop: 4 })}
                    </View>
                  )}
                </View>
              )}

              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
                <Icon name="lock" size={12} color={t.muted} />
                <Text style={{ fontSize: 11.5, color: t.muted }}>Demo gateway: no real money moves.</Text>
              </View>
            </View>
          )}

          {stage === "otp" && (
            <View style={{ gap: 12 }}>
              <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 2.4, color: t.muted }}>{(cBrand ?? "Card").toUpperCase()} · SECURE CHECK</Text>
              <Text style={{ fontSize: 14, color: t.ink80 }}>
                Your bank sent a one-time password for <Text style={{ fontWeight: "700", color: t.text }}>{inr(amount)}</Text> to CheckInn, card ending {digits(card.number).slice(-4)}.
              </Text>
              <TextInput
                style={[field, { textAlign: "center", fontFamily: fonts.mono, fontSize: 18, letterSpacing: 8 }]}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoFocus
                placeholder="••••••"
                placeholderTextColor={t.muted}
                value={otp}
                onChangeText={(v) => setOtp(digits(v).slice(0, 6))}
              />
              <Text style={{ fontSize: 11.5, color: t.muted }}>
                Demo OTP:{" "}
                <Text onPress={() => setOtp(TEST.otp)} style={{ fontFamily: fonts.mono, fontWeight: "600", color: t.green, textDecorationLine: "underline" }}>
                  {TEST.otp}
                </Text>
              </Text>
              {err}
              <Pressable
                onPress={() => {
                  if (!/^\d{6}$/.test(otp)) return setError("Enter the 6-digit OTP.");
                  setError(null);
                  finish({ method: "card", card: { number: card.number, expiry: card.expiry, cvv: card.cvv, otp } });
                }}
                style={({ pressed }) => ({ borderRadius: 12, backgroundColor: pressed ? brand[700] : brand[600], paddingVertical: 13, paddingHorizontal: 20, alignItems: "center" })}
              >
                <Text style={{ color: "#fff", fontWeight: "600", fontSize: 15 }}>Verify and pay</Text>
              </Pressable>
              <Pressable onPress={() => setStage("details")} style={{ alignItems: "center", paddingVertical: 6 }}>
                <Text style={{ fontSize: 14, color: t.muted }}>Back</Text>
              </Pressable>
            </View>
          )}

          {stage === "approve" && (
            <View style={{ alignItems: "center", gap: 12, paddingVertical: 16 }}>
              <Ping />
              <Text style={{ fontWeight: "600", fontSize: 16, color: t.text, textAlign: "center" }}>{upiApp ? `Complete the payment in ${appName}` : "Approve the request in your UPI app"}</Text>
              <Text style={{ fontSize: 14, color: t.muted, textAlign: "center" }}>
                {upiApp ? (
                  `${inr(amount)} to CheckInn. Come back here when it's done. Waiting… ${Math.max(wait, 0)}s`
                ) : (
                  <>
                    Sent to <Text style={{ fontFamily: fonts.mono, fontWeight: "700", color: t.ink80 }}>{vpa}</Text> for {inr(amount)}. Waiting… {Math.max(wait, 0)}s
                  </>
                )}
              </Text>
              <View style={{ marginTop: 8, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12 }}>
                <Pressable
                  onPress={() => finish(approveBody())}
                  style={({ pressed }) => ({ borderRadius: 12, backgroundColor: pressed ? brand[700] : brand[600], paddingVertical: 13, paddingHorizontal: 20, alignItems: "center" })}
                >
                  <Text style={{ color: "#fff", fontWeight: "600", fontSize: 15 }}>{upiApp ? "I've paid" : "I've approved"}</Text>
                </Pressable>
                {secondary(upiApp ? "Choose another app" : "Change UPI ID", () => setStage("details"))}
              </View>
              {upiApp && (
                <Text onPress={() => finish({ method: "upi", upi: { app: upiApp, simulate: "decline" } })} style={{ fontSize: 11, color: t.muted, textDecorationLine: "underline" }}>
                  Simulate a failed payment
                </Text>
              )}
            </View>
          )}

          {stage === "opening" && (
            <View style={{ alignItems: "center", gap: 12, paddingVertical: 32 }}>
              <Spinner size={36} color={t.green} />
              <Text style={{ fontWeight: "600", fontSize: 16, color: t.text }}>Opening {appName}…</Text>
              <Text style={{ fontSize: 14, color: t.muted, textAlign: "center" }}>Pay {inr(amount)} there, then come back to CheckInn.</Text>
            </View>
          )}

          {stage === "processing" && (
            <View style={{ alignItems: "center", gap: 12, paddingVertical: 32 }}>
              <Spinner size={36} color={t.green} />
              <Text style={{ fontSize: 14, color: t.muted, textAlign: "center" }}>Processing your payment… don&apos;t close this window.</Text>
            </View>
          )}

          {stage === "success" && (
            <View style={{ alignItems: "center", gap: 12, paddingVertical: 32 }}>
              <SuccessTick />
              <Text style={{ fontWeight: "600", fontSize: 16, color: t.text }}>Payment successful</Text>
              <Text style={{ fontSize: 14, color: t.muted, textAlign: "center" }}>
                {inr(amount)} paid to CheckInn · {success}
              </Text>
            </View>
          )}

          {stage === "declined" && (
            <View style={{ alignItems: "center", gap: 12, paddingVertical: 24 }}>
              <Icon name="circle-x" size={44} color="#dc2626" />
              <Text style={{ fontWeight: "600", fontSize: 16, color: t.text }}>Payment failed</Text>
              <Text style={{ maxWidth: 300, fontSize: 14, color: t.muted, textAlign: "center" }}>{error}</Text>
              <View style={{ marginTop: 8, flexDirection: "row", gap: 12 }}>
                {primary("Try again", () => {
                  setError(null);
                  setStage("details");
                })}
                {secondary("Close", () => onDone(false))}
              </View>
            </View>
          )}
        </ScrollView>
      </View>
      </KeyboardAvoidingView>
    </SlideUp>
  );
}

/** The phone icon with a ring pulsing out of it (animate-ping), while the UPI app is "approving". */
function Ping() {
  const t = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withRepeat(withTiming(1, { duration: 1000, easing: Easing.bezier(0, 0, 0.2, 1) }), -1));
  }, [p]);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - p.value, transform: [{ scale: 1 + p.value }] }));
  return (
    <View style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 32, backgroundColor: "rgba(29,102,80,0.2)" }, ring]} />
      <Icon name="smartphone" size={32} color={t.green} />
    </View>
  );
}

/** The green tick that pops in on success (cpay-success). */
function SuccessTick() {
  const s = useSharedValue(0.4);
  useEffect(() => {
    s.set(withSpring(1, { damping: 9, stiffness: 220 }));
  }, [s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: Math.min(1, s.value * 1.6) }));
  return (
    <Animated.View style={[{ width: 56, height: 56, borderRadius: 28, backgroundColor: brand[500], alignItems: "center", justifyContent: "center" }, style]}>
      <Icon name="check" size={28} color="#fff" />
    </Animated.View>
  );
}
