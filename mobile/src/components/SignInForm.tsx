import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from "react-native";
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { Image } from "expo-image";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { api, ApiError, img } from "../lib/api";
import { brand, fonts, shadow, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { Icon } from "./Icon";
import { Press, Segmented, Spinner } from "./ui";

/*
 * Sign in and sign up, as on the website's phone layout: the photo band with its line, then "Welcome back" or "Join
 * CheckInn", Continue with Google, and the email form. A right password leads on to the code (emailed, or from an
 * authenticator app), as on a new device on the website.
 *
 * Shown in two places: in the Profile tab when signed out (inline), and as a sheet when something else needs you signed
 * in first, such as booking a table (sheet).
 */

type Mode = "login" | "signup";
type TInput = React.ComponentRef<typeof TextInput>;
type Step = { kind: "form" } | { kind: "email"; ticket: string; to: string; sendFailed?: boolean } | { kind: "totp"; ticket: string };
type Reply = { token?: string; step?: "email" | "totp"; ticket?: string; to?: string; sendFailed?: boolean };

const PHOTOS: Record<Mode, string> = {
  login: "https://images.unsplash.com/photo-1550966871-3ed3cdb5ed0c?auto=format&fit=crop&q=80",
  signup: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&q=80",
};
const COPY: Record<Mode, { title: string; subtitle: string; line: [string, string] }> = {
  login: { title: "Welcome back", subtitle: "Sign in to manage your bookings and club perks.", line: ["Every great evening ", "starts with a table."] },
  signup: { title: "Join CheckInn", subtitle: "Free to join. Book faster and keep all your reservations in one place.", line: ["Your table is waiting. ", "Join the club."] },
};
const RESEND_S = 60;

const enter = (i: number) => FadeInDown.duration(420).delay(80 + i * 60);

export function SignInForm({ sheet, top = 0, bottom = 40 }: { sheet?: boolean; top?: number; bottom?: number }) {
  const t = useTheme();
  const { googleToken, finishSignIn, endSignIn } = useSession();
  const [mode, setMode] = useState<Mode>("login");
  const [step, setStep] = useState<Step>({ kind: "form" });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"form" | "google" | "code" | "resend" | null>(null);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);

  // The sheet closed without signing in (✕ or swiped down): tell whoever asked.
  useEffect(() => (sheet ? () => endSignIn() : undefined), [sheet, endSignIn]);

  // "Resend code in 42s"
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const fail = (msg: string) => {
    setError(msg);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    shake.set(withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 70 }), withTiming(-5, { duration: 60 }), withTiming(0, { duration: 60 })));
  };

  const signedIn = async (token: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (!(await finishSignIn(token, !!sheet))) {
      setBusy(null);
      fail("Couldn't sign you in. Please try again.");
    }
  };

  const next = async (r: Reply) => {
    if (r.token) return signedIn(r.token);
    setBusy(null);
    setCode("");
    if (r.step === "email" && r.ticket) {
      setStep({ kind: "email", ticket: r.ticket, to: r.to ?? "your email", sendFailed: r.sendFailed });
      setWait(RESEND_S);
    } else if (r.step === "totp" && r.ticket) setStep({ kind: "totp", ticket: r.ticket });
  };

  const submit = async () => {
    if (busy) return;
    setError("");
    if (!email.trim() || !password || (mode === "signup" && !name.trim())) return fail("Please fill in the fields above.");
    setBusy("form");
    try {
      await next(await api<Reply>("/api/app/auth/password", { method: "POST", body: { mode, name, email, phone, password } }));
    } catch (e) {
      setBusy(null);
      fail(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    }
  };

  const google = async () => {
    if (busy) return;
    setError("");
    setBusy("google");
    const token = await googleToken().catch(() => null);
    if (token) await signedIn(token);
    else setBusy(null);
  };

  const check = async (value: string) => {
    if (step.kind === "form" || busy) return;
    setError("");
    setBusy("code");
    try {
      await next(await api<Reply>("/api/app/auth/code", { method: "POST", body: { ticket: step.ticket, code: value } }));
    } catch (e) {
      setBusy(null);
      setCode("");
      if (e instanceof ApiError && e.status === 401) setStep({ kind: "form" });
      fail(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    }
  };

  const resend = async () => {
    if (step.kind !== "email" || busy || wait > 0) return;
    setError("");
    setBusy("resend");
    try {
      await next(await api<Reply>("/api/app/auth/resend", { method: "POST", body: { ticket: step.ticket } }));
    } catch (e) {
      setBusy(null);
      if (e instanceof ApiError && e.status === 401) setStep({ kind: "form" });
      fail(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    }
  };

  const nameRef = useRef<TInput>(null);
  const emailRef = useRef<TInput>(null);
  const phoneRef = useRef<TInput>(null);
  const passRef = useRef<TInput>(null);

  const field = (props: TextInputProps & { inputRef: React.RefObject<TInput | null> }) => {
    const { inputRef, ...rest } = props;
    return (
      <TextInput
        ref={inputRef}
        placeholderTextColor={t.muted}
        editable={!busy}
        style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, color: t.text }}
        {...rest}
      />
    );
  };

  const errorBox = error ? (
    <Animated.View entering={FadeIn.duration(200)} accessibilityRole="alert" style={{ borderRadius: 10, backgroundColor: t.redBg, paddingHorizontal: 14, paddingVertical: 9 }}>
      <Text style={{ color: t.red, fontSize: 14 }}>{error}</Text>
    </Animated.View>
  ) : null;

  const signup = mode === "signup";
  let i = 3;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === "android" ? "padding" : undefined} enabled={Platform.OS === "android"}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ paddingTop: top, paddingBottom: bottom }}
        bounces={false}
      >
        <Band mode={mode} />
        <Animated.View style={[{ marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: t.bg, paddingHorizontal: 20, paddingTop: 26 }, shakeStyle]}>
          {step.kind === "form" ? (
            <View key={mode}>
              <Animated.Text entering={enter(0)} style={{ fontFamily: fonts.display, fontSize: 30, color: t.text }}>
                {COPY[mode].title}
              </Animated.Text>
              <Animated.Text entering={enter(1)} style={{ marginTop: 4, fontSize: 15, color: t.muted }}>
                {COPY[mode].subtitle}
              </Animated.Text>
              <Animated.View entering={enter(2)} style={{ marginTop: 20 }}>
                <Segmented
                  ios
                  items={[
                    { id: "login", label: "Sign in" },
                    { id: "signup", label: "Create account" },
                  ]}
                  value={mode}
                  onChange={(m) => {
                    setError("");
                    setMode(m);
                  }}
                />
              </Animated.View>
              <Animated.View entering={enter(i++)} style={{ marginTop: 20 }}>
                <Press
                  onPress={google}
                  disabled={busy !== null}
                  label="Continue with Google"
                  style={[
                    { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, borderRadius: 12, borderWidth: 1, borderColor: t.dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", backgroundColor: t.card, paddingVertical: 13 },
                    shadow.sm,
                  ]}
                >
                  {busy === "google" ? <Spinner size={18} color={t.text} /> : <GoogleG />}
                  <Text style={{ fontSize: 16, fontWeight: "600", color: t.text }}>Continue with Google</Text>
                </Press>
              </Animated.View>
              <Animated.View entering={enter(i++)} style={{ marginVertical: 20, flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
                <Text style={{ fontSize: 11, letterSpacing: 1.6, color: t.muted }}>OR {signup ? "SIGN UP" : "SIGN IN"} WITH EMAIL</Text>
                <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
              </Animated.View>
              <View style={{ gap: 14 }}>
                {signup && (
                  <Animated.View entering={enter(i++)}>
                    {field({ inputRef: nameRef, value: name, onChangeText: setName, placeholder: "Full name", autoComplete: "name", textContentType: "name", returnKeyType: "next", onSubmitEditing: () => emailRef.current?.focus(), submitBehavior: "submit" })}
                  </Animated.View>
                )}
                <Animated.View entering={enter(i++)}>
                  {field({
                    inputRef: emailRef,
                    value: email,
                    onChangeText: setEmail,
                    placeholder: "Email address",
                    autoComplete: "email",
                    textContentType: signup ? "emailAddress" : "username",
                    keyboardType: "email-address",
                    autoCapitalize: "none",
                    autoCorrect: false,
                    returnKeyType: "next",
                    onSubmitEditing: () => (signup ? phoneRef : passRef).current?.focus(),
                    submitBehavior: "submit",
                  })}
                </Animated.View>
                {signup && (
                  <Animated.View entering={enter(i++)}>
                    {field({ inputRef: phoneRef, value: phone, onChangeText: setPhone, placeholder: "Mobile number (optional)", autoComplete: "tel", textContentType: "telephoneNumber", keyboardType: "phone-pad", returnKeyType: "next" })}
                  </Animated.View>
                )}
                <Animated.View entering={enter(i++)}>
                  {field({
                    inputRef: passRef,
                    value: password,
                    onChangeText: setPassword,
                    placeholder: signup ? "Create a password (min 8 characters)" : "Password",
                    secureTextEntry: true,
                    autoComplete: signup ? "new-password" : "current-password",
                    textContentType: signup ? "newPassword" : "password",
                    returnKeyType: "go",
                    onSubmitEditing: submit,
                  })}
                </Animated.View>
                {errorBox}
                <Animated.View entering={enter(i++)}>
                  <Press
                    onPress={submit}
                    disabled={busy !== null}
                    style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, backgroundColor: brand[600], paddingVertical: 14, opacity: busy === "form" ? 0.7 : 1 }}
                  >
                    {busy === "form" && <Spinner size={16} color="#fff" />}
                    <Text style={{ color: "#fff", fontSize: 16, fontWeight: "600" }}>{signup ? "Create account" : "Sign in"}</Text>
                  </Press>
                </Animated.View>
                <Animated.Text entering={enter(i++)} style={{ textAlign: "center", fontSize: 14, color: t.muted }}>
                  {signup ? "Already a member? " : "New to CheckInn? "}
                  <Text
                    onPress={() => {
                      setError("");
                      setMode(signup ? "login" : "signup");
                    }}
                    style={{ fontWeight: "600", color: t.green }}
                  >
                    {signup ? "Sign in" : "Create an account"}
                  </Text>
                </Animated.Text>
              </View>
            </View>
          ) : (
            <CodeStep
              key={step.ticket}
              step={step}
              code={code}
              setCode={(v) => {
                setCode(v);
                if (step.kind === "email" && v.length === 6) check(v);
              }}
              onVerify={() => check(code)}
              busy={busy}
              wait={wait}
              onResend={resend}
              onBack={() => {
                setError("");
                setStep({ kind: "form" });
              }}
              errorBox={errorBox}
            />
          )}
        </Animated.View>
      </ScrollView>
      {sheet && (
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={{ position: "absolute", top: 14, right: 14, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" }}
        >
          <Icon name="x" size={18} color="#fff" />
        </Pressable>
      )}
    </KeyboardAvoidingView>
  );
}

/** The photo band with its line, crossfading between sign in and sign up. */
function Band({ mode }: { mode: Mode }) {
  return (
    <View style={{ height: 230, backgroundColor: "#121614", overflow: "hidden" }}>
      {(["login", "signup"] as const).map((m) => (
        <BandPhoto key={m} uri={PHOTOS[m]} on={m === mode} />
      ))}
      <Svg style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} width="100%" height="100%">
        <Defs>
          <LinearGradient id="band" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={brand[900]} stopOpacity="1" />
            <Stop offset="0.5" stopColor={brand[900]} stopOpacity="0.3" />
            <Stop offset="1" stopColor={brand[900]} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#band)" />
      </Svg>
      <Animated.Text key={mode} entering={FadeInDown.duration(500)} style={{ position: "absolute", left: 20, right: 20, bottom: 44, fontFamily: fonts.display, fontSize: 25, lineHeight: 31, color: "#fff" }}>
        {COPY[mode].line[0]}
        <Text style={{ fontFamily: fonts.displayItalic, color: brand.gold300 }}>{COPY[mode].line[1]}</Text>
      </Animated.Text>
    </View>
  );
}

