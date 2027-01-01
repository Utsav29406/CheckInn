import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, router } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { api, ApiError, inr } from "../lib/api";
import { brand, fonts, shadow, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { openWeb } from "../lib/web";
import { useFx } from "../components/Fx";
import { Icon } from "../components/Icon";
import { CheckInnPay } from "../components/CheckInnPay";
import { Press, Spinner } from "../components/ui";

/*
 * The CheckInn Club, as on the website's membership page: the green and gold hero, the three plans with the member's
 * own marked, joining or upgrading with CheckInn Pay, and the questions.
 */

type Plan = { tier: string; name: string; price: number; extra: number; perks: string[]; popular: boolean };
type Club = {
  plans: Plan[];
  current: string;
  expires: string | null;
  waiting: { tier: string; amount: number; utr: string } | null;
  open: boolean;
  demo: boolean;
  faq: [string, string][];
};
type Checkout = { id: number; plan: string; amount: number; demo: boolean };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const enter = (i: number) => FadeInDown.duration(500).delay(120 + i * 110);

export default function ClubScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const fx = useFx();
  const { token, signIn, refreshUser } = useSession();
  const [club, setClub] = useState<Club | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<{ tier: string; text: string } | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);

  const fetchClub = useCallback(
    () =>
      api<Club>("/api/app/club", { token }).then(
        (c) => ({ club: c, error: null }),
        (e) => ({ club: null, error: e instanceof ApiError ? e.message : "Couldn't load the Club. Pull down to try again." }),
      ),
    [token],
  );
  const show = (r: { club: Club | null; error: string | null }) => {
    if (r.club) setClub(r.club);
    setError(r.error);
  };
  const load = useCallback(async () => show(await fetchClub()), [fetchClub]);

  // Loads again after signing in, so their own plan shows.
  useEffect(() => {
    let live = true;
    fetchClub().then((r) => live && show(r));
    return () => {
      live = false;
    };
  }, [fetchClub]);

  const join = async (p: Plan) => {
    if (joining) return;
    setJoinError(null);
    // Signed out: sign in first, then the plans load again with their own plan marked.
    if (!token) {
      await signIn().catch(() => false);
      return;
    }
    setJoining(p.tier);
    try {
      const c = await api<Checkout>("/api/app/club", { token, method: "POST", body: { tier: p.tier } });
      // With a real UPI ID set, paying (and entering the UTR) happens on the website.
      if (!c.demo) openWeb("/membership");
      else setCheckout(c);
    } catch (e) {
      setJoinError({ tier: p.tier, text: e instanceof ApiError ? e.message : "Something went wrong. Please try again." });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setJoining(null);
    }
  };

  const paid = async (ok: boolean) => {
    const plan = checkout?.plan;
    setCheckout(null);
    if (!ok) return;
    await Promise.all([load(), refreshUser()]);
    fx.toast(`Welcome to the Club! You're now a ${plan} member`);
  };

  const currentIdx = club ? club.plans.findIndex((p) => p.tier === club.current) : -1;
  const plan = club && currentIdx >= 0 ? club.plans[currentIdx] : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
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
        <Hero top={insets.top} />

        <View style={{ marginTop: -96, paddingHorizontal: 16, gap: 20 }}>
          {club?.waiting ? (
            <Notice icon="clock">
              <Text style={{ fontWeight: "700" }}>Payment received, we&apos;re confirming it. </Text>
              Your {club.plans.find((p) => p.tier === club.waiting!.tier)?.name} membership ({inr(club.waiting.amount)}, UTR {club.waiting.utr}) starts as soon as it&apos;s
              matched with our bank, usually within a few hours. We&apos;ll email you.
            </Notice>
          ) : (
            plan &&
            club?.expires && (
              <Notice icon="star">
                <Text style={{ fontWeight: "700" }}>You&apos;re in the club! </Text>
                Your {plan.name} membership is active until {longDate(club.expires)}.
              </Notice>
            )
          )}

          {!club && !error && (
            <View style={{ height: 320, borderRadius: 24, backgroundColor: t.card, alignItems: "center", justifyContent: "center" }}>
              <Spinner size={22} color={t.green} />
            </View>
          )}
          {error && !club && (
            <View style={[{ borderRadius: 24, backgroundColor: t.card, padding: 24, alignItems: "center", gap: 12 }, shadow.sm]}>
              <Text style={{ fontSize: 15, color: t.muted, textAlign: "center" }}>{error}</Text>
              <Press onPress={load} style={{ borderRadius: 999, backgroundColor: brand[600], paddingHorizontal: 20, paddingVertical: 10 }}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>Try again</Text>
              </Press>
            </View>
          )}

          {club?.plans.map((p, i) => {
            const isCurrent = p.tier === club.current;
            const below = i < currentIdx;
            const locked = isCurrent || below || !club.open || Boolean(club.waiting);
            const label = isCurrent
              ? "Your current plan"
              : below
                ? "Included in your plan"
                : club.waiting
                  ? "Payment being confirmed"
                  : !club.open
                    ? "Joining opens soon"
                    : `${club.current !== "none" ? `Upgrade to ${p.name}` : `Join ${p.name}`} · ${inr(p.price)}`;
            return (
              <Animated.View
                key={p.tier}
                entering={enter(i)}
                style={[
                  { borderRadius: 24, backgroundColor: t.card, padding: 24, borderWidth: p.popular ? 2 : StyleSheet.hairlineWidth, borderColor: p.popular ? brand.gold400 : t.hair },
                  shadow.sm,
                  p.popular && { marginTop: 8 },
                ]}
              >
                {p.popular && (
                  <View style={{ position: "absolute", top: -12, alignSelf: "center", borderRadius: 999, backgroundColor: brand.gold400, paddingHorizontal: 14, paddingVertical: 4 }}>
                    <Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.2, color: "#121614" }}>MOST POPULAR</Text>
                  </View>
                )}
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", letterSpacing: 2, color: t.green }}>{p.name.toUpperCase()}</Text>
                  {isCurrent && (
                    <View style={{ borderRadius: 999, backgroundColor: t.goldTint, paddingHorizontal: 10, paddingVertical: 3 }}>
                      <Text style={{ fontSize: 12, fontWeight: "700", color: t.gold }}>Your plan</Text>
                    </View>
                  )}
                </View>
                <Text style={{ marginTop: 12, fontFamily: fonts.display, fontSize: 44, lineHeight: 52, color: t.text }}>{inr(p.price)}</Text>
                <Text style={{ fontSize: 14, color: t.muted }}>per year</Text>
                <View style={{ marginTop: 20, gap: 12 }}>
                  {p.perks.map((perk) => (
                    <View key={perk} style={{ flexDirection: "row", gap: 12 }}>
                      <Icon name="check" size={20} color={brand.gold500} strokeWidth={2.4} />
                      <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: t.text }}>{perk}</Text>
                    </View>
                  ))}
                </View>
                {joinError?.tier === p.tier && (
                  <Animated.View entering={FadeIn.duration(200)} style={{ marginTop: 16, borderRadius: 10, backgroundColor: t.redBg, paddingHorizontal: 14, paddingVertical: 9 }}>
                    <Text style={{ color: t.red, fontSize: 14 }}>{joinError.text}</Text>
                  </Animated.View>
                )}
                <Press
                  onPress={() => join(p)}
                  disabled={locked || joining !== null}
                  style={{
                    marginTop: 24,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    borderRadius: 12,
                    paddingVertical: 14,
                    backgroundColor: p.popular ? brand.gold400 : brand[600],
                    opacity: locked ? 0.6 : 1,
                  }}
                >
                  {joining === p.tier && <Spinner size={16} color={p.popular ? "#121614" : "#fff"} />}
                  <Text style={{ fontSize: 16, fontWeight: "600", color: p.popular ? "#121614" : "#fff" }}>{label}</Text>
                </Press>
              </Animated.View>
            );
          })}

          {club?.open && !token && (
            <Animated.Text entering={enter(3)} style={{ textAlign: "center", fontSize: 14, color: t.muted }}>
              You&apos;ll be asked to sign in before joining. Pay by any UPI app or card.
            </Animated.Text>
          )}
        </View>

        {club && (
          <View style={{ marginTop: 44, paddingHorizontal: 16 }}>
            <Animated.Text entering={enter(4)} style={{ textAlign: "center", fontFamily: fonts.display, fontSize: 26, color: t.text }}>
              Frequently asked questions
            </Animated.Text>
            <View style={{ marginTop: 20, gap: 10 }}>
              {club.faq.map(([q, a], i) => (
                <Animated.View key={q} entering={enter(5 + i)}>
                  <Question q={q} a={a} />
                </Animated.View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <Press
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        label="Back"
        scale={0.92}
        style={[{ position: "absolute", top: insets.top + 8, left: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" }, shadow.sm]}
      >
        <Icon name="chevron-left" size={20} color="#121614" />
      </Press>

      <Stack.Screen options={{ gestureEnabled: checkout === null }} />
      <CheckInnPay
        open={checkout !== null}
        amount={checkout?.amount ?? 0}
        label={`CheckInn Club ${checkout?.plan ?? ""} · 1 year`}
        success="Welcome to the Club!"
        pay={(body) => (checkout ? api(`/api/app/club/${checkout.id}/pay`, { token, method: "POST", body }) : Promise.resolve({ paid: false, error: "Payment window closed." }))}
        onDone={paid}
      />
    </View>
  );
}

/** The website's hero: deep green with a gold glow, the floating crown and "The CheckInn Club". */
function Hero({ top }: { top: number }) {
  const float = useSharedValue(0);
  useEffect(() => {
    float.set(withRepeat(withSequence(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.sin) })), -1));
  }, [float]);
  const crown = useAnimatedStyle(() => ({ transform: [{ translateY: -8 * float.value }] }));
  return (
    <View style={{ backgroundColor: brand[900], paddingTop: top + 64, paddingBottom: 136, paddingHorizontal: 24, alignItems: "center", overflow: "hidden" }}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <RadialGradient id="clubglow" cx="50%" cy="0%" rx="70%" ry="60%">
            <Stop offset="0" stopColor={brand.gold500} stopOpacity={0.28} />
            <Stop offset="1" stopColor={brand.gold500} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#clubglow)" />
      </Svg>
      <Animated.View entering={FadeInDown.duration(600)} style={crown}>
        <Icon name="crown" size={48} color={brand.gold400} />
      </Animated.View>
      <Animated.Text entering={FadeInDown.duration(600).delay(80)} style={{ marginTop: 20, textAlign: "center", fontFamily: fonts.display, fontSize: 36, lineHeight: 44, color: "#fff" }}>
        The <Text style={{ fontFamily: fonts.displayItalic, color: brand.gold300 }}>CheckInn Club</Text>
      </Animated.Text>
      <Animated.Text entering={FadeInDown.duration(600).delay(160)} style={{ marginTop: 12, textAlign: "center", fontSize: 16, lineHeight: 24, color: "rgba(255,255,255,0.7)" }}>
        One membership. Extra savings at every partner restaurant, priority tables and invitations to members-only experiences.
      </Animated.Text>
    </View>
  );
}

function Notice({ icon, children }: { icon: "clock" | "star"; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Animated.View entering={FadeInDown.duration(500)} style={[{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 18, backgroundColor: t.card, padding: 18, borderWidth: 1, borderColor: brand.gold400 }, shadow.sm]}>
      <Icon name={icon} size={30} color={brand.gold500} />
      <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: t.text }}>{children}</Text>
    </Animated.View>
  );
}

/** A question that opens to its answer, the + turning into ×. */
function Question({ q, a }: { q: string; a: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, { duration: 250, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
  }, [open, turn]);
  const plus = useAnimatedStyle(() => ({ transform: [{ rotate: `${45 * turn.value}deg` }] }));
  return (
    <Press onPress={() => setOpen((o) => !o)} scale={0.99} style={[{ borderRadius: 18, backgroundColor: t.card, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair }, open && shadow.sm]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: t.text }}>{q}</Text>
        <Animated.View style={plus}>
          <Icon name="plus" size={22} color={t.green} />
        </Animated.View>
      </View>
      {open && (
        <Animated.Text entering={FadeInDown.duration(250)} style={{ marginTop: 10, fontSize: 15, lineHeight: 22, color: t.muted }}>
          {a}
        </Animated.Text>
      )}
    </Press>
  );
}
