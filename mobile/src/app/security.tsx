import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import QRCode from "qrcode";
import { api, ApiError } from "../lib/api";
import { brand, fonts, shadow, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { useFx } from "../components/Fx";
import { Icon } from "../components/Icon";
import { BackButton, enter, GreenHero } from "../components/Page";
import { Press, SignInPrompt, Spinner } from "../components/ui";

/*
 * Profile → Two-step sign-in, as on the website: the email code every new device gets, and the optional authenticator
 * app (turn on with a QR code or the key, backup codes, new codes, turn off).
 */

type Status = { on: boolean; backupLeft: number };
type Setup = { setup: string; url: string; key: string };

const message = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach CheckInn. Check your connection and try again.");

export default function SecurityScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const fx = useFx();
  const { token } = useSession();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [starting, setStarting] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [panel, setPanel] = useState<"off" | "codes" | null>(null);
  const [noApp, setNoApp] = useState(false);

  const fetchStatus = useCallback(
    () =>
      token
        ? api<Status>("/api/app/security", { token }).then(
            (s) => ({ status: s, error: null }),
            (e) => ({ status: null, error: message(e) }),
          )
        : Promise.resolve({ status: null, error: null }),
    [token],
  );
  const show = (r: { status: Status | null; error: string | null }) => {
    if (r.status) setStatus(r.status);
    setError(r.error);
  };
  const load = useCallback(async () => show(await fetchStatus()), [fetchStatus]);
  useEffect(() => {
    let live = true;
    fetchStatus().then((r) => live && show(r));
    return () => {
      live = false;
    };
  }, [fetchStatus]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      setSetup(await api<Setup>("/api/app/security", { token, method: "POST", body: { action: "start" } }));
    } catch (e) {
      setError(message(e));
    } finally {
      setStarting(false);
    }
  };

  /** Each code step answers null when it worked, or the message to show under the boxes. */
  const confirm = async (code: string) => {
    try {
      const r = await api<{ backupCodes: string[] }>("/api/app/security", { token, method: "POST", body: { action: "confirm", setup: setup!.setup, code } });
      setSetup(null);
      setCodes(r.backupCodes);
      return null;
    } catch (e) {
      if (e instanceof ApiError && /timed out/.test(e.message)) setSetup(null);
      return message(e);
    }
  };
  const act = async (code: string) => {
    const action = panel!;
    try {
      const r = await api<{ backupCodes?: string[]; success?: string }>("/api/app/security", { token, method: "POST", body: { action, code } });
      setPanel(null);
      if (r.backupCodes) setCodes(r.backupCodes);
      else {
        fx.toast("Authenticator app turned off");
        await load();
      }
      return null;
    } catch (e) {
      return message(e);
    }
  };

  const on = status?.on ?? false;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === "android" ? "padding" : undefined} enabled={Platform.OS === "android"}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <GreenHero top={insets.top} icon="shield-check" eyebrow="Your account" title="Two-step" italic="sign-in" text="Keeps your account safe even if someone gets your password." />

        {!token ? (
          <SignInPrompt title="Sign in to manage two-step sign-in" text="It keeps your CheckInn account safe on new devices." />
        ) : (
          <View style={{ paddingHorizontal: 16, marginTop: 20, gap: 14 }}>
            {!status && !error && (
              <View style={{ height: 200, borderRadius: 20, backgroundColor: t.card, alignItems: "center", justifyContent: "center" }}>
                <Spinner size={22} color={t.green} />
              </View>
            )}
            {error && (
              <Animated.View entering={FadeIn.duration(200)} style={{ borderRadius: 12, backgroundColor: t.redBg, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text style={{ color: t.red, fontSize: 14 }}>{error}</Text>
                {!status && (
                  <Text onPress={load} style={{ marginTop: 6, color: t.red, fontSize: 14, fontWeight: "700" }}>
                    Try again
                  </Text>
                )}
              </Animated.View>
            )}

            {codes ? (
              <Animated.View entering={FadeInDown.duration(400)} style={[card(t), shadow.sm]}>
                <BackupCodes
                  codes={codes}
                  onDone={async () => {
                    setCodes(null);
                    await load();
                  }}
                />
              </Animated.View>
            ) : (
              status && (
                <>
                  <Animated.View entering={enter(0)} style={[card(t), { flexDirection: "row", gap: 14 }]}>
                    <Badge icon="mail-check" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: t.text }}>Email code on new devices</Text>
                      <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: t.muted }}>
                        {on
                          ? "Replaced by your authenticator app while it's on."
                          : "On for everyone. The first time you sign in on a new phone or browser, we email you a code. That device is then remembered for 30 days."}
                      </Text>
                    </View>
                  </Animated.View>

                  <Animated.View entering={enter(1)} style={[card(t), shadow.sm]}>
                    <View style={{ flexDirection: "row", gap: 14 }}>
                      <Badge icon={on ? "shield-check" : "smartphone"} solid={on} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <Text style={{ fontSize: 16, fontWeight: "600", color: t.text }}>Authenticator app</Text>
                          <View style={{ borderRadius: 999, backgroundColor: on ? t.brand50 : t.sand, paddingHorizontal: 8, paddingVertical: 2 }}>
                            <Text style={{ fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: on ? t.green : t.muted }}>{on ? "ON" : "OPTIONAL"}</Text>
                          </View>
                        </View>
                        <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: t.muted }}>
                          {on
                            ? `New devices ask for a code from your app instead of an email. ${status.backupLeft} backup code${status.backupLeft === 1 ? "" : "s"} left.`
                            : "Stronger than email: new devices need a code from an app on your phone, like Google Authenticator, Microsoft Authenticator or Authy."}
                        </Text>
                      </View>
                    </View>

                    {!on && !setup && (
                      <Press
                        onPress={start}
                        disabled={starting}
                        style={{ marginTop: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, backgroundColor: brand[600], paddingVertical: 14, opacity: starting ? 0.7 : 1 }}
                      >
                        {starting && <Spinner size={16} color="#fff" />}
                        <Text style={{ fontSize: 16, fontWeight: "600", color: "#fff" }}>Turn on authenticator app</Text>
                      </Press>
                    )}

                    {setup && (
                      <Animated.View entering={FadeInDown.duration(350)} style={{ marginTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingTop: 18 }}>
                        <Step n={1}>
                          On this iPhone, tap <Text style={{ fontWeight: "700", color: t.text }}>Add to authenticator app</Text>. On another phone, scan the QR code in its authenticator app.
                        </Step>
                        <Press
                          onPress={() => Linking.openURL(setup.url).catch(() => setNoApp(true))}
                          style={{ marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: brand[600], paddingVertical: 12 }}
                        >
                          <Icon name="external-link" size={16} color={t.green} />
                          <Text style={{ fontSize: 15, fontWeight: "600", color: t.green }}>Add to authenticator app</Text>
                        </Press>
                        {noApp && <Text style={{ marginTop: 6, fontSize: 12, color: t.red }}>No authenticator app opened. Install one, or add the key below by hand.</Text>}
                        <Qr text={setup.url} />
                        <Text style={{ textAlign: "center", fontSize: 12, color: t.muted }}>Or add this key in the app by hand:</Text>
                        <Copyable text={setup.key} copyText={setup.key.replace(/\s/g, "")} />
                        <View style={{ marginTop: 18 }}>
                          <Step n={2}>Enter the 6-digit code the app shows for CheckInn.</Step>
                        </View>
                        <View style={{ marginTop: 12 }}>
                          <CodeEntry submit="Turn on" onSubmit={confirm} />
                        </View>
                        <Text onPress={() => setSetup(null)} style={{ marginTop: 14, textAlign: "center", fontSize: 14, fontWeight: "600", color: t.muted }}>
                          Cancel
                        </Text>
                      </Animated.View>
                    )}

                    {on && (
                      <View style={{ marginTop: 18, flexDirection: "row", gap: 8 }}>
                        <Toggle on={panel === "codes"} onPress={() => setPanel(panel === "codes" ? null : "codes")} icon="key-round" label="New backup codes" />
                        <Toggle on={panel === "off"} onPress={() => setPanel(panel === "off" ? null : "off")} label="Turn off" danger />
                      </View>
                    )}
                    {on && panel && (
                      <Animated.View key={panel} entering={FadeInDown.duration(300)} style={{ marginTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingTop: 18 }}>
                        <Text style={{ marginBottom: 12, fontSize: 14, lineHeight: 20, color: t.muted }}>
                          {panel === "off" ? "To turn it off, enter a code from your app (or a backup code)." : "Enter a code from your app. Your old backup codes will stop working."}
                        </Text>
                        <CodeEntry submit={panel === "off" ? "Turn off authenticator" : "Make new codes"} allowBackup danger={panel === "off"} onSubmit={act} />
                      </Animated.View>
                    )}
                  </Animated.View>
                </>
              )
            )}
          </View>
        )}
      </ScrollView>
      <BackButton top={insets.top} />
    </KeyboardAvoidingView>
  );
}

