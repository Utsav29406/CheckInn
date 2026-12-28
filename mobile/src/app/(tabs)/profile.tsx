import { useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import Constants from "expo-constants";
import { brand, fonts, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { openWeb } from "../../lib/web";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { Icon, type IconName } from "../../components/Icon";
import { GreenGlow, Press, SignInPrompt } from "../../components/ui";

const PLANS: Record<string, { name: string; extra: number }> = { silver: { name: "Silver", extra: 5 }, gold: { name: "Gold", extra: 10 }, platinum: { name: "Platinum", extra: 15 } };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Profile, as on the website's account page. */
export default function Profile() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const top = useTopBarHeight();
  const { user, token, signOut } = useSession();
  const [, force] = useState(0);

  const plan = user ? PLANS[user.membership_tier] : undefined;
  const today = new Date().toISOString().slice(0, 10);
  const active = plan && user?.membership_expires && user.membership_expires >= today;
  const until = (ymd: string) => {
    const d = new Date(`${ymd}T00:00:00Z`);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };

  const row = (icon: IconName, label: string, onPress: () => void, badge?: string) => (
    <Press key={label} onPress={onPress} scale={0.99} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 16, backgroundColor: t.card }}>
      <Icon name={icon} size={20} color={t.green} />
      <Text style={{ flex: 1, fontSize: 16, fontWeight: "500", color: t.text }}>{label}</Text>
      {badge && (
        <View style={{ borderRadius: 999, backgroundColor: t.brand50, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: t.dark ? t.green : brand[700] }}>{badge}</Text>
        </View>
      )}
      <Icon name="chevron-right" size={16} color={t.muted} />
    </Press>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: top + 24, paddingBottom: insets.bottom + 100, paddingHorizontal: 16 }} contentInsetAdjustmentBehavior="never">
        {!token ? (
          <SignInPrompt title="Sign in to CheckInn" text="Book tables, keep your bookings and get member prices." />
        ) : (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: brand[600], alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 24, color: "#fff" }}>{(user?.name ?? " ").charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 24, color: t.text }}>
                  {user?.name ?? "…"}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 14, color: t.muted }}>
                  {user?.email}
                </Text>
                {user?.phone ? <Text style={{ fontSize: 14, color: t.muted }}>{user.phone}</Text> : null}
              </View>
            </View>

            <Press onPress={() => openWeb("/membership")} style={{ marginTop: 24, flexDirection: "row", alignItems: "center", gap: 16, borderRadius: 16, padding: 20, overflow: "hidden" }}>
              <GreenGlow radius={16} />
              <Icon name="crown" size={32} color={brand.gold400} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 1.6, color: brand.gold400 }}>CHECKINN CLUB</Text>
                <Text style={{ fontSize: 16, fontWeight: "600", color: "#fff" }}>{active ? `${plan.name} member · until ${until(user!.membership_expires!)}` : "Not a member yet"}</Text>
                <Text style={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }}>{active ? `Extra ${plan.extra}% off at partner restaurants` : "Up to 15% extra off. See plans"}</Text>
              </View>
              <Icon name="chevron-right" size={20} color="rgba(255,255,255,0.6)" />
            </Press>

            <View style={{ marginTop: 24, borderRadius: 16, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair, gap: StyleSheet.hairlineWidth, backgroundColor: t.hair }}>
              {row("calendar", "My bookings", () => router.navigate("/bookings"))}
              {row("gift", "Offers & scratch cards", () => openWeb("/offers"))}
              {row("crown", "CheckInn Club", () => openWeb("/membership"))}
              {row("shield", "Two-step sign-in", () => openWeb("/account/security"))}
              {row("store", "Partner with us", () => openWeb("/partner"))}
            </View>

            <Press
              onPress={() =>
                Alert.alert("Sign out?", "You can sign in again any time.", [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Sign out",
                    style: "destructive",
                    onPress: async () => {
                      await signOut();
                      force((n) => n + 1);
                    },
                  },
                ])
              }
              style={{ marginTop: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, paddingVertical: 14 }}
            >
              <Icon name="logout" size={20} color={t.red} />
              <Text style={{ fontSize: 16, fontWeight: "600", color: t.red }}>Sign out</Text>
            </Press>
          </>
        )}
        <Text style={{ marginTop: 24, textAlign: "center", fontSize: 12, color: t.muted }}>CheckInn {Constants.expoConfig?.version ?? ""}</Text>
      </ScrollView>
      <TopBar />
    </View>
  );
}
