import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, fmtDate, fmtTime, img, type Booking } from "../../lib/api";
import { brand, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { Button, ScreenTitle, SignInPrompt } from "../../components/ui";

export default function Bookings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { token } = useSession();
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [data, setData] = useState<{ upcoming: Booking[]; past: Booking[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setData(await api<{ upcoming: Booking[]; past: Booking[] }>("/api/app/bookings", { token }));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [token]);

  // Fresh every time the tab is opened, so a new or cancelled table shows straight away.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!token) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 8 }}>
        <ScreenTitle>Bookings</ScreenTitle>
        <SignInPrompt title="Your tables, in one place" text="Sign in to see your upcoming and past bookings." />
      </View>
    );
  }

  const list = data?.[tab] ?? [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 100 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor={t.accent}
        />
      }
    >
      <ScreenTitle>Bookings</ScreenTitle>
      <View style={{ flexDirection: "row", marginHorizontal: 16, marginTop: 12, backgroundColor: t.field, borderRadius: 10, padding: 2 }}>
        {(["upcoming", "past"] as const).map((k) => (
          <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: "center", backgroundColor: tab === k ? t.card : "transparent" }}>
            <Text style={{ fontSize: 14, fontWeight: tab === k ? "600" : "500", color: t.text }}>
              {k === "upcoming" ? "Upcoming" : "Past & cancelled"}
              {data ? ` (${data[k].length})` : ""}
            </Text>
          </Pressable>
        ))}
      </View>

      {!data && !error && <ActivityIndicator style={{ marginTop: 40 }} color={t.accent} />}
      {error && !data && <Text style={{ color: t.muted, textAlign: "center", marginTop: 40 }}>{error}</Text>}
      {data && list.length === 0 && (
        <View style={{ alignItems: "center", marginTop: 60, paddingHorizontal: 32, gap: 8 }}>
          <Ionicons name="calendar-outline" size={48} color={t.muted} />
          <Text style={{ fontSize: 18, fontWeight: "700", color: t.text }}>{tab === "upcoming" ? "No upcoming tables" : "Nothing here yet"}</Text>
          <Text style={{ color: t.muted, textAlign: "center" }}>Your next great meal is a few taps away.</Text>
          {tab === "upcoming" && <Button label="Find a table" onPress={() => router.navigate("/explore")} style={{ alignSelf: "stretch", marginTop: 10 }} />}
        </View>
      )}

      <View style={{ gap: 12, padding: 16 }}>
        {list.map((b) => (
          <Pressable
            key={b.code}
            onPress={() => router.push(`/booking/${b.code}`)}
            style={({ pressed }) => ({ flexDirection: "row", backgroundColor: t.card, borderRadius: 18, overflow: "hidden", borderWidth: 0.5, borderColor: t.line, opacity: tab === "past" ? 0.75 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}
          >
            <Image source={img(b.restaurant.image_url)} style={{ width: 96 }} contentFit="cover" />
            <View style={{ flex: 1, padding: 12, gap: 3 }}>
              <Text style={{ fontSize: 16, fontWeight: "600", color: t.text }} numberOfLines={1}>
                {b.restaurant.name}
              </Text>
              <Text style={{ fontSize: 13, color: t.muted }} numberOfLines={1}>
                {b.restaurant.area}, {b.restaurant.city}
              </Text>
              <Text style={{ fontSize: 14, fontWeight: "600", color: t.text, marginTop: 4 }}>
                {fmtDate(b.date)} · {fmtTime(b.slot)} · {b.guests} {b.guests === 1 ? "guest" : "guests"}
              </Text>
              {b.status === "cancelled" && <Text style={{ fontSize: 12, fontWeight: "700", color: brand.nonveg }}>Cancelled</Text>}
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.muted} style={{ alignSelf: "center", marginRight: 10 }} />
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