const card = (t: ReturnType<typeof useTheme>) => ({ borderRadius: 20, backgroundColor: t.card, padding: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair });

function Badge({ icon, solid }: { icon: "mail-check" | "shield-check" | "smartphone"; solid?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: solid ? brand[600] : t.brand50, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={20} color={solid ? "#fff" : t.green} />
    </View>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.brand50, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 12, fontWeight: "700", color: t.green }}>{n}</Text>
      </View>
      <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: t.muted }}>{children}</Text>
    </View>
  );
}

function Toggle({ on, onPress, label, icon, danger }: { on: boolean; onPress: () => void; label: string; icon?: "key-round"; danger?: boolean }) {
  const t = useTheme();
  return (
    <Press
      onPress={onPress}
      scale={0.97}
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        borderRadius: 12,
        borderWidth: 1,
        paddingVertical: 11,
        borderColor: on ? (danger ? t.red : t.green500) : t.line,
        backgroundColor: on ? (danger ? t.redBg : t.brand50) : "transparent",
      }}
    >
      {icon && <Icon name={icon} size={16} color={t.text} />}
      <Text style={{ fontSize: 14, fontWeight: "600", color: danger ? t.red : t.text }}>{label}</Text>
    </Press>
  );
}

/** The otpauth link as a QR code, for scanning with another phone. */
function Qr({ text }: { text: string }) {
  const qr = useMemo(() => {
    try {
      const q = QRCode.create(text, { errorCorrectionLevel: "M" });
      const n = q.modules.size;
      let d = "";
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
      return { n, d };
    } catch {
      return null;
    }
  }, [text]);
  if (!qr) return null;
  return (
    <View style={{ marginVertical: 16, alignSelf: "center", borderRadius: 16, backgroundColor: "#fff", padding: 12, borderWidth: 1, borderColor: "rgba(0,0,0,0.08)" }}>
      <Svg width={168} height={168} viewBox={`-1 -1 ${qr.n + 2} ${qr.n + 2}`}>
        <Path d={qr.d} fill={brand[900]} />
      </Svg>
    </View>
  );
}

