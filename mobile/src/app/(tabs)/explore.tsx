import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, type Card } from "../../lib/api";
import { useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { Chip, RestaurantCard, ScreenTitle } from "../../components/ui";

const SORTS = [
  { id: "", label: "Recommended" },
  { id: "rating", label: "Top rated" },
  { id: "offers", label: "Best offers" },
  { id: "price_low", label: "Price: low" },
  { id: "price_high", label: "Price: high" },
];
const PRICES = [
  { id: "u1000", label: "Under ₹1,000" },
  { id: "1000-2500", label: "₹1,000–2,500" },
  { id: "2500plus", label: "₹2,500+" },
];
const CUISINES = ["North Indian", "Japanese", "Pizza", "Italian", "Gujarati", "Steakhouse", "Pan Asian", "Seafood", "Healthy"];

export default function Explore() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { city, veg } = useSession();
  // Home's search box, cuisines and "See all" open this tab with a filter already set.
  const params = useLocalSearchParams<{ q?: string; cuisine?: string; sort?: string }>();
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [sort, setSort] = useState("");
  const [price, setPrice] = useState("");
  const [list, setList] = useState<Card[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A new filter from Home replaces the current ones (adjusted while rendering, not in an effect).
  const fromHome = params.q !== undefined || params.cuisine !== undefined || params.sort !== undefined ? JSON.stringify([params.q, params.cuisine, params.sort]) : "";
  const [applied, setApplied] = useState("");
  if (fromHome && fromHome !== applied) {
    setApplied(fromHome);
    setQ(params.q ?? "");
    setTyped(params.q ?? "");
    setCuisine(params.cuisine ?? "");
    setSort(params.sort ?? "");
  }

  useEffect(() => {
    let live = true;
    const p = new URLSearchParams({ city, veg: veg ? "1" : "0", q, cuisine, sort, price });
    api<{ restaurants: Card[] }>(`/api/app/restaurants?${p}`).then(
      (d) => live && (setList(d.restaurants), setError(null)),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [city, veg, q, cuisine, sort, price]);

  const header = (
    <View style={{ paddingTop: insets.top + 8, gap: 12, paddingBottom: 12 }}>
      <ScreenTitle>Explore</ScreenTitle>
      <Text style={{ fontSize: 15, color: t.muted, paddingHorizontal: 16, marginTop: -8 }}>
        {city}
        {veg ? " · Pure veg" : ""}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.field, borderRadius: 12, paddingHorizontal: 12, marginHorizontal: 16 }}>
        <Ionicons name="search" size={18} color={t.muted} />
        <TextInput
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => setQ(typed.trim())}
          placeholder="Restaurants, cuisines or areas"
          placeholderTextColor={t.muted}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={{ flex: 1, fontSize: 17, paddingVertical: 10, color: t.text }}
        />
        {typed.length > 0 && (
          <Pressable
            onPress={() => {
              setTyped("");
              setQ("");
            }}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={18} color={t.muted} />
          </Pressable>
        )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
        {SORTS.map((x) => (
          <Chip key={x.id} label={x.label} on={sort === x.id} onPress={() => setSort(x.id)} />
        ))}
        {PRICES.map((x) => (
          <Chip key={x.id} label={x.label} on={price === x.id} onPress={() => setPrice(price === x.id ? "" : x.id)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
        {CUISINES.map((c) => (
          <Chip key={c} label={c} on={cuisine === c} onPress={() => setCuisine(cuisine === c ? "" : c)} />
        ))}
      </ScrollView>
      {list && (
        <Text style={{ fontSize: 13, color: t.muted, paddingHorizontal: 16 }}>
          {list.length} {list.length === 1 ? "restaurant" : "restaurants"}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: t.bg }}
      data={list ?? []}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RestaurantCard r={item} style={{ marginHorizontal: 16, marginBottom: 14 }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        error ? (
          <Text style={{ color: t.muted, textAlign: "center", marginTop: 40 }}>{error}</Text>
        ) : list ? (
          <Text style={{ color: t.muted, textAlign: "center", marginTop: 40 }}>No restaurants match. Try fewer filters.</Text>
        ) : (
          <ActivityIndicator style={{ marginTop: 40 }} color={t.accent} />
        )
      }
      contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    />
  );
}