function BandPhoto({ uri, on }: { uri: string; on: boolean }) {
  const o = useSharedValue(on ? 0.6 : 0);
  useEffect(() => {
    o.set(withTiming(on ? 0.6 : 0, { duration: 700 }));
  }, [on, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, a]}>
      <Image source={{ uri: img(uri, 430) }} style={{ flex: 1 }} contentFit="cover" transition={300} />
    </Animated.View>
  );
}

/** The second step: six boxes for the emailed code, or a field for the authenticator (or backup) code. */
function CodeStep({
  step,
  code,
  setCode,
  onVerify,
  busy,
  wait,
  onResend,
  onBack,
  errorBox,
}: {
  step: Exclude<Step, { kind: "form" }>;
  code: string;
  setCode: (v: string) => void;
  onVerify: () => void;
  busy: string | null;
  wait: number;
  onResend: () => void;
  onBack: () => void;
  errorBox: React.ReactNode;
}) {
  const t = useTheme();
  const email = step.kind === "email";
  const input = useRef<TInput>(null);
  const [focused, setFocused] = useState(true);
  return (
    <View>
      <Animated.View entering={enter(0)} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.brand50, alignItems: "center", justifyContent: "center" }}>
        <Icon name={email ? "at-sign" : "shield"} size={26} color={t.green} />
      </Animated.View>
      <Animated.Text entering={enter(1)} style={{ marginTop: 16, fontFamily: fonts.display, fontSize: 28, color: t.text }}>
        {email ? "Check your email" : "Enter your code"}
      </Animated.Text>
      <Animated.Text entering={enter(2)} style={{ marginTop: 6, fontSize: 15, lineHeight: 21, color: t.muted }}>
        {email ? (
          step.sendFailed ? (
            "We couldn't send the email just now. Tap Resend code to try again."
          ) : (
            <>
              We sent a 6-digit code to <Text style={{ fontWeight: "600", color: t.text }}>{step.to}</Text>. It works for 10 minutes.
            </>
          )
        ) : (
          "Open your authenticator app and type the 6-digit code for CheckInn, or one of your backup codes."
        )}
      </Animated.Text>

      {email ? (
        <Animated.View entering={enter(3)} style={{ marginTop: 22 }}>
          <Pressable onPress={() => input.current?.focus()} style={{ flexDirection: "row", gap: 8 }} accessibilityLabel="Code from the email">
            {Array.from({ length: 6 }, (_, k) => {
              const ch = code[k] ?? "";
              const active = focused && (k === code.length || (k === 5 && code.length === 6));
              return (
                <View
                  key={k}
                  style={{
                    flex: 1,
                    height: 56,
                    borderRadius: 12,
                    borderWidth: active ? 2 : 1,
                    borderColor: active ? t.green500 : t.line,
                    backgroundColor: t.card,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {ch ? (
                    <Animated.Text entering={FadeInDown.duration(160)} style={{ fontSize: 24, fontWeight: "600", color: t.text }}>
                      {ch}
                    </Animated.Text>
                  ) : null}
                </View>
              );
            })}
          </Pressable>
          <TextInput
            ref={input}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus
            editable={busy === null}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            caretHidden
            style={{ position: "absolute", left: 0, right: 0, top: 0, height: 56, opacity: 0.02, color: "transparent" }}
          />
        </Animated.View>
      ) : (
        <Animated.View entering={enter(3)} style={{ marginTop: 22 }}>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(v.slice(0, 12))}
            autoFocus
            editable={busy === null}
            placeholder="123 456"
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            returnKeyType="go"
            onSubmitEditing={onVerify}
            style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingVertical: 14, fontSize: 24, letterSpacing: 4, textAlign: "center", color: t.text }}
          />
        </Animated.View>
      )}

      <View style={{ marginTop: 16, gap: 14 }}>
        {errorBox}
        <Animated.View entering={enter(4)}>
          <Press
            onPress={onVerify}
            disabled={busy !== null || code.length < 6}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, backgroundColor: brand[600], paddingVertical: 14, opacity: busy !== null || code.length < 6 ? 0.6 : 1 }}
          >
            {busy === "code" && <Spinner size={16} color="#fff" />}
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "600" }}>{busy === "code" ? "Checking…" : "Verify and sign in"}</Text>
          </Press>
        </Animated.View>
        <Animated.View entering={enter(5)} style={{ flexDirection: "row", justifyContent: email ? "space-between" : "center" }}>
          <Text onPress={onBack} style={{ fontSize: 14, fontWeight: "600", color: t.muted, paddingVertical: 6 }}>
            Use a different account
          </Text>
          {email && (
            <Text onPress={onResend} style={{ fontSize: 14, fontWeight: "600", color: wait > 0 || busy ? t.muted : t.green, paddingVertical: 6 }}>
              {busy === "resend" ? "Sending…" : wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
            </Text>
          )}
        </Animated.View>
      </View>
    </View>
  );
}

/** Google's "G". */
function GoogleG() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}