function Copyable({ text, copyText }: { text: string; copyText: string }) {
  const t = useTheme();
  const [copied, setCopied] = useState(false);
  return (
    <Pressable
      onPress={async () => {
        await Clipboard.setStringAsync(copyText).catch(() => {});
        Haptics.selectionAsync().catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
      style={{ marginTop: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
    >
      <Text selectable style={{ fontFamily: fonts.mono, fontSize: 14, fontWeight: "700", letterSpacing: 1, color: t.text, textAlign: "center", flexShrink: 1 }}>
        {text}
      </Text>
      <Icon name={copied ? "check" : "copy"} size={15} color={t.green} />
    </Pressable>
  );
}

/**
 * Six boxes for the code from the app (it sends itself once all six are typed), or a field for a backup code when
 * `allowBackup` is on and they switch to it. A wrong code shakes the boxes and clears them for the next try.
 */
function CodeEntry({ submit, onSubmit, allowBackup, danger }: { submit: string; onSubmit: (code: string) => Promise<string | null>; allowBackup?: boolean; danger?: boolean }) {
  const t = useTheme();
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const shake = useSharedValue(0);
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const send = async (value: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const err = await onSubmit(value.trim());
    setBusy(false);
    if (!err) return;
    setError(err);
    setCode("");
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    shake.set(withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 70 }), withTiming(-6, { duration: 60 }), withTiming(6, { duration: 60 }), withTiming(0, { duration: 50 })));
    setTimeout(() => input.current?.focus(), 100);
  };

  const ready = backup ? code.trim().length >= 8 : code.length === 6;
  return (
    <View>
      {backup ? (
        <TextInput
          ref={input}
          value={code}
          onChangeText={(v) => setCode(v.slice(0, 12))}
          autoFocus
          editable={!busy}
          placeholder="k7m2-x9qp"
          placeholderTextColor={t.muted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => ready && send(code)}
          style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingVertical: 13, fontFamily: fonts.mono, fontSize: 20, letterSpacing: 2, textAlign: "center", color: t.text }}
        />
      ) : (
        <Animated.View style={shaking}>
          <Pressable onPress={() => input.current?.focus()} style={{ flexDirection: "row", gap: 8 }} accessibilityLabel="Code from your authenticator app">
            {Array.from({ length: 6 }, (_, k) => {
              const ch = code[k] ?? "";
              const active = focused && (k === code.length || (k === 5 && code.length === 6));
              return (
                <View
                  key={k}
                  style={{
                    flex: 1,
                    height: 54,
                    borderRadius: 12,
                    borderWidth: active || error ? 2 : 1,
                    borderColor: error ? t.red : active ? t.green500 : t.line,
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
            onChangeText={(v) => {
              const d = v.replace(/\D/g, "").slice(0, 6);
              setCode(d);
              if (error) setError(null);
              if (d.length === 6) send(d);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus
            editable={!busy}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            caretHidden
            style={{ position: "absolute", left: 0, right: 0, top: 0, height: 54, opacity: 0.02, color: "transparent" }}
          />
        </Animated.View>
      )}

      {error && (
        <Animated.View entering={FadeIn.duration(200)} style={{ marginTop: 10, borderRadius: 10, backgroundColor: t.redBg, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text style={{ color: t.red, fontSize: 14 }}>{error}</Text>
        </Animated.View>
      )}

      <Press
        onPress={() => send(code)}
        disabled={busy || !ready}
        style={{
          marginTop: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          borderRadius: 12,
          backgroundColor: danger ? "#b42318" : brand[600],
          paddingVertical: 14,
          opacity: busy || !ready ? 0.6 : 1,
        }}
      >
        {busy && <Spinner size={16} color="#fff" />}
        <Text style={{ fontSize: 16, fontWeight: "600", color: "#fff" }}>{busy ? "Checking…" : submit}</Text>
      </Press>
      {allowBackup && (
        <Text
          onPress={() => {
            setBackup((b) => !b);
            setCode("");
            setError(null);
          }}
          style={{ marginTop: 12, textAlign: "center", fontSize: 14, fontWeight: "600", color: t.green }}
        >
          {backup ? "Use a code from the app" : "Use a backup code instead"}
        </Text>
      )}
    </View>
  );
}

/** Shown once, after turning it on or making new codes: each code signs in once. */
function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTheme();
  const [copied, setCopied] = useState(false);
  const text = `CheckInn backup codes\nEach code works once, if you can't use your authenticator app.\n\n${codes.join("\n")}\n`;
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon name="circle-check" size={26} color={t.green} />
        <Text style={{ fontFamily: fonts.display, fontSize: 21, color: t.text }}>Your backup codes</Text>
      </View>
      <View style={{ marginTop: 12, borderRadius: 12, backgroundColor: t.goldTint, paddingHorizontal: 14, paddingVertical: 11 }}>
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.text }}>
          <Text style={{ fontWeight: "700" }}>Save these somewhere safe.</Text> If you lose your phone, each one lets you sign in once. They won&apos;t be shown again.
        </Text>
      </View>
      <View style={{ marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 8, borderRadius: 16, backgroundColor: t.sand, padding: 12 }}>
        {codes.map((c, i) => (
          <Animated.View key={c} entering={FadeInDown.duration(300).delay(i * 50)} style={{ width: "48%", flexGrow: 1, borderRadius: 10, backgroundColor: t.card, paddingVertical: 9 }}>
            <Text selectable style={{ textAlign: "center", fontFamily: fonts.mono, fontSize: 15, fontWeight: "700", letterSpacing: 1.5, color: t.text }}>
              {c}
            </Text>
          </Animated.View>
        ))}
      </View>
      <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
        <Press
          onPress={async () => {
            await Clipboard.setStringAsync(text).catch(() => {});
            Haptics.selectionAsync().catch(() => {});
            setCopied(true);
          }}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingVertical: 11 }}
        >
          <Icon name={copied ? "check" : "copy"} size={16} color={copied ? t.green : t.text} />
          <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>{copied ? "Copied" : "Copy"}</Text>
        </Press>
        <Press
          onPress={() => Share.share({ message: text }).catch(() => {})}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingVertical: 11 }}
        >
          <Icon name="share" size={16} color={t.text} />
          <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>Save or share</Text>
        </Press>
      </View>
      <Press onPress={onDone} style={{ marginTop: 16, alignItems: "center", borderRadius: 12, backgroundColor: brand[600], paddingVertical: 14 }}>
        <Text style={{ fontSize: 16, fontWeight: "600", color: "#fff" }}>I&apos;ve saved them</Text>
      </Press>
    </View>
  );
}
