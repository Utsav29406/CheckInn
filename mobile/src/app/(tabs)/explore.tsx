import { useCallback, useEffect, useState } from "react";
import { ActionSheetIOS, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { BlurView } from "expo-blur";
import Animated, { LinearTransition } from "react-native-reanimated";
import { api, type Card, type OpenSlots } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { nonVegOnScreen, useSession } from "../../lib/session";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { FoodMark } from "../../components/FoodMark";
import { Icon } from "../../components/Icon";
import { Chip, DomeLoader, Press, RestaurantCard, Sheet, VegNote, vegFold } from "../../components/ui";

const CITIES = ["Ahmedabad", "Mumbai", "Delhi", "Bengaluru", "Pune", "Surat"];
const CUISINES = ["North Indian", "Japanese", "Pizza", "Italian", "Gujarati", "Steakhouse", "Pan Asian", "Seafood", "Healthy"];
const SORTS = [
  ["", "Recommended"],
  ["rating", "Top rated"],
  ["offers", "Best offers"],
  ["price_low", "Price: low to high"],
  ["price_high", "Price: high to low"],
] as const;
const PRICES = [
  ["", "Any"],
  ["u1000", "Under ₹1,000"],
  ["1000-2500", "₹1,000 – ₹2,500"],
  ["2500plus", "₹2,500+"],
] as const;

type Filters = { city: string; q: string; cuisine: string; sort: string; price: string; food: string };
const EMPTY: Filters = { city: "", q: "", cuisine: "", sort: "", price: "", food: "" };
type Item = Card & { open: OpenSlots | null };
const move = LinearTransition.duration(400);

/** Explore: the website's restaurant list on phones (pinned search, filters and quick chips). */
export default function Explore() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const top = useTopBarHeight();
  const { veg } = useSession();
  const params = useLocalSearchParams<Partial<Filters> & { at?: string }>();
  const [f, setF] = useState<Filters>(EMPTY);
  const [typed, setTyped] = useState("");
  const [list, setList] = useState<{ key: string; items: Item[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panelH, setPanelH] = useState(124);
  const [sheet, setSheet] = useState(false);

  // Home's search box, cuisines and "See all" open this tab with filters set (adjusted while rendering).
  const fromHome = JSON.stringify([params.at, params.city, params.q, params.cuisine, params.sort, params.food, params.price]); // `at`: every tap on Home counts, even the same one twice
  const [applied, setApplied] = useState("");
  if (fromHome !== applied) {
    setApplied(fromHome);
    const next = { city: params.city ?? "", q: params.q ?? "", cuisine: params.cuisine ?? "", sort: params.sort ?? "", price: params.price ?? "", food: params.food ?? "" };
    setF(next);
    setTyped(next.q);
  }

  const key = JSON.stringify(f);
  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    if (veg) qs.set("veg", "1");
    api<{ restaurants: Item[] }>(`/api/app/restaurants?${qs}`).then(
      (d) => {
        if (!live) return;
        setList({ key, items: d.restaurants });
        setError(null);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [f, key, veg]);

  useFocusEffect(
    useCallback(() => {
      nonVegOnScreen.count = list ? list.items.filter((r) => r.food_type === "nonveg").length : 0;
    }, [list]),
  );

  const set = (changes: Partial<Filters>) => setF((cur) => ({ ...cur, ...changes }));
  const food = veg ? "veg" : f.food;
  const fresh = list?.key === key;
  const items = list?.items ?? [];
  const active = [f.city, f.cuisine, f.sort, f.price, f.food].filter(Boolean).length;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* Only the cards near the screen are drawn (80 photos and their animations at once made it lag). */}
      <Animated.FlatList
        data={fresh ? items : []}
        keyExtractor={(r) => `${key}-${r.id}`}
        renderItem={({ item: r, index: i }) => (
          <Animated.View exiting={veg && r.food_type === "nonveg" ? vegFold(i) : undefined} style={{ marginTop: 16 }}>
            {/* The first screenful is dealt in with the dome lifting off, as on the site; the rest just appear. */}
            <RestaurantCard r={r} open={r.open} dealt={i < 6 ? i : undefined} />
          </Animated.View>
        )}
        itemLayoutAnimation={move}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        contentContainerStyle={{ paddingTop: top + panelH, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="never"
        ListHeaderComponent={
          <>
            {veg && <VegNote style={{ marginTop: 16 }} />}
            {fresh && (
              <Text style={{ marginTop: 16, fontSize: 14, color: t.muted }}>
                <Text style={{ fontWeight: "700", color: t.text }}>
                  {items.length} {items.length === 1 ? "place" : "places"}
                </Text>{" "}
                {f.q ? `for “${f.q}” ` : ""}in {f.city || "all cities"}
              </Text>
            )}
            {error && !fresh && <Text style={{ marginTop: 16, color: t.red }}>{error}</Text>}
            {!fresh && !error && <DomeLoader />}
          </>
        }
        ListEmptyComponent={
          fresh ? (
            <View style={{ marginTop: 80, alignItems: "center" }}>
              <Icon name="search-x" size={48} color={t.muted} />
              <Text style={{ marginTop: 16, fontFamily: fonts.display, fontSize: 24, color: t.text }}>No restaurants found</Text>
              <Text style={{ marginTop: 4, color: t.muted }}>Try a different city, cuisine or search term.</Text>
              <Press
                onPress={() => {
                  setF(EMPTY);
                  setTyped("");
                }}
                style={{ marginTop: 24, borderRadius: 999, backgroundColor: brand[600], paddingHorizontal: 24, paddingVertical: 10 }}
              >
                <Text style={{ color: "#fff", fontWeight: "600" }}>Clear filters</Text>
              </Press>
            </View>
          ) : undefined
        }
      />

      {/* Pinned under the top bar: search, the filters button and quick chips. */}
      <View onLayout={(e) => setPanelH(e.nativeEvent.layout.height)} style={{ position: "absolute", top, left: 0, right: 0, zIndex: 30 }}>
        <BlurView intensity={Platform.OS === "ios" ? 30 : 0} tint={t.dark ? "dark" : "light"} style={[StyleSheet.absoluteFill, { backgroundColor: t.dark ? "rgba(12,19,17,0.95)" : "rgba(250,248,243,0.95)" }]} />
        <View style={{ paddingTop: 12, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.hair }}>
          <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingHorizontal: 12 }}>
              <Icon name="search" size={20} color={t.muted} />
              <TextInput
                value={typed}
                onChangeText={setTyped}
                placeholder="Search restaurants"
                placeholderTextColor={t.muted}
                returnKeyType="search"
                clearButtonMode="while-editing"
                onSubmitEditing={() => set({ q: typed.trim() })}
                style={{ flex: 1, paddingVertical: 12, fontSize: 16, color: t.text }}
                accessibilityLabel="Search restaurants"
              />
            </View>
            <Pressable
              onPress={() => setSheet(true)}
              accessibilityLabel="Filters"
              style={{ width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="sliders" size={20} color={t.text} />
              {active > 0 && (
                <View style={{ position: "absolute", right: -6, top: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: brand[600], alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 10, fontWeight: "700", color: "#fff" }}>{active}</Text>
                </View>
              )}
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginTop: 12 }}>
            {!veg &&
              (["veg", "nonveg"] as const).map((x) => (
                <Chip key={x} label={x === "veg" ? "Pure veg" : "Non-veg"} on={food === x} onPress={() => set({ food: food === x ? "" : x })} icon={<FoodMark type={x} size={14} />} />
              ))}
            <Chip label="Offers" on={f.sort === "offers"} onPress={() => set({ sort: f.sort === "offers" ? "" : "offers" })} />
            <Chip label="Under ₹1,000" on={f.price === "u1000"} onPress={() => set({ price: f.price === "u1000" ? "" : "u1000" })} />
            {f.cuisine ? <Chip label={f.cuisine} on onPress={() => set({ cuisine: "" })} /> : null}
            {CUISINES.filter((c) => c !== f.cuisine).map((c) => (
              <Chip key={c} label={c} onPress={() => set({ cuisine: c })} />
            ))}
          </ScrollView>
        </View>
      </View>
      <TopBar />
      <FilterSheet
        open={sheet}
        onClose={() => setSheet(false)}
        value={f}
        onApply={(next) => {
          setF({ ...next, q: f.q });
          setSheet(false);
        }}
        onClear={() => {
          setF(EMPTY);
          setTyped("");
          setSheet(false);
        }}
      />
    </View>
  );
}

