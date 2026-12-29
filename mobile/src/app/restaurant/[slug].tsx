import { useEffect, useState } from "react";
import { Dimensions, Linking, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { WebView } from "react-native-webview";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SITE, api, fmtTime, img, inr, type RestaurantDetail } from "../../lib/api";
import { brand, fonts, shadow, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { openWeb } from "../../lib/web";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { FoodMark } from "../../components/FoodMark";
import { Icon, Star, type IconName } from "../../components/Icon";
import { BookingSheet } from "../../components/BookingSheet";
import { Bone, Press, RestaurantCard, Segmented } from "../../components/ui";

/** Google Maps directions: to the exact pin when there is one, otherwise a search for the address (as on the website). */
const directions = (name: string, address: string, lat: number | null, lng: number | null) =>
  lat != null && lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`;

/** A restaurant's page, as on the website on phones. */
export default function RestaurantScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const top = useTopBarHeight();
  const params = useLocalSearchParams<{ slug: string; date?: string; slot?: string }>();
  const { token, veg } = useSession();
  const [d, setD] = useState<RestaurantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"about" | "highlights">("about");
  // Opened from an open-table chip: the booking sheet starts open on that time.
  const [sheet, setSheet] = useState(Boolean(params.slot));
  const [pick, setPick] = useState({ date: params.date, slot: params.slot });

  useEffect(() => {
    let live = true;
    api<RestaurantDetail>(`/api/app/restaurants/${encodeURIComponent(params.slug)}${veg ? "?veg=1" : ""}`, { token }).then(
      (x) => live && setD(x),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [params.slug, token, veg]);

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ paddingTop: top }}>
          {error ? (
            <Text style={{ margin: 24, color: t.red }}>{error}</Text>
          ) : (
            <>
              <Bone style={{ height: 256, borderRadius: 0 }} />
              <View style={{ padding: 16 }}>
                <Bone style={{ height: 36, width: "75%" }} />
                <Bone style={{ height: 16, width: "50%", marginTop: 12 }} />
                <View style={{ flexDirection: "row", gap: 12, marginTop: 24 }}>
                  {[0, 1, 2].map((i) => (
                    <Bone key={i} style={{ height: 64, flex: 1 }} />
                  ))}
                </View>
                <Bone style={{ height: 96, marginTop: 24 }} />
              </View>
            </>
          )}
        </View>
        <TopBar />
      </View>
    );
  }

  const r = d.restaurant;
  const cuisines = r.cuisines.split(",").map((c) => c.trim());
  const dir = directions(r.name, r.address, r.latitude, r.longitude);
  const openAt = (date: string, slot: string) => {
    setPick({ date, slot });
    setSheet(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, paddingBottom: insets.bottom + 110 }} contentInsetAdjustmentBehavior="never">
        <View style={{ height: 288, overflow: "hidden", backgroundColor: "#121614" }}>
          <KenBurns uri={img(r.image_url, Dimensions.get("window").width * 1.15)} />
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="hero" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor="#121614" stopOpacity={1} />
                <Stop offset="0.5" stopColor="#121614" stopOpacity={0.3} />
                <Stop offset="1" stopColor="#121614" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#hero)" />
          </Svg>
          <View style={{ position: "absolute", left: 16, right: 16, top: 16, flexDirection: "row", justifyContent: "space-between" }}>
            <HeroButton icon="chevron-left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
            <HeroButton icon="share" size={18} label="Share" onPress={() => Share.share({ message: `${r.name}\n${SITE}/restaurants/${r.slug}`, url: `${SITE}/restaurants/${r.slug}` }).catch(() => {})} />
          </View>
        </View>

        <View style={{ marginTop: -24, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: t.bg, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 32 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <FoodMark type={r.food_type} size={14} />
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 11, fontWeight: "600", letterSpacing: 1.6, color: t.gold }}>
              {[r.food_type === "veg" ? "Pure veg" : "Non-veg", ...cuisines].join(" · ").toUpperCase()}
            </Text>
          </View>
          <Text style={{ marginTop: 4, fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: t.text }}>{r.name}</Text>
          <View style={{ marginTop: 4, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Star size={16} />
            <Text style={{ fontSize: 14, color: t.muted, flexShrink: 1 }} numberOfLines={1}>
              <Text style={{ fontWeight: "700", color: t.text }}>{r.rating.toFixed(1)}</Text> ({(r.reviews_count ?? 0).toLocaleString("en-IN")} reviews) · {r.area}
            </Text>
          </View>

          <View style={{ marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Fact icon="clock" label="Open">
              {r.hours.map((h) => (
                <Text key={h} style={{ fontSize: 14, fontWeight: "600", color: t.text, lineHeight: 19 }}>
                  {h}
                </Text>
              ))}
            </Fact>
            <Fact icon="rupee" label="Price">
              <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>{inr(r.price_for_two)}</Text>
              <Text style={{ fontSize: 14, color: t.muted }}>for two</Text>
            </Fact>
            <Fact icon="map-pin" label="Address" wide>
              <Text style={{ fontSize: 14, fontWeight: "600", color: t.text, lineHeight: 19 }}>{r.address}</Text>
              <Text onPress={() => Linking.openURL(dir)} style={{ marginTop: 4, fontSize: 12, fontWeight: "600", color: t.green }}>
                Get directions
              </Text>
            </Fact>
          </View>

          {d.open && d.open.slots.length > 0 && (
            <View style={{ marginTop: 16, borderRadius: 16, backgroundColor: t.brand50, padding: 16 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>Open tables {d.open.today ? "today" : "tomorrow"}</Text>
              <View style={{ marginTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {d.open.slots.map((s) => (
                  <Press key={s} onPress={() => openAt(d.open!.date, s)} style={{ borderRadius: 8, borderWidth: 1, borderColor: t.dark ? t.green : brand[600], backgroundColor: t.card, paddingHorizontal: 12, paddingVertical: 6 }}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: t.green }}>{fmtTime(s)}</Text>
                  </Press>
                ))}
              </View>
            </View>
          )}

          {r.discount_percent > 0 && (
            <View style={{ marginTop: 20, flexDirection: "row", alignItems: "center", gap: 16, borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: brand.gold500, backgroundColor: t.goldTint20, padding: 20 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 30, color: t.gold }}>{r.discount_percent + r.member_extra}%</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "600", fontSize: 16, color: t.text }}>Flat {r.discount_percent}% off the total bill with every CheckInn booking</Text>
                <Text style={{ marginTop: 2, fontSize: 14, color: t.muted }}>
                  {r.member_extra ? (
                    `Includes your extra ${r.member_extra}% club member discount.`
                  ) : (
                    <>
                      Club members get up to 15% extra.{" "}
                      <Text onPress={() => openWeb("/membership")} style={{ fontWeight: "600", color: t.green, textDecorationLine: "underline" }}>
                        Join the club
                      </Text>
                    </>
                  )}
                </Text>
              </View>
            </View>
          )}

          <Segmented
            style={{ marginTop: 24 }}
            items={[{ id: "about" as const, label: "About" }, ...(r.highlights.length ? [{ id: "highlights" as const, label: "Highlights" }] : [])]}
            value={tab}
            onChange={setTab}
          />
          <View style={{ paddingTop: 16 }}>
            {tab === "about" ? (
              <View>
                <Text style={{ fontSize: 16, lineHeight: 26, color: t.ink80 }}>{r.description}</Text>
                <View style={{ marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {cuisines.map((c) => (
                    <Press
                      key={c}
                      onPress={() => router.navigate({ pathname: "/explore", params: { cuisine: c } })}
                      style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, backgroundColor: t.sand, paddingHorizontal: 14, paddingVertical: 6 }}
                    >
                      <Icon name="utensils" size={14} color={t.text} />
                      <Text style={{ fontSize: 14, color: t.text }}>{c}</Text>
                    </Press>
                  ))}
                </View>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {r.highlights.map((h) => (
                  <View key={h} style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12, backgroundColor: t.card, paddingHorizontal: 16, paddingVertical: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }}>
                    {/pure veg/i.test(h) ? <Icon name="leaf" size={16} color={t.dark ? "#86e0ad" : "#047857"} /> : <Icon name="check" size={16} color={t.green} />}
                    <Text style={{ flex: 1, fontSize: 16, color: t.text }}>{h}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {r.latitude != null && r.longitude != null && (
            <View>
              <Text style={{ marginTop: 32, fontFamily: fonts.display, fontSize: 20, color: t.text }}>Location</Text>
              <View pointerEvents="none" style={{ marginTop: 16, height: 256, borderRadius: 16, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair, backgroundColor: t.sand }}>
                <LateMap lat={r.latitude} lng={r.longitude} />
              </View>
              <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
                  <Icon name="map-pin" size={16} color={t.green} />
                  <Text numberOfLines={2} style={{ fontSize: 14, color: t.muted, flexShrink: 1 }}>
                    {r.address}
                  </Text>
                </View>
                <Text onPress={() => Linking.openURL(dir)} style={{ fontSize: 14, fontWeight: "600", color: t.green }}>
                  Get directions
                </Text>
              </View>
            </View>
          )}
        </View>

        {d.similar.length > 0 && (
          <View style={{ backgroundColor: t.dark ? "rgba(26,36,33,0.6)" : "rgba(239,234,223,0.6)", paddingVertical: 40, paddingHorizontal: 16 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 24, color: t.text }}>More in {r.city}</Text>
            <View style={{ marginTop: 24, gap: 16 }}>
              {d.similar.map((s) => (
                <RestaurantCard key={s.id} r={s} />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* iPhone's swipe back works from anywhere on the screen, so with the sheet open it would take slide to book. */}
      <Stack.Screen options={{ gestureEnabled: !sheet }} />
      <BookBar fee={r.booking_fee} onBook={() => setSheet(true)} />
      <TopBar />
      <BookingSheet open={sheet} onClose={() => setSheet(false)} d={d} initialDate={pick.date} initialSlot={pick.slot} />
    </View>
  );
}

/** The photo slowly zooms in and out (animate-ken-burns, 20s each way). */
function KenBurns({ uri }: { uri: string }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.set(withRepeat(withTiming(1, { duration: 20000, easing: Easing.inOut(Easing.ease) }), -1, true));
  }, [s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1.05 + 0.1 * s.value }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={uri} style={{ flex: 1, opacity: 0.8 }} contentFit="cover" transition={250} />
    </Animated.View>
  );
}

function HeroButton({ icon, size = 20, label, onPress }: { icon: IconName; size?: number; label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} label={label} scale={0.92} style={[{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" }, shadow.sm]}>
      <Icon name={icon} size={size} color="#121614" />
    </Press>
  );
}

function Fact({ icon, label, wide, children }: { icon: IconName; label: string; wide?: boolean; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ width: wide ? "100%" : "48.4%", borderRadius: 16, backgroundColor: t.card, paddingHorizontal: 14, paddingVertical: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name={icon} size={14} color={t.green} />
        <Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.9, color: t.muted }}>{label.toUpperCase()}</Text>
      </View>
      <View style={{ marginTop: 4 }}>{children}</View>
    </View>
  );
}

/** The floating "Book a table" capsule: frosted glass, rises into place as the page opens (bar-rise). */
function BookBar({ fee, onBook }: { fee: number; onBook: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withDelay(120, withTiming(1, { duration: 500, easing: Easing.bezier(0.2, 0.8, 0.2, 1) })));
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 96 }] }));
  return (
    <Animated.View style={[{ position: "absolute", left: 16, right: 16, bottom: Math.max(8, insets.bottom - 12), zIndex: 40 }, style]}>
      <View
        style={[
          {
            height: 64,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            borderRadius: 999,
            paddingLeft: 22,
            paddingRight: 6,
            backgroundColor: t.dark ? "rgba(21,30,27,0.94)" : "rgba(255,255,255,0.96)",
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: t.dark ? "rgba(255,255,255,0.1)" : "rgba(6,31,25,0.1)",
          },
          { shadowColor: "#061f19", shadowOpacity: t.dark ? 0.7 : 0.32, shadowRadius: 18, shadowOffset: { width: 0, height: 12 } },
        ]}
      >
        <View>
          <Text style={{ fontSize: 12, color: t.dark ? "#b4bdb8" : "#3c4440" }}>Booking fee</Text>
          <Text style={{ fontSize: 12, color: t.dark ? "#b4bdb8" : "#3c4440" }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: t.text }}>{inr(fee)}</Text> / guest
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Press onPress={onBook} style={{ height: 52, borderRadius: 999, backgroundColor: brand[600], alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontSize: 17, fontWeight: "600" }}>Book a table</Text>
          </Press>
        </View>
      </View>
    </Animated.View>
  );
}

/** The Google map loads once the page has slid in: loading a web page during the slide made it stutter. */
function LateMap({ lat, lng }: { lat: number; lng: number }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShow(true), 700);
    return () => clearTimeout(id);
  }, []);
  if (!show) return null;
  return <WebView source={{ uri: `https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed` }} style={{ flex: 1, backgroundColor: "transparent" }} scrollEnabled={false} />;
}
