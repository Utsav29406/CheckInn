import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { img, inr, type Card } from "../lib/api";
import { brand, fonts, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { FoodMark } from "./FoodMark";

/** A restaurant in a list: photo, offer, name, rating, cuisines and price. Opens its page. */
export function RestaurantCard({ r, width, style }: { r: Card; width?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push(`/restaurant/${r.slug}`)}
      style={({ pressed }) => [
        { width, backgroundColor: t.card, borderRadius: 18, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.line, transform: [{ scale: pressed ? 0.98 : 1 }] },
        style,
      ]}
    >
      <Image source={img(r.image_url)} style={{ height: width ? 130 : 180 }} contentFit="cover" transition={200} recyclingKey={String(r.id)} />
      {r.discount_percent > 0 && (
        <View style={{ position: "absolute", left: 10, top: 10, backgroundColor: brand.gold300, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
          <Text style={{ fontSize: 11, fontWeight: "700", color: brand[900] }}>Flat {r.discount_percent}% off</Text>
        </View>
      )}
      <View style={{ padding: 12, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <FoodMark type={r.food_type} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: t.text }} numberOfLines={1}>
            {r.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: brand[600], borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: "#fff" }}>{r.rating.toFixed(1)}</Text>
            <Ionicons name="star" size={10} color="#fff" />
          </View>
        </View>
        <Text style={{ fontSize: 13, color: t.muted }} numberOfLines={1}>
          {r.cuisines}
        </Text>
        <Text style={{ fontSize: 13, color: t.muted }} numberOfLines={1}>
          {r.area} · {inr(r.price_for_two)} for two
        </Text>
      </View>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: ReactNode }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: on ? brand[600] : t.card,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: on ? brand[600] : t.dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)",
      }}
    >
      {icon}
      <Text style={{ fontSize: 13, fontWeight: "600", color: on ? "#fff" : t.text }}>{label}</Text>
    </Pressable>
  );
}

export function Button({ label, onPress, busy, kind = "primary", style }: { label: string; onPress: () => void; busy?: boolean; kind?: "primary" | "gold" | "plain" | "danger"; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const bg = kind === "primary" ? brand[600] : kind === "gold" ? brand.gold400 : "transparent";
  const fg = kind === "primary" ? "#fff" : kind === "gold" ? brand[900] : kind === "danger" ? brand.nonveg : t.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [
        { backgroundColor: bg, borderRadius: 14, paddingVertical: 15, alignItems: "center", opacity: pressed || busy ? 0.75 : 1 },
        (kind === "plain" || kind === "danger") && { borderWidth: 1, borderColor: kind === "danger" ? brand.nonveg : t.accent },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={{ fontSize: 17, fontWeight: "700", color: fg }}>{label}</Text>}
    </Pressable>
  );
}

/** Shown where a screen needs the guest signed in. */
export function SignInPrompt({ title, text }: { title: string; text: string }) {
  const t = useTheme();
  const { signIn } = useSession();
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 32, paddingTop: 80, gap: 10 }}>
      <Ionicons name="person-circle-outline" size={64} color={t.muted} />
      <Text style={{ fontFamily: fonts.display, fontSize: 24, color: t.text, textAlign: "center" }}>{title}</Text>
      <Text style={{ fontSize: 15, color: t.muted, textAlign: "center" }}>{text}</Text>
      <Button label="Sign in or create account" onPress={signIn} style={{ alignSelf: "stretch", marginTop: 12 }} />
    </View>
  );
}

export function ScreenTitle({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={{ fontSize: 34, fontWeight: "700", letterSpacing: -0.6, color: t.text, paddingHorizontal: 16 }}>{children}</Text>;
}