/** The website's Filters sheet: city, cuisine, food, sort and price, then "Show restaurants". */
function FilterSheet({ open, onClose, value, onApply, onClear }: { open: boolean; onClose: () => void; value: Filters; onApply: (f: Filters) => void; onClear: () => void }) {
  const t = useTheme();
  const [d, setD] = useState(value);
  const [was, setWas] = useState(open);
  const [androidPick, setAndroidPick] = useState<{ title: string; options: string[]; current: string; apply: (v: string) => void } | null>(null);
  if (open !== was) {
    setWas(open);
    if (open) setD(value);
  }
  const pick = (title: string, options: string[], current: string, apply: (v: string) => void) => {
    const labels = [title === "City" ? "All cities" : "All cuisines", ...options];
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions({ title, options: [...labels, "Cancel"], cancelButtonIndex: labels.length }, (i) => i < labels.length && apply(i === 0 ? "" : options[i - 1]));
    } else {
      setAndroidPick({ title, options, current, apply });
    }
  };
  const select = (label: string, v: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingHorizontal: 16, paddingVertical: 12 }}>
      <Text style={{ fontSize: 16, color: t.text }}>{v || label}</Text>
      <Icon name="chevron-down" size={16} color={t.muted} />
    </Pressable>
  );
  const pills = (options: readonly (readonly [string, string])[], v: string, on: (x: string) => void) => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([id, label]) => (
        <Pressable
          key={id}
          onPress={() => on(id)}
          style={{ borderRadius: 999, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8, borderColor: v === id ? brand[600] : t.line, backgroundColor: v === id ? brand[600] : t.card }}
        >
          <Text style={{ fontSize: 14, fontWeight: "500", color: v === id ? "#fff" : t.text }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
  const field = (label: string, child: React.ReactNode) => (
    <View style={{ marginTop: 20 }}>
      <Text style={{ marginBottom: 8, fontSize: 14, fontWeight: "700", color: t.text }}>{label}</Text>
      {child}
    </View>
  );
  return (
    <>
    <Sheet
      open={open}
      onClose={onClose}
      label="Filters"
      eyebrow="Refine"
      footer={
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Press onPress={onClear} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingHorizontal: 20, paddingVertical: 14 }}>
            <Text style={{ fontWeight: "600", color: t.text, fontSize: 16 }}>Clear</Text>
          </Press>
          <View style={{ flex: 1 }}>
            <Press onPress={() => onApply(d)} style={{ borderRadius: 12, backgroundColor: brand[600], paddingVertical: 14, alignItems: "center" }}>
              <Text style={{ fontWeight: "600", color: "#fff", fontSize: 16 }}>Show restaurants</Text>
            </Press>
          </View>
        </View>
      }
    >
      {field("City", select("All cities", d.city, () => pick("City", CITIES, d.city, (city) => setD({ ...d, city }))))}
      {field("Cuisine", select("All cuisines", d.cuisine, () => pick("Cuisine", CUISINES, d.cuisine, (cuisine) => setD({ ...d, cuisine }))))}
      {field("Food", pills([["", "Any"], ["veg", "Pure veg"], ["nonveg", "Non-veg"]], d.food, (food) => setD({ ...d, food })))}
      {field(
        "Sort by",
        <View style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, overflow: "hidden" }}>
          {SORTS.map(([id, label], i) => (
            <Pressable
              key={id}
              onPress={() => setD({ ...d, sort: id })}
              style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.hair }}
            >
              <Text style={{ fontSize: 16, color: t.text }}>{label}</Text>
              <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: d.sort === id ? 6 : 1.5, borderColor: d.sort === id ? brand[600] : t.muted }} />
            </Pressable>
          ))}
        </View>,
      )}
      {field("Price for two", pills(PRICES, d.price, (price) => setD({ ...d, price })))}
    </Sheet>
    <Sheet open={androidPick !== null} onClose={() => setAndroidPick(null)} label={androidPick?.title ?? ""}>
      {androidPick && (
        <View style={{ paddingTop: 4 }}>
          {[androidPick.title === "City" ? "All cities" : "All cuisines", ...androidPick.options].map((label, i) => {
            const val = i === 0 ? "" : androidPick.options[i - 1];
            const selected = val === androidPick.current;
            return (
              <Pressable
                key={label}
                onPress={() => {
                  androidPick.apply(val);
                  setAndroidPick(null);
                }}
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.hair }}
              >
                <Text style={{ fontSize: 16, fontWeight: selected ? "700" : "500", color: selected ? t.green : t.text }}>{label}</Text>
                {selected && <Icon name="check" size={18} color={t.green} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </Sheet>
    </>
  );
}
