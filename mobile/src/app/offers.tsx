import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import Animated from "react-native-reanimated";
import { api, ApiError, inr } from "../lib/api";
import { brand, fonts, shadow, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { Icon, type IconName } from "../components/Icon";
import { BackButton, enter, GreenHero } from "../components/Page";
import { ScratchCard, type ScratchCardView } from "../components/ScratchCard";
import { GreenGlow, Press, Spinner } from "../components/ui";

/*
 * Offers & scratch cards, as on the website's /offers: the guest's scratch cards to scratch with a finger, the offers
 * anyone can use (taken off the booking fee automatically) and how it works.
 */

type Offer = {
  id: number;
  title: string;
  benefit: string;
  kind: "flat" | "percent";
  value: number;
  min_guests: number;
  once_per_user: boolean;
  max_uses: number | null;
  valid_until: string | null;
  festive: boolean;
};
type Offers = { festival: { name: string; day: string; ends: string } | null; offers: Offer[]; cards: ScratchCardView[] | null; validDays: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (ymd: string) => {
  const d = new Date(`${ymd.slice(0, 10)}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
/** "₹50" / "25%" / "FREE", for the ticket stub. */
const stub = (o: Offer) => (o.kind === "flat" ? inr(o.value) : o.value >= 100 ? "FREE" : `${o.value}%`);

export default function OffersScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { token, signIn } = useSession();
  const [data, setData] = useState<Offers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [scratching, setScratching] = useState(false);

  const fetchOffers = useCallback(
    () =>
      api<Offers>("/api/app/offers", { token }).then(
        (d) => ({ data: d, error: null }),
        (e) => ({ data: null, error: e instanceof ApiError ? e.message : "Couldn't load the offers. Pull down to try again." }),
      ),
    [token],
  );
  const show = (r: { data: Offers | null; error: string | null }) => {
    if (r.data) setData(r.data);
    setError(r.error);
  };
  const load = useCallback(async () => show(await fetchOffers()), [fetchOffers]);

  // Loads again after signing in, so their scratch cards show.
  useEffect(() => {
    let live = true;
    fetchOffers().then((r) => live && show(r));
    return () => {
      live = false;
    };
  }, [fetchOffers]);

  const festival = data?.festival ?? null;
  const specials = data?.offers.filter((o) => o.festive) ?? [];
  const everyday = data?.offers.filter((o) => !o.festive) ?? [];
  const fresh = data?.cards?.filter((c) => !c.reveal).length ?? 0;
  const steps: { icon: IconName; title: string; text: string }[] = [
    { icon: "calendar-check", title: "Book a table", text: "Pick a restaurant, a time and your party size." },
    { icon: "percent", title: "Save automatically", text: "No codes to type: the best offer you qualify for comes off the booking fee." },
    {
      icon: "gift",
      title: "Scratch and win",
      text: `Book while signed in and pay the booking fee: your scratch card unlocks. Wins last ${data?.validDays ?? 30} days.`,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        scrollEnabled={!scratching}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={brand.gold400}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        {festival ? (
          <GreenHero
            top={insets.top}
            icon="sparkles"
            eyebrow={`Until ${shortDate(festival.ends)}`}
            title={festival.name}
            italic="specials"
            text="Light up the festival at the city's finest tables. Shagun from us on every booking."
          />
        ) : (
          <GreenHero
            top={insets.top}
            icon="gift"
            eyebrow="Offers & rewards"
            title="Save on every"
            italic="table"
            text="The best offer comes off automatically when you book, and every table you pay for earns a scratch card."
          />
        )}

        <View style={{ paddingHorizontal: 16 }}>
          {!data && !error && (
            <View style={{ marginTop: 24, height: 220, borderRadius: 20, backgroundColor: t.card, alignItems: "center", justifyContent: "center" }}>
              <Spinner size={22} color={t.green} />
            </View>
          )}
          {error && !data && (
            <View style={[{ marginTop: 24, borderRadius: 20, backgroundColor: t.card, padding: 24, alignItems: "center", gap: 12 }, shadow.sm]}>
              <Text style={{ fontSize: 15, color: t.muted, textAlign: "center" }}>{error}</Text>
              <Press onPress={load} style={{ borderRadius: 999, backgroundColor: brand[600], paddingHorizontal: 20, paddingVertical: 10 }}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>Try again</Text>
              </Press>
            </View>
          )}

          {specials.length > 0 && (
            <View style={{ marginTop: 24, gap: 12 }}>
              {specials.map((o, i) => (
                <Animated.View key={o.id} entering={enter(i)}>
                  <Ticket offer={o} />
                </Animated.View>
              ))}
            </View>
          )}

          {data && (
            <>
              <Animated.View entering={enter(1)} style={{ marginTop: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
                  <Icon name="sparkles" size={20} color={brand.gold500} />
                  <Text style={{ fontFamily: fonts.display, fontSize: 24, color: t.text, flexShrink: 1 }}>{festival ? `Your ${festival.name} scratch cards` : "Your scratch cards"}</Text>
                </View>
                {fresh > 0 && (
                  <View style={{ borderRadius: 999, backgroundColor: t.goldTint, paddingHorizontal: 12, paddingVertical: 4 }}>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: t.gold }}>{fresh} to scratch</Text>
                  </View>
                )}
              </Animated.View>

              {!data.cards ? (
                <Animated.View entering={enter(2)} style={{ marginTop: 14, borderRadius: 20, padding: 22, overflow: "hidden", gap: 14 }}>
                  <GreenGlow />
                  <Icon name="gift" size={36} color={brand.gold400} />
                  <View>
                    <Text style={{ fontFamily: fonts.display, fontSize: 20, lineHeight: 26, color: "#fff" }}>Every table you pay for earns a scratch card</Text>
                    <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.72)" }}>Sign in before you book to collect them. Win up to a free table booking.</Text>
                  </View>
                  <Press onPress={() => signIn().catch(() => false)} style={{ alignSelf: "flex-start", borderRadius: 12, backgroundColor: brand.gold400, paddingHorizontal: 20, paddingVertical: 10 }}>
                    <Text style={{ fontSize: 15, fontWeight: "700", color: brand[900] }}>Sign in</Text>
                  </Press>
                </Animated.View>
              ) : data.cards.length === 0 ? (
                <Animated.View entering={enter(2)} style={{ marginTop: 14, borderRadius: 20, borderWidth: 1, borderStyle: "dashed", borderColor: t.line, backgroundColor: t.card, padding: 28, alignItems: "center" }}>
                  <Icon name="gift" size={36} color={brand.gold500} />
                  <Text style={{ marginTop: 10, fontSize: 16, fontWeight: "600", color: t.text }}>No scratch cards yet</Text>
                  <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: t.muted, textAlign: "center" }}>Book a table and pay the booking fee: your card appears here.</Text>
                  <Press onPress={() => router.navigate("/explore")} style={{ marginTop: 16, borderRadius: 12, backgroundColor: brand[600], paddingHorizontal: 20, paddingVertical: 11 }}>
                    <Text style={{ fontSize: 15, fontWeight: "600", color: "#fff" }}>Find a table</Text>
                  </Press>
                </Animated.View>
              ) : (
                <View style={{ marginTop: 14, gap: 22 }}>
                  {festival && <Text style={{ marginTop: -6, fontSize: 14, color: t.muted }}>Through {festival.name}, cards hide shagun of ₹51, ₹101 or ₹251, or a free table booking.</Text>}
                  {data.cards.map((c, i) => (
                    <Animated.View key={c.id} entering={enter(2 + i)}>
                      <ScratchCard card={c} festive={Boolean(festival)} onScratching={setScratching} />
                      <Text style={{ marginTop: 8, textAlign: "center", fontSize: 12, color: t.muted }}>
                        From your table at{" "}
                        <Text onPress={() => router.push(`/booking/${c.bookingCode}`)} style={{ fontWeight: "600", color: t.text }}>
                          {c.restaurantName}
                        </Text>
                      </Text>
                    </Animated.View>
                  ))}
                </View>
              )}

              <Animated.Text entering={enter(4)} style={{ marginTop: 40, fontFamily: fonts.display, fontSize: 24, color: t.text }}>
                {festival ? "More offers" : "Offers for everyone"}
              </Animated.Text>
              {everyday.length === 0 ? (
                <Text style={{ marginTop: 10, fontSize: 15, color: t.muted }}>No open offers right now. Check back soon.</Text>
              ) : (
                <View style={{ marginTop: 14, gap: 12 }}>
                  {everyday.map((o, i) => (
                    <Animated.View key={o.id} entering={enter(5 + i)}>
                      <Ticket offer={o} />
                    </Animated.View>
                  ))}
                </View>
              )}

              <Animated.View
                entering={enter(6)}
                style={[{ marginTop: 40, borderRadius: 24, backgroundColor: t.card, padding: 20, gap: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }, shadow.sm]}
              >
                {steps.map((s, i) => (
                  <View key={s.title} style={{ flexDirection: "row", gap: 14 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.brand50, alignItems: "center", justifyContent: "center" }}>
                      <Icon name={s.icon} size={20} color={t.green} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: "600", color: t.text }}>
                        {i + 1}. {s.title}
                      </Text>
                      <Text style={{ marginTop: 2, fontSize: 14, lineHeight: 20, color: t.muted }}>{s.text}</Text>
                    </View>
                  </View>
                ))}
              </Animated.View>
              <Text style={{ marginTop: 14, textAlign: "center", fontSize: 12, lineHeight: 17, color: t.muted }}>
                Offers take money off the table booking fee. One offer per booking, always the best one you qualify for.
              </Text>
            </>
          )}
        </View>
      </ScrollView>
      <BackButton top={insets.top} />
    </View>
  );
}

/** An offer as a tear-off ticket: the benefit on the stub, the details beside it. */
function Ticket({ offer: o }: { offer: Offer }) {
  const t = useTheme();
  const notes = [
    o.min_guests > 1 && `${o.min_guests}+ guests`,
    o.once_per_user && "Once per guest",
    o.max_uses && `First ${o.max_uses} bookings`,
    o.valid_until && `Until ${shortDate(o.valid_until)}`,
  ].filter(Boolean) as string[];
  return (
    <View style={[{ flexDirection: "row", borderRadius: 18, backgroundColor: t.card, overflow: "hidden", borderWidth: o.festive ? 1 : StyleSheet.hairlineWidth, borderColor: o.festive ? brand.gold400 : t.hair }, shadow.sm]}>
      <View style={{ width: 104, backgroundColor: o.festive ? brand[900] : brand[600], alignItems: "center", justifyContent: "center", paddingVertical: 18 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, color: brand.gold300 }}>{stub(o)}</Text>
        <Text style={{ fontSize: 10, fontWeight: "700", letterSpacing: 1.6, color: "rgba(255,255,255,0.7)" }}>{o.kind === "percent" && o.value >= 100 ? "BOOKING" : "OFF"}</Text>
        {/* The notches of the tear-off line. */}
        <View style={{ position: "absolute", right: -10, top: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: t.bg }} />
        <View style={{ position: "absolute", right: -10, bottom: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: t.bg }} />
      </View>
      <View style={{ position: "absolute", left: 104, top: 12, bottom: 12, justifyContent: "space-between" }}>
        {Array.from({ length: 9 }, (_, i) => (
          <View key={i} style={{ width: 2, height: 5, borderRadius: 1, backgroundColor: t.line }} />
        ))}
      </View>
      <View style={{ flex: 1, padding: 16, paddingLeft: 18 }}>
        {o.festive && <Text style={{ marginBottom: 2, fontSize: 10, fontWeight: "700", letterSpacing: 1.6, color: t.gold }}>FESTIVAL SPECIAL</Text>}
        <Text style={{ fontFamily: fonts.display, fontSize: 17, lineHeight: 22, color: t.text }}>{o.title}</Text>
        <Text style={{ marginTop: 2, fontSize: 13, color: t.muted }}>{o.benefit}</Text>
        {notes.length > 0 && <Text style={{ marginTop: 6, fontSize: 12, color: t.muted }}>{notes.join("  ·  ")}</Text>}
        <Press onPress={() => router.navigate("/explore")} scale={0.98} style={{ marginTop: 8, alignSelf: "flex-start" }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: t.green }}>Book a table →</Text>
        </Press>
      </View>
    </View>
  );
}
