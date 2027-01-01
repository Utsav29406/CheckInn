import { useCallback, useEffect, useState } from "react";
import { ActionSheetIOS, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import Animated, { LinearTransition } from "react-native-reanimated";
import { getHome, img, inr, type HomeData } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { nonVegOnScreen, useSession } from "../../lib/session";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { FoodMark } from "../../components/FoodMark";
import { Icon, Star } from "../../components/Icon";
import { Bone, GreenGlow, OpenSlotLinks, Press, SectionHead, Sheet, VegNote, vegBack, vegFold } from "../../components/ui";

const CITIES = ["Ahmedabad", "Mumbai", "Delhi", "Bengaluru", "Pune", "Surat"];
const move = LinearTransition.duration(400);

/** The phone home screen, as on the website installed from Safari. */
export default function Home() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const top = useTopBarHeight();
  const { city, setCity, veg } = useSession();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [citySheet, setCitySheet] = useState(false);
  // On for a moment after Veg mode is turned off, so the non-veg places coming back slide in.
  const [back, setBack] = useState(false);
  const [prevVeg, setPrevVeg] = useState(veg);
  if (prevVeg !== veg) {
    setPrevVeg(veg);
    setBack(!veg);
  }
  useEffect(() => {
    if (!back) return;
    const id = setTimeout(() => setBack(false), 2500);
    return () => clearTimeout(id);
  }, [back]);

  useEffect(() => {
    let live = true;
    getHome(city, veg).then(
      (d) => {
        if (!live) return;
        setData(d);
        setError(null);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [city, veg]);

  // For Veg mode's message: how many non-veg places this screen shows.
  useFocusEffect(
    useCallback(() => {
      nonVegOnScreen.count = data ? [...data.offers, ...data.popular].filter((r) => r.food_type === "nonveg").length : 0;
    }, [data]),
  );

  const explore = (params: Record<string, string>) => router.navigate({ pathname: "/explore", params: { city, ...params, at: String(Date.now()) } });
  const enterBack = (food: string) => (back && food === "nonveg" ? vegBack : undefined);
  const leave = (food: string, i: number) => (veg && food === "nonveg" ? vegFold(i) : undefined);

  const pickCity = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions({ title: "Dining in", options: [...CITIES, "Cancel"], cancelButtonIndex: CITIES.length }, (i) => i < CITIES.length && setCity(CITIES[i]));
    } else {
      setCitySheet(true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, paddingBottom: insets.bottom + 100 }} keyboardShouldPersistTaps="handled" automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never">
        <Pressable onPress={pickCity} style={{ paddingHorizontal: 16, paddingTop: 16, alignSelf: "flex-start" }} accessibilityLabel="City">
          <Text style={{ fontSize: 11, color: t.muted }}>Dining in</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: t.text }}>{city}</Text>
            <Icon name="chevron-down" size={16} color={t.green} />
          </View>
        </Pressable>

        <Text style={{ marginHorizontal: 16, marginTop: 16, fontFamily: fonts.display, fontSize: 28, lineHeight: 35, color: t.text }}>
          Where are you eating <Text style={{ fontFamily: fonts.displayItalic, color: t.green }}>tonight?</Text>
        </Text>

        <View style={{ marginHorizontal: 16, marginTop: 16, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, backgroundColor: t.field, paddingHorizontal: 10 }}>
          <Icon name="search" size={18} color="#8a8a8e" />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Restaurants, cuisines or areas"
            placeholderTextColor="#8a8a8e"
            returnKeyType="search"
            onSubmitEditing={() => q.trim() && explore({ q: q.trim() })}
            style={{ flex: 1, paddingVertical: 8, fontSize: 17, color: t.text }}
            accessibilityLabel="Search restaurants"
          />
        </View>

        {veg ? (
          <VegNote style={{ marginHorizontal: 16, marginTop: 12 }} />
        ) : (
          <View style={{ marginHorizontal: 16, marginTop: 12, flexDirection: "row", gap: 8 }}>
            {(["veg", "nonveg"] as const).map((f) => (
              <Press key={f} onPress={() => explore({ food: f })} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, backgroundColor: t.card, paddingHorizontal: 14, paddingVertical: 6 }}>
                <FoodMark type={f} size={14} />
                <Text style={{ fontSize: 13, fontWeight: "500", color: t.text }}>{f === "veg" ? "Pure veg" : "Non-veg"}</Text>
              </Press>
            ))}
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingHorizontal: 16, paddingBottom: 4 }} style={{ marginTop: 20 }}>
          {(data?.cuisines ?? Array.from({ length: 6 }, (_, i) => ({ name: String(i), image: "" }))).map((c) => (
            <Press key={c.name} onPress={() => data && explore({ cuisine: c.name })} style={{ width: 64, alignItems: "center", gap: 6 }}>
              <View style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 3, borderColor: t.dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)", alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: t.dark ? t.card : "#fff", overflow: "hidden", backgroundColor: t.sand }}>
                  {c.image ? <Image source={img(c.image, 60)} style={{ flex: 1 }} contentFit="cover" transition={200} /> : null}
                </View>
              </View>
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "600", color: t.text, textAlign: "center" }}>
                {data ? c.name : " "}
              </Text>
            </Press>
          ))}
        </ScrollView>

        {error && !data && <Text style={{ margin: 16, color: t.red }}>{error}</Text>}
        {!data && !error && (
          <View style={{ paddingHorizontal: 16 }}>
            <Bone style={{ height: 24, width: "50%", marginTop: 28 }} />
            <Bone style={{ height: 190, marginTop: 12 }} />
            <Bone style={{ height: 24, width: "50%", marginTop: 28 }} />
            {[0, 1, 2].map((i) => (
              <Bone key={i} style={{ height: 104, marginTop: 12 }} />
            ))}
          </View>
        )}

        {data && data.offers.length > 0 && (
          <>
            <SectionHead title="Tonight's offers" onSeeAll={() => explore({ sort: "offers" })} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={262} decelerationRate="fast" contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingBottom: 4 }}>
              {data.offers.map((r, i) => (
                <Animated.View key={r.id} layout={move} entering={enterBack(r.food_type)} exiting={leave(r.food_type, i)}>
                  <Press
                    onPress={() => router.push(`/restaurant/${r.slug}`)}
                    style={{ width: 250, borderRadius: 16, overflow: "hidden", backgroundColor: t.card, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }}
                  >
                    <View style={{ height: 128 }}>
                      <Image source={img(r.image_url, 250)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                      <View style={{ position: "absolute", left: 10, top: 10, borderRadius: 8, backgroundColor: brand.gold300, paddingHorizontal: 8, paddingVertical: 4 }}>
                        <Text style={{ fontSize: 11, fontWeight: "700", color: brand[900] }}>Flat {r.discount_percent}% off</Text>
                      </View>
                    </View>
                    <View style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
                      <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "600", color: t.text }}>
                        {r.name}
                      </Text>
                      <View style={{ marginTop: 2, flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Star size={14} />
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: t.muted }}>
                          <Text style={{ fontWeight: "700", color: t.text }}>{r.rating.toFixed(1)}</Text> · {r.area} · {inr(r.price_for_two)} for two
                        </Text>
                      </View>
                    </View>
                  </Press>
                </Animated.View>
              ))}
            </ScrollView>
          </>
        )}

        {data && (
          <>
            <SectionHead title={`Popular in ${data.city}`} onSeeAll={() => explore({ sort: "rating" })} />
            <View style={{ gap: 12, paddingHorizontal: 16 }}>
              {data.popular.map((r, i) => (
                <Animated.View
                  key={r.id}
                  layout={move}
                  entering={enterBack(r.food_type)}
                  exiting={leave(r.food_type, i)}
                  style={{ flexDirection: "row", gap: 12, borderRadius: 16, backgroundColor: t.card, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }}
                >
                  <Pressable onPress={() => router.push(`/restaurant/${r.slug}`)} style={{ width: 84, height: 84, borderRadius: 12, overflow: "hidden" }}>
                    <Image source={img(r.image_url, 84)} style={{ flex: 1 }} contentFit="cover" transition={200} />
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Pressable onPress={() => router.push(`/restaurant/${r.slug}`)}>
                      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
                          <FoodMark type={r.food_type} size={14} />
                          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: "600", color: t.text }}>
                            {r.name}
                          </Text>
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                          <Star size={14} />
                          <Text style={{ fontSize: 12, fontWeight: "700", color: t.text }}>{r.rating.toFixed(1)}</Text>
                        </View>
                      </View>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: t.muted }}>
                        {r.cuisines} · {r.area}
                      </Text>
                    </Pressable>
                    {r.open && <OpenSlotLinks slug={r.slug} open={r.open} label={false} style={{ marginTop: 8 }} />}
                  </View>
                </Animated.View>
              ))}
            </View>

            <Press onPress={() => router.push("/club")} style={{ marginHorizontal: 16, marginTop: 28, borderRadius: 20, padding: 20, overflow: "hidden" }}>
              <GreenGlow />
              <View style={{ position: "absolute", right: 16, top: 16 }}>
                <Icon name="crown" size={32} color={brand.gold400} />
              </View>
              <Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 1.6, color: brand.gold400 }}>CHECKINN CLUB</Text>
              <Text style={{ marginTop: 4, fontFamily: fonts.display, fontSize: 20, lineHeight: 26, color: "#fff", paddingRight: 40 }}>Up to 15% extra off at partner restaurants</Text>
              <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.75)" }}>Priority prime-time tables and members-only tasting nights. From ₹999 a year.</Text>
              <View style={{ marginTop: 12, alignSelf: "flex-start", borderRadius: 999, backgroundColor: brand.gold400, paddingHorizontal: 16, paddingVertical: 8 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: brand[900] }}>See plans</Text>
              </View>
            </Press>

            <Press
              onPress={() => router.push("/offers")}
              style={{ marginHorizontal: 16, marginTop: 16, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, backgroundColor: t.goldTint, paddingHorizontal: 16, paddingVertical: 14, borderWidth: 1, borderColor: "rgba(214,191,138,0.4)" }}
            >
              <Icon name="gift" size={24} color={t.dark ? brand.gold400 : brand.gold600} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: t.text }}>Offers & scratch cards</Text>
                <Text style={{ fontSize: 14, color: t.muted }}>Offers taken off when you book, and a scratch card for every table you pay for</Text>
              </View>
              <Icon name="chevron-right" size={16} color={t.muted} />
            </Press>

            <Press
              onPress={() => router.push("/partner")}
              style={{ marginHorizontal: 16, marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 16, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingHorizontal: 16, paddingVertical: 14 }}
            >
              <Text style={{ fontSize: 14, color: t.text }}>
                <Text style={{ fontWeight: "700" }}>Own a restaurant?</Text> <Text style={{ color: t.muted }}>Partner with CheckInn</Text>
              </Text>
              <Icon name="chevron-right" size={16} color={t.muted} />
            </Press>
          </>
        )}
      </ScrollView>
      <TopBar />
      <Sheet open={citySheet} onClose={() => setCitySheet(false)} label="Dining in">
        <View style={{ paddingTop: 4 }}>
          {CITIES.map((c, i) => (
            <Pressable
              key={c}
              onPress={() => {
                setCity(c);
                setCitySheet(false);
              }}
              style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: t.hair }}
            >
              <Text style={{ fontSize: 16, fontWeight: c === city ? "700" : "500", color: c === city ? t.green : t.text }}>{c}</Text>
              {c === city && <Icon name="check" size={18} color={t.green} />}
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );
}
