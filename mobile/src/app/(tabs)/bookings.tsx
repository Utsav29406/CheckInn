import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import Animated, { Easing, FadeInDown, LinearTransition, ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { SITE, api, fmtDate, fmtTime, img, type Booking } from "../../lib/api";
import { brand, fonts, shadow, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { Icon } from "../../components/Icon";
import { CancelButton, directionsTo, feeLabel } from "../../components/BookingBits";
import { PageSkeleton, Press, Segmented, SignInPrompt } from "../../components/ui";
import { enter } from "../../components/Page";
import { syncReminders } from "../../lib/notify";

const tap = () => Haptics.selectionAsync().catch(() => {});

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
  const [lastToken, setLastToken] = useState(token);
  if (token !== lastToken) {
    setLastToken(token);
    setData(null);
    setError(null);
  }
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const d = await api<{ upcoming: Booking[]; past: Booking[] }>("/api/app/bookings", { token });
      if (tokenRef.current !== token) return;
      setData(d);
      syncReminders(d.upcoming).catch(() => {});
      setError(null);
    } catch (e) {
      if (tokenRef.current !== token) return;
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
        <Animated.Text entering={FadeInDown.duration(500)} style={ios ? { fontSize: 34, fontWeight: "700", letterSpacing: -0.4, color: t.text } : { fontFamily: fonts.display, fontSize: 28, color: t.text }}>
          My bookings
        </Animated.Text>
        {!token ? (
          <SignInPrompt title="Sign in to see your bookings" text="Your upcoming tables and past visits, in one place." />
        ) : !data ? (
          error ? <Text style={{ marginTop: 16, color: t.red }}>{error}</Text> : <PageSkeleton />
        ) : (
          <>
            <Animated.View entering={enter(0)}>
            <Segmented
              ios={ios}
              style={{ marginTop: 16 }}
              items={[
                { id: "upcoming" as const, label: `Upcoming (${upcoming.length})` },
                { id: "past" as const, label: `Past (${past.length})` },
              ]}
              value={tab}
              onChange={(v) => {
                if (v !== tab) tap();
                setTab(v);
              }}
            />
            </Animated.View>

            {tab === "upcoming" && next && (
              <Animated.View entering={enter(1)} layout={LinearTransition.duration(300)}>
                <Ticket b={next} token={token} onChange={load} />
              </Animated.View>
            )}
            {tab === "upcoming" && later.length > 0 && (
              <Animated.Text entering={enter(2)} style={{ marginTop: 24, fontSize: 11, fontWeight: "600", letterSpacing: 1.6, color: t.muted }}>
                ALSO COMING UP
              </Animated.Text>
            )}

            <View style={{ marginTop: 12, gap: 10 }}>
              {list.map((b, i) => (
                <Animated.View key={`${tab}-${b.code}`} entering={enter(Math.min(i, 6) + (tab === "upcoming" ? 3 : 1))} layout={LinearTransition.duration(300)}>
                <Press
                  onPress={() => {
                    tap();
                    router.push(`/booking/${b.code}`);
                  }}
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
                </Animated.View>
              ))}
            </View>

            {((tab === "upcoming" && !next) || (tab === "past" && !past.length)) && (
              <Animated.View key={tab} entering={enter(1)} style={{ marginTop: 56, alignItems: "center" }}>
                <Floating>
                  <Icon name="calendar-x" size={44} color={t.muted} />
                </Floating>
                <Text style={{ marginTop: 12, fontFamily: fonts.display, fontSize: 20, color: t.text }}>{tab === "past" ? "No past bookings" : "No upcoming bookings"}</Text>
                <Text style={{ marginTop: 4, fontSize: 14, color: t.muted }}>Your next great meal is a few taps away.</Text>
                <Press
                  onPress={() => {
                    tap();
                    router.navigate("/explore");
                  }}
                  style={{ marginTop: 20, borderRadius: 999, backgroundColor: brand[600], paddingHorizontal: 24, paddingVertical: 10 }}
                >
                  <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>Find a table</Text>
                </Press>
              </Animated.View>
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
      <Press
        onPress={() => {
          tap();
          router.push(`/booking/${b.code}`);
        }}
        scale={0.99} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: brand[600], padding: 16 }}>
        <Animated.View entering={ZoomIn.springify().damping(12).delay(450)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: brand.gold400, alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={20} color={brand[900]} />
        </Animated.View>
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
          <Press
            onPress={() => {
              tap();
              Linking.openURL(directionsTo(b));
            }} style={{ alignItems: "center", gap: 4, paddingVertical: 12 }}>
            <Icon name="navigation" size={20} color={t.green} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: t.green }}>Directions</Text>
          </Press>
        </View>
        <View style={{ flex: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: t.hair }}>
          <Press
            onPress={() => {
              tap();
              Share.share({ message: `My table at ${b.restaurant.name}\n${SITE}/bookings/${b.code}`, url: `${SITE}/bookings/${b.code}` }).catch(() => {});
            }}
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

/** Gently bobs its child up and down, like the icons on the Offers and Club pages. */
function Floating({ children }: { children: React.ReactNode }) {
  const y = useSharedValue(0);
  useEffect(() => {
    const ease = Easing.inOut(Easing.sin);
    y.set(withRepeat(withSequence(withTiming(1, { duration: 1600, easing: ease }), withTiming(0, { duration: 1600, easing: ease })), -1));
  }, [y]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * y.value }] }));
  return <Animated.View style={a}>{children}</Animated.View>;
}
