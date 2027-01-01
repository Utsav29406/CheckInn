import { useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { api, ApiError } from "../lib/api";
import { brand, fonts, shadow, useTheme } from "../lib/theme";
import { Icon, type IconName } from "../components/Icon";
import { BackButton, enter, GreenHero } from "../components/Page";
import { Press, Spinner } from "../components/ui";

/*
 * Partner with us, as on the website's /partner: why list with CheckInn, and the listing form. The listing waits in
 * Admin → Listings and only goes live once an admin approves it.
 */

const BENEFITS: { icon: IconName; title: string; text: string }[] = [
  { icon: "users", title: "Reach premium diners", text: "Get discovered by thousands of food lovers and club members in your city." },
  { icon: "trending-up", title: "Fill quiet slots", text: "Use targeted offers to drive footfall on weekdays and off-peak hours." },
  { icon: "layout-dashboard", title: "Zero-hassle bookings", text: "Instant confirmations with capacity control, no more phone tag." },
];

/** The photo limit on the website is 1.5 MB. */
const MAX_PHOTO = 1_500_000;

type Form = {
  name: string;
  city: string;
  area: string;
  address: string;
  location: string;
  cuisines: string;
  price_for_two: string;
  food_type: "" | "veg" | "nonveg";
  opening_time: string;
  closing_time: string;
  description: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string;
};
const EMPTY: Form = {
  name: "",
  city: "",
  area: "",
  address: "",
  location: "",
  cuisines: "",
  price_for_two: "",
  food_type: "",
  opening_time: "11:00",
  closing_time: "23:00",
  description: "",
  owner_name: "",
  owner_phone: "",
  owner_email: "",
};

/** "1130" → "11:30" as it's typed. */
const asTime = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};

