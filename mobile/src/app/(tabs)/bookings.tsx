import { useCallback, useState } from "react";
import { Linking, Platform, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { SITE, api, fmtDate, fmtTime, img, type Booking } from "../../lib/api";
import { brand, fonts, shadow, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { Icon } from "../../components/Icon";
import { CancelButton, directionsTo, feeLabel } from "../../components/BookingBits";
import { PageSkeleton, Press, Segmented, SignInPrompt } from "../../components/ui";

/** My bookings, as on the website on phones: the next booking as a ticket, Upcoming / Past tabs. */
export default function Bookings() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const top = useTopBarHeight();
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

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const ios = Platform.OS === "ios";
  const upcoming = data?.upcoming ?? [];
  const past = data?.past ?? [];
  const [next, ...later] = upcoming;
  const list = tab === "past" ? past : later;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: top + 20, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          token ? (
            <RefreshControl
              refreshing={refreshing}
              progressViewOffset={top}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          ) : undefined
        }
      >
        <Text style={ios ? { fontSize: 34, fontWeight: "700", letterSpacing: -0.4, color: t.text } : { fontFamily: fonts.display, fontSize: 28, color: t.text }}>My bookings</Text>
        {!token ? (
          <SignInPrompt title="Sign in to see your bookings" text="Your upcoming tables and past visits, in one place." />
        ) : !data ? (
          error ? <Text style={{ marginTop: 16, color: t.red }}>{error}</Text> : <PageSkeleton />
        ) : (
          <>
            <Segmented
              ios={ios}
              style={{ marginTop: 16 }}
              items={[
                { id: "upcoming" as const, label: `Upcoming (${upcoming.length})` },
                { id: "past" as const, label: `Past (${past.length})` },
              ]}
              value={tab}
              onChange={setTab}
            />

            {tab === "upcoming" && next && <Ticket b={next} token={token} onChange={load} />}
            {tab === "upcoming" && later.length > 0 && <Text style={{ marginTop: 24, fontSize: 11, fontWeight: "600", letterSpacing: 1.6, color: t.muted }}>ALSO COMING UP</Text>}

            <View style={{ marginTop: 12, gap: 10 }}>
              {list.map((b) => (
                <Press
                  key={b.code}
                  onPress={() => router.push(`/booking/${b.code}`)}
                  scale={0.985}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, backgroundColor: t.card, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }}
                >
                  <Image source={img(b.restaurant.image_url, 56)} style={{ width: 56, height: 56, borderRadius: 12 }} contentFit="cover" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "600", color: t.text }}>
                      {b.restaurant.name}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 12, color: t.muted }}>
                      {fmtDate(b.date)} · {fmtTime(b.slot)} · {b.guests} {b.guests === 1 ? "guest" : "guests"}
                    </Text>
                  </View>
                  {b.status === "cancelled" || tab === "past" ? (
                    <View style={{ borderRadius: 999, backgroundColor: t.sand, paddingHorizontal: 10, paddingVertical: 4 }}>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: t.muted }}>{b.status === "cancelled" ? "Cancelled" : "Visited"}</Text>
                    </View>
                  ) : (
                    <Icon name="chevron-right" size={16} color={t.muted} />
                  )}
                </Press>
              ))}
            </View>

            {((tab === "upcoming" && !next) || (tab === "past" && !past.length)) && (
              <View style={{ marginTop: 56, alignItems: "center" }}>
                <Icon name="calendar-x" size={44} color={t.muted} />
                <Text style={{ marginTop: 12, fontFamily: fonts.display, fontSize: 20, color: t.text }}>{tab === "past" ? "No past bookings" : "No upcoming bookings"}</Text>
                <Text style={{ marginTop: 4, fontSize: 14, color: t.muted }}>Your next great meal is a few taps away.</Text>
                <Press onPress={() => router.navigate("/explore")} style={{ marginTop: 20, borderRadius: 999, backgroundColor: brand[600], paddingHorizontal: 24, paddingVertical: 10 }}>
                  <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>Find a table</Text>
                </Press>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <TopBar />
    </View>
  );
}

/** The next booking as a ticket: green header, the code over a torn edge, details and actions. */
function Ticket({ b, token, onChange }: { b: Booking; token: string; onChange: () => void }) {
  const t = useTheme();
  const fee = feeLabel(b);
  const facts: [string, string][] = [
    ["Date", fmtDate(b.date)],
    ["Time", fmtTime(b.slot)],
    ["Guests", String(b.guests)],
    ["Offer", b.discount_percent > 0 ? `Flat ${b.discount_percent}% off` : "None"],
    ...(fee ? ([["Booking fee", fee]] as [string, string][]) : []),
  ];
  return (
    <View style={[{ marginTop: 16, borderRadius: 20, backgroundColor: t.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }, shadow.card]}>
      <Press onPress={() => router.push(`/booking/${b.code}`)} scale={0.99} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: brand[600], padding: 16 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: brand.gold400, alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={20} color={brand[900]} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 18, color: "#fff" }}>Table confirmed</Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(255,255,255,0.75)" }}>
            {b.restaurant.name} · {b.restaurant.area}
          </Text>
        </View>
      </Press>
      <View style={{ paddingVertical: 12, alignItems: "center", borderBottomWidth: 2, borderStyle: "dashed", borderBottomColor: t.line }}>
        <Text style={{ fontSize: 10, fontWeight: "600", letterSpacing: 1.5, color: t.muted }}>BOOKING CODE</Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 24, fontWeight: "700", letterSpacing: 6, color: t.green }}>{b.code}</Text>
        <View style={{ position: "absolute", bottom: -12, left: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: t.bg }} />
        <View style={{ position: "absolute", bottom: -12, right: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: t.bg }} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 16, paddingVertical: 14, rowGap: 10 }}>
        {facts.map(([k, v]) => (
          <View key={k} style={{ width: "50%", paddingRight: 6 }}>
            <Text style={{ fontSize: 10, fontWeight: "600", letterSpacing: 0.9, color: t.muted }}>{k.toUpperCase()}</Text>
            <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>{v}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hair }}>
        <View style={{ flex: 1 }}>
          <Press onPress={() => Linking.openURL(directionsTo(b))} style={{ alignItems: "center", gap: 4, paddingVertical: 12 }}>
            <Icon name="navigation" size={20} color={t.green} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: t.green }}>Directions</Text>
          </Press>
        </View>
        <View style={{ flex: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: t.hair }}>
          <Press
            onPress={() => Share.share({ message: `My table at ${b.restaurant.name}\n${SITE}/bookings/${b.code}`, url: `${SITE}/bookings/${b.code}` }).catch(() => {})}
            style={{ alignItems: "center", gap: 4, paddingVertical: 12 }}
          >
            <Icon name="share" size={20} color={t.green} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: t.green }}>Share</Text>
          </Press>
        </View>
        {b.can_cancel && (
          <View style={{ flex: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: t.hair }}>
            <CancelButton code={b.code} token={token} onCancelled={onChange} />
          </View>
        )}
      </View>
    </View>
  );
}
