import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SITE, api, fmtTime, img, inr, type RestaurantDetail } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { FoodMark } from "../../components/FoodMark";
import { Button, RestaurantCard } from "../../components/ui";

export default function RestaurantScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { token, veg } = useSession();
  const [d, setD] = useState<RestaurantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<RestaurantDetail>(`/api/app/restaurants/${encodeURIComponent(slug)}?veg=${veg ? 1 : 0}`, { token }).then(
      (x) => live && setD(x),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [slug, token, veg]);

  const round = { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" } as const;
  const topButtons = (
    <View style={{ position: "absolute", top: insets.top + 6, left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" }}>
      <Pressable onPress={() => router.back()} style={round} hitSlop={6} accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={22} color="#fff" />
      </Pressable>
      {d && (
        <Pressable onPress={() => Share.share({ message: `${d.restaurant.name} on CheckInn: ${SITE}/restaurants/${d.restaurant.slug}` })} style={round} hitSlop={6} accessibilityLabel="Share">
          <Ionicons name="share-outline" size={20} color="#fff" />
        </Pressable>
      )}
    </View>
  );

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: "center", alignItems: "center", padding: 24 }}>
        {error ? <Text style={{ color: t.muted, textAlign: "center" }}>{error}</Text> : <ActivityIndicator color={t.accent} />}
        <View style={{ position: "absolute", top: insets.top + 6, left: 16 }}>
          <Pressable onPress={() => router.back()} style={round}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </Pressable>
        </View>
      </View>
    );
  }

  const r = d.restaurant;
  const totalOff = r.discount_percent + r.member_extra;
  const directions = () => {
    const where = r.latitude != null && r.longitude != null ? `${r.latitude},${r.longitude}` : encodeURIComponent(`${r.name}, ${r.address}`);
    Linking.openURL(Platform.OS === "ios" ? `http://maps.apple.com/?q=${encodeURIComponent(r.name)}&ll=${where}` : `geo:0,0?q=${where}`);
  };
  const section = { fontSize: 20, fontWeight: "700", color: t.text, marginTop: 26, marginBottom: 8 } as const;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}>
        <Image source={img(r.image_url)} style={{ height: 300 }} contentFit="cover" transition={200} />
        <View style={{ marginTop: -24, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: t.bg, paddingHorizontal: 16, paddingTop: 20 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <FoodMark type={r.food_type} size={16} />
            <Text style={{ fontSize: 13, fontWeight: "600", color: r.food_type === "veg" ? brand.veg : brand.nonveg }}>{r.food_type === "veg" ? "Pure veg" : "Non-veg"}</Text>
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 36, color: t.text, marginTop: 6 }}>{r.name}</Text>
          <Text style={{ fontSize: 15, color: t.muted, marginTop: 4 }}>{r.cuisines}</Text>
          <Text style={{ fontSize: 15, color: t.muted, marginTop: 2 }}>
            {r.area}, {r.city} · {inr(r.price_for_two)} for two
          </Text>

          <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
            <Stat t={t} top={`${r.rating.toFixed(1)} ★`} bottom={`${(r.reviews_count ?? 0).toLocaleString("en-IN")} reviews`} />
            <Stat t={t} top={`${r.opening_time.slice(0, 5)}–${r.closing_time.slice(0, 5)}`} bottom="Open hours" />
            {totalOff > 0 && <Stat t={t} top={`${totalOff}% off`} bottom={r.member_extra ? `incl. ${r.member_extra}% Club` : "on your bill"} gold />}
          </View>

          {d.open && d.open.slots.length > 0 && (
            <>
              <Text style={section}>Open tables {d.open.today ? "today" : "tomorrow"}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {d.open.slots.map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => router.push({ pathname: "/book/[slug]", params: { slug: r.slug, date: d.open!.date, slot: s } })}
                    style={{ borderWidth: 1, borderColor: t.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "600", color: t.accent }}>{fmtTime(s)}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {!!r.description && (
            <>
              <Text style={section}>About</Text>
              <Text style={{ fontSize: 15, lineHeight: 22, color: t.text, opacity: 0.85 }}>{r.description}</Text>
            </>
          )}

          {r.highlights.length > 0 && (
            <>
              <Text style={section}>Highlights</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {r.highlights.map((h) => (
                  <View key={h} style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: t.dark ? "rgba(124,196,168,0.12)" : brand[50], borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
                    <Ionicons name="checkmark" size={14} color={t.accent} />
                    <Text style={{ fontSize: 13, color: t.text }}>{h}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          <Text style={section}>Location</Text>
          <Pressable onPress={directions} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.card, borderRadius: 16, padding: 14, borderWidth: 0.5, borderColor: t.line }}>
            <Ionicons name="location" size={22} color={t.accent} />
            <Text style={{ flex: 1, fontSize: 14, color: t.text }}>{r.address}</Text>
            <Text style={{ fontSize: 14, fontWeight: "600", color: t.accent }}>Directions</Text>
          </Pressable>
        </View>

        {d.similar.length > 0 && (
          <>
            <Text style={[section, { marginHorizontal: 16 }]}>You might also like</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>
              {d.similar.map((s) => (
                <RestaurantCard key={s.id} r={s} width={240} />
              ))}
            </ScrollView>
          </>
        )}
      </ScrollView>

      {topButtons}

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 10, backgroundColor: t.bg, borderTopWidth: 0.5, borderTopColor: t.line, flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, color: t.muted }}>{r.booking_fee > 0 ? `Table fee ${inr(r.booking_fee)} a guest` : "Free table booking"}</Text>
          <Text style={{ fontSize: 15, fontWeight: "700", color: t.text }}>{totalOff > 0 ? `Flat ${totalOff}% off your bill` : "Instant confirmation"}</Text>
        </View>
        <Button label="Book a table" onPress={() => router.push({ pathname: "/book/[slug]", params: { slug: r.slug } })} style={{ paddingHorizontal: 22 }} />
      </View>
    </View>
  );
}

function Stat({ t, top, bottom, gold }: { t: ReturnType<typeof useTheme>; top: string; bottom: string; gold?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: gold ? brand.gold300 : t.card, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, borderWidth: gold ? 0 : 0.5, borderColor: t.line }}>
      <Text style={{ fontSize: 15, fontWeight: "700", color: gold ? brand[900] : t.text }} numberOfLines={1}>
        {top}
      </Text>
      <Text style={{ fontSize: 12, color: gold ? brand[700] : t.muted, marginTop: 2 }} numberOfLines={1}>
        {bottom}
      </Text>
    </View>
  );
}
