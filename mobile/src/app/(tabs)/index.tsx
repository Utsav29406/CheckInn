import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SITE, fmtTime, getHome, img, inr, type Card, type HomeData, type OpenSlots } from "../../lib/api";
import { brand, fonts, useTheme, type Theme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { FoodMark } from "../../components/FoodMark";

/** Pages the app has no screen for yet open the website inside the app. */
const openWeb = (path: string) => WebBrowser.openBrowserAsync(SITE + path, { controlsColor: brand[600] });
const explore = (params: Record<string, string>) => router.navigate({ pathname: "/explore", params });

export default function Home() {
  const t = useTheme();
  const s = styles(t);
  const insets = useSafeAreaInsets();
  const { city, setCity, veg, setVeg } = useSession();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await getHome(city, veg));
      setError(false);
    } catch {
      setError(true);
    }
  }, [city, veg]);

  useEffect(() => {
    let live = true;
    getHome(city, veg).then(
      (d) => live && (setData(d), setError(false)),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, [city, veg]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <View style={s.screen}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 100 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.accent} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[s.row, s.px]}>
          <Pressable onPress={() => setPicking(true)} style={s.cityBtn} hitSlop={8}>
            <Ionicons name="location" size={18} color={t.accent} />
            <Text style={s.city}>{city}</Text>
            <Ionicons name="chevron-down" size={16} color={t.muted} />
          </Pressable>
          <View style={s.vegToggle}>
            <Text style={[s.small, { color: veg ? brand.veg : t.muted, fontWeight: "600" }]}>Veg</Text>
            <Switch value={veg} onValueChange={setVeg} trackColor={{ true: brand.veg }} />
          </View>
        </View>

        <Text style={[s.h1, s.px]}>
          Where are you eating <Text style={s.h1Accent}>tonight?</Text>
        </Text>

        <View style={[s.search, { marginHorizontal: 16 }]}>
          <Ionicons name="search" size={18} color={t.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Restaurants, cuisines or areas"
            placeholderTextColor={t.muted}
            returnKeyType="search"
            onSubmitEditing={() => q.trim() && explore({ q: q.trim() })}
            style={s.searchInput}
          />
        </View>

        {!data && !error && <ActivityIndicator style={{ marginTop: 60 }} color={t.accent} />}
        {error && !data && (
          <View style={{ alignItems: "center", marginTop: 60, gap: 12 }}>
            <Text style={s.muted}>{"Couldn't load restaurants. Check your internet."}</Text>
            <Pressable onPress={load} style={s.goldBtn}>
              <Text style={s.goldBtnText}>Try again</Text>
            </Pressable>
          </View>
        )}

        {data && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.cuisines}>
              {data.cuisines.map((c) => (
                <Pressable key={c.name} onPress={() => explore({ cuisine: c.name })} style={s.cuisine}>
                  <Image source={c.image} style={s.cuisineImg} contentFit="cover" transition={200} />
                  <Text style={s.cuisineText} numberOfLines={2}>
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {data.offers.length > 0 && (
              <>
                <SectionHead t={t} title="Tonight's offers" onSee={() => explore({ sort: "offers" })} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={262} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
                  {data.offers.map((r) => (
                    <OfferCard key={r.id} r={r} t={t} />
                  ))}
                </ScrollView>
              </>
            )}

            <SectionHead t={t} title={`Popular in ${data.city}`} onSee={() => explore({ sort: "rating" })} />
            <View style={{ paddingHorizontal: 16, gap: 12 }}>
              {data.popular.map((r) => (
                <PopularRow key={r.id} r={r} t={t} />
              ))}
              {data.popular.length === 0 && <Text style={s.muted}>{veg ? `No pure veg restaurants in ${data.city} yet.` : `No restaurants in ${data.city} yet.`}</Text>}
            </View>

            <Pressable onPress={() => openWeb("/membership")} style={s.club}>
              <Ionicons name="diamond" size={26} color={brand.gold400} style={{ position: "absolute", right: 18, top: 18 }} />
              <Text style={s.eyebrow}>CHECKINN CLUB</Text>
              <Text style={s.clubTitle}>Up to 15% extra off at partner restaurants</Text>
              <Text style={s.clubText}>Priority prime-time tables and members-only tasting nights. From ₹999 a year.</Text>
              <View style={[s.goldBtn, { alignSelf: "flex-start", marginTop: 12 }]}>
                <Text style={s.goldBtnText}>See plans</Text>
              </View>
            </Pressable>
          </>
        )}
      </ScrollView>

      <Modal visible={picking} transparent animationType="fade" onRequestClose={() => setPicking(false)}>
        <Pressable style={s.backdrop} onPress={() => setPicking(false)}>
          <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
            <Text style={s.sheetTitle}>Choose your city</Text>
            {(data?.cities ?? [city]).map((c) => (
              <Pressable
                key={c}
                onPress={() => {
                  setCity(c);
                  setPicking(false);
                }}
                style={s.sheetRow}
              >
                <Text style={[s.sheetCity, c === city && { color: t.accent, fontWeight: "700" }]}>{c}</Text>
                {c === city && <Ionicons name="checkmark" size={20} color={t.accent} />}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function SectionHead({ t, title, onSee }: { t: Theme; title: string; onSee: () => void }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginHorizontal: 16, marginTop: 28, marginBottom: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: t.text, letterSpacing: -0.4 }}>{title}</Text>
      <Pressable onPress={onSee} hitSlop={8}>
        <Text style={{ fontSize: 16, color: t.accent }}>See all</Text>
      </Pressable>
    </View>
  );
}

function OfferCard({ r, t }: { r: Card; t: Theme }) {
  const s = styles(t);
  return (
    <Pressable onPress={() => router.push(`/restaurant/${r.slug}`)} style={s.offer}>
      <Image source={img(r.image_url)} style={{ height: 128 }} contentFit="cover" transition={200} />
      <View style={s.badge}>
        <Text style={s.badgeText}>Flat {r.discount_percent}% off</Text>
      </View>
      <View style={{ padding: 12 }}>
        <Text style={s.name} numberOfLines={1}>
          {r.name}
        </Text>
        <Text style={s.small} numberOfLines={1}>
          <Text style={{ color: brand.gold500 }}>★ </Text>
          <Text style={{ color: t.text, fontWeight: "700" }}>{r.rating.toFixed(1)}</Text> · {r.area} · {inr(r.price_for_two)} for two
        </Text>
      </View>
    </Pressable>
  );
}

function PopularRow({ r, t }: { r: Card & { open: OpenSlots | null }; t: Theme }) {
  const s = styles(t);
  return (
    <View style={s.popular}>
      <Pressable onPress={() => router.push(`/restaurant/${r.slug}`)}>
        <Image source={img(r.image_url)} style={s.popularImg} contentFit="cover" transition={200} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Pressable onPress={() => router.push(`/restaurant/${r.slug}`)}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <FoodMark type={r.food_type} />
            <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>
              {r.name}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: "700", color: t.text }}>
              <Text style={{ color: brand.gold500 }}>★</Text> {r.rating.toFixed(1)}
            </Text>
          </View>
          <Text style={s.small} numberOfLines={1}>
            {r.cuisines} · {r.area}
          </Text>
        </Pressable>
        {r.open && r.open.slots.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {r.open.slots.map((slot) => (
              <Pressable key={slot} onPress={() => router.push({ pathname: "/book/[slug]", params: { slug: r.slug, date: r.open!.date, slot } })} style={({ pressed }) => [s.slot, pressed && { backgroundColor: t.accent }]}>
                {({ pressed }) => <Text style={[s.slotText, pressed && { color: t.card }]}>{fmtTime(slot)}</Text>}
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    px: { paddingHorizontal: 16 },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    cityBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
    city: { fontSize: 17, fontWeight: "700", color: t.text },
    vegToggle: { flexDirection: "row", alignItems: "center", gap: 6 },
    h1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: t.text, marginTop: 16 },
    h1Accent: { fontFamily: fonts.displayItalic, color: t.accent },
    search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.field, borderRadius: 12, paddingHorizontal: 12, marginTop: 16 },
    searchInput: { flex: 1, fontSize: 17, paddingVertical: 10, color: t.text },
    cuisines: { paddingHorizontal: 16, gap: 16, marginTop: 20 },
    cuisine: { width: 64, alignItems: "center", gap: 6 },
    cuisineImg: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: t.card },
    cuisineText: { fontSize: 12, fontWeight: "600", color: t.text, textAlign: "center" },
    offer: { width: 250, backgroundColor: t.card, borderRadius: 16, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.line },
    badge: { position: "absolute", left: 10, top: 10, backgroundColor: brand.gold300, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    badgeText: { fontSize: 11, fontWeight: "700", color: brand[900] },
    name: { fontSize: 16, fontWeight: "600", color: t.text },
    small: { fontSize: 12, color: t.muted, marginTop: 2 },
    muted: { color: t.muted },
    popular: { flexDirection: "row", gap: 12, backgroundColor: t.card, borderRadius: 16, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: t.line },
    popularImg: { width: 84, height: 84, borderRadius: 12 },
    slot: { borderWidth: 1, borderColor: t.accent, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
    slotText: { fontSize: 12, fontWeight: "600", color: t.accent },
    club: { marginHorizontal: 16, marginTop: 28, borderRadius: 20, padding: 20, backgroundColor: brand[900], overflow: "hidden" },
    eyebrow: { fontSize: 11, fontWeight: "600", letterSpacing: 2, color: brand.gold400 },
    clubTitle: { fontFamily: fonts.display, fontSize: 20, color: "#fff", marginTop: 4, marginRight: 30 },
    clubText: { fontSize: 14, color: "rgba(255,255,255,0.75)", marginTop: 4 },
    goldBtn: { backgroundColor: brand.gold400, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
    goldBtnText: { fontSize: 14, fontWeight: "700", color: brand[900] },
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
    sheet: { backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 16 },
    sheetTitle: { fontSize: 17, fontWeight: "700", color: t.text, textAlign: "center", marginBottom: 8 },
    sheetRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14 },
    sheetCity: { fontSize: 17, color: t.text },
  });