export default function PartnerScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [cities, setCities] = useState<string[]>([]);
  const [f, setF] = useState<Form>(EMPTY);
  const [photo, setPhoto] = useState<{ uri: string; data: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((o) => ({ ...o, [k]: v }));

  useEffect(() => {
    let live = true;
    api<{ cities: string[] }>("/api/app/partner").then(
      (r) => live && setCities(r.cities),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.6, base64: true });
    const a = r.canceled ? null : r.assets[0];
    if (!a?.base64) return;
    if (a.base64.length * 0.75 > MAX_PHOTO) {
      setError("That photo is too big. Please choose one under 1.5 MB.");
      return;
    }
    // Detect the actual image format from the base64 header (iOS re-encodes edited/compressed picks as JPEG while keeping the original mimeType).
    const type = a.base64.startsWith("iVBOR")
      ? "image/png"
      : a.base64.startsWith("UklGR")
        ? "image/webp"
        : a.base64.startsWith("/9j/")
          ? "image/jpeg"
          : a.mimeType === "image/png" || a.mimeType === "image/webp"
            ? a.mimeType
            : "image/jpeg";
    setPhoto({ uri: a.uri, data: `data:${type};base64,${a.base64}` });
  };

  const locate = async () => {
    setLocating(true);
    setError(null);
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) {
        setError("Location is off for CheckInn. Paste a Google Maps link instead, or turn it on in Settings.");
        return;
      }
      const at = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      set("location")(`${at.coords.latitude.toFixed(6)}, ${at.coords.longitude.toFixed(6)}`);
      Haptics.selectionAsync().catch(() => {});
    } catch {
      setError("Couldn't find your location. Paste a Google Maps link instead.");
    } finally {
      setLocating(false);
    }
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const r = await api<{ success?: string }>("/api/app/partner", { method: "POST", body: { ...f, photo: photo?.data ?? "" } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDone(r.success ?? "We'll check your listing and email you once it's live.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't reach CheckInn. Check your connection and try again.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === "android" ? "padding" : undefined} enabled={Platform.OS === "android"}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <GreenHero
          top={insets.top}
          icon="store"
          eyebrow="For restaurants"
          title="Grow your restaurant with"
          italic="CheckInn"
          text="List your restaurant in a few minutes. We check every listing, and once it's approved, guests can book your tables."
          bottom={36}
        />

        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ marginTop: 24, gap: 18 }}>
            {BENEFITS.map((b, i) => (
              <Animated.View key={b.title} entering={enter(i)} style={{ flexDirection: "row", gap: 14 }}>
                <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: t.brand50, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={b.icon} size={22} color={t.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: "600", color: t.text }}>{b.title}</Text>
                  <Text style={{ marginTop: 2, fontSize: 14, lineHeight: 20, color: t.muted }}>{b.text}</Text>
                </View>
              </Animated.View>
            ))}
          </View>

          {done ? (
            <Animated.View entering={FadeIn.duration(300)} style={[{ marginTop: 28, borderRadius: 24, backgroundColor: t.card, padding: 28, alignItems: "center" }, shadow.card]}>
              <Animated.View entering={ZoomIn.springify().damping(12)}>
                <Icon name="circle-check" size={56} color={t.dark ? "#4ade80" : "#059669"} />
              </Animated.View>
              <Text style={{ marginTop: 14, fontFamily: fonts.display, fontSize: 24, color: t.text, textAlign: "center" }}>Listing sent for approval</Text>
              <Text style={{ marginTop: 6, fontSize: 15, lineHeight: 22, color: t.muted, textAlign: "center" }}>{done}</Text>
              <Press onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ marginTop: 20, borderRadius: 12, backgroundColor: brand[600], paddingHorizontal: 28, paddingVertical: 12 }}>
                <Text style={{ fontSize: 16, fontWeight: "600", color: "#fff" }}>Done</Text>
              </Press>
            </Animated.View>
          ) : (
            <Animated.View entering={enter(3)} style={[{ marginTop: 28, borderRadius: 24, backgroundColor: t.card, padding: 20, gap: 28 }, shadow.card]}>
              <Section title="Your restaurant">
                <Field label="Restaurant name" value={f.name} onChangeText={set("name")} maxLength={140} />
                <Labelled label="City">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {cities.length === 0 && <Spinner size={16} color={t.muted} />}
                    {cities.map((c) => (
                      <Pill key={c} label={c} on={f.city === c} onPress={() => set("city")(c)} />
                    ))}
                  </View>
                </Labelled>
                <Field label="Area" value={f.area} onChangeText={set("area")} maxLength={100} placeholder="e.g. SG Highway" />
                <Field label="Full address" value={f.address} onChangeText={set("address")} maxLength={255} placeholder="Building, street, landmark" multiline />
                <Labelled label="Location on the map">
                  <Input value={f.location} onChangeText={set("location")} placeholder="Paste a Google Maps link" autoCapitalize="none" autoCorrect={false} />
                  <Press
                    onPress={locate}
                    disabled={locating}
                    style={{ marginTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingVertical: 11 }}
                  >
                    {locating ? <Spinner size={16} color={t.green} /> : <Icon name="navigation" size={16} color={t.green} />}
                    <Text style={{ fontSize: 15, fontWeight: "600", color: t.green }}>{locating ? "Finding you…" : "Use my current location"}</Text>
                  </Press>
                  <Text style={{ marginTop: 6, fontSize: 12, color: t.muted }}>Standing at the restaurant? Use your location. Otherwise share it from Google Maps and paste the link.</Text>
                </Labelled>
                <Labelled label="Photo">
                  <Press onPress={pickPhoto} scale={0.98} style={{ height: 180, borderRadius: 16, borderWidth: photo ? 0 : 1.5, borderStyle: "dashed", borderColor: t.line, backgroundColor: t.bg, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
                    {photo ? (
                      <>
                        <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                        <View style={{ position: "absolute", right: 10, bottom: 10, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 12, paddingVertical: 6 }}>
                          <Text style={{ fontSize: 13, fontWeight: "600", color: "#fff" }}>Change photo</Text>
                        </View>
                      </>
                    ) : (
                      <>
                        <Icon name="image-plus" size={30} color={t.muted} />
                        <Text style={{ marginTop: 8, fontSize: 15, fontWeight: "600", color: t.text }}>Choose a photo</Text>
                        <Text style={{ marginTop: 2, fontSize: 12, color: t.muted }}>The front, the dining room or a signature dish</Text>
                      </>
                    )}
                  </Press>
                </Labelled>
              </Section>

              <Section title="What you serve">
                <Field label="Cuisines" value={f.cuisines} onChangeText={set("cuisines")} maxLength={255} placeholder="e.g. Gujarati, Thali, North Indian" />
                <Field label="Price for two (₹)" value={f.price_for_two} onChangeText={(v) => set("price_for_two")(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" placeholder="e.g. 1200" />
                <Labelled label="Food">
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Pill label="Pure veg" on={f.food_type === "veg"} onPress={() => set("food_type")("veg")} />
                    <Pill label="Veg and non-veg" on={f.food_type === "nonveg"} onPress={() => set("food_type")("nonveg")} />
                  </View>
                </Labelled>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="Opens at" value={f.opening_time} onChangeText={(v) => set("opening_time")(asTime(v))} keyboardType="number-pad" placeholder="11:00" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="Closes at" value={f.closing_time} onChangeText={(v) => set("closing_time")(asTime(v))} keyboardType="number-pad" placeholder="23:00" />
                  </View>
                </View>
                <Field
                  label="About the restaurant"
                  value={f.description}
                  onChangeText={set("description")}
                  maxLength={1500}
                  multiline
                  placeholder="What makes it special: the food, the setting, signature dishes"
                  style={{ minHeight: 110, textAlignVertical: "top" }}
                />
              </Section>

              <Section title="Your contact details">
                <Field label="Your name" value={f.owner_name} onChangeText={set("owner_name")} maxLength={120} textContentType="name" autoComplete="name" />
                <Field label="Phone" value={f.owner_phone} onChangeText={set("owner_phone")} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" />
                <Field label="Email" value={f.owner_email} onChangeText={set("owner_email")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="emailAddress" autoComplete="email" />
              </Section>

              <View style={{ gap: 10 }}>
                {error && (
                  <Animated.View entering={FadeIn.duration(200)} style={{ borderRadius: 10, backgroundColor: t.redBg, paddingHorizontal: 14, paddingVertical: 9 }}>
                    <Text style={{ color: t.red, fontSize: 14 }}>{error}</Text>
                  </Animated.View>
                )}
                <Press
                  onPress={send}
                  disabled={sending}
                  style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, backgroundColor: brand[600], paddingVertical: 15, opacity: sending ? 0.7 : 1 }}
                >
                  {sending && <Spinner size={16} color="#fff" />}
                  <Text style={{ fontSize: 16, fontWeight: "600", color: "#fff" }}>{sending ? "Sending…" : "Send for approval"}</Text>
                </Press>
                <Text style={{ textAlign: "center", fontSize: 12, color: t.muted }}>We check every listing before it goes live, usually within 2 working days.</Text>
              </View>
            </Animated.View>
          )}
        </View>
      </ScrollView>
      <BackButton top={insets.top} />
    </KeyboardAvoidingView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 14 }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 21, color: t.text }}>{title}</Text>
      {children}
    </View>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View>
      <Text style={{ marginBottom: 6, fontSize: 14, fontWeight: "600", color: t.text }}>{label}</Text>
      {children}
    </View>
  );
}

function Input({ style, ...p }: TextInputProps) {
  const t = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      placeholderTextColor={t.muted}
      {...p}
      onFocus={(e) => {
        setFocus(true);
        p.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocus(false);
        p.onBlur?.(e);
      }}
      style={[{ borderRadius: 12, borderWidth: 1, borderColor: focus ? t.green500 : t.line, backgroundColor: t.card, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: t.text }, style]}
    />
  );
}

function Field({ label, ...p }: TextInputProps & { label: string }) {
  return (
    <Labelled label={label}>
      <Input {...p} />
    </Labelled>
  );
}

function Pill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      scale={0.95}
      style={{ borderRadius: 999, borderWidth: 1, borderColor: on ? brand[600] : t.line, backgroundColor: on ? brand[600] : t.card, paddingHorizontal: 16, paddingVertical: 8 }}
    >
      <Text style={{ fontSize: 14, fontWeight: "500", color: on ? "#fff" : t.text }}>{label}</Text>
    </Press>
  );
}
