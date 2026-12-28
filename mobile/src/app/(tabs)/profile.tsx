import { Alert, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import Constants from "expo-constants";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SITE } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { Button, ScreenTitle } from "../../components/ui";

const TIERS = { none: "", silver: "Silver", gold: "Gold", platinum: "Platinum" } as const;

/** Pages the app has no screen for yet open the website inside the app. */
const openWeb = (path: string) => WebBrowser.openBrowserAsync(SITE + path, { controlsColor: brand[600] });

export default function Profile() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user, token, signIn, signOut, veg, setVeg, city } = useSession();
  const tier = user && user.membership_tier !== "none" ? TIERS[user.membership_tier] : "";

  const row = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, last = false) => (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 14, backgroundColor: pressed ? t.field : "transparent", borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.line })}>
      <Ionicons name={icon} size={20} color={t.accent} />
      <Text style={{ flex: 1, fontSize: 16, color: t.text }}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={t.muted} />
    </Pressable>
  );
  const group = { backgroundColor: t.card, borderRadius: 14, marginHorizontal: 16, marginTop: 22, overflow: "hidden", borderWidth: 0.5, borderColor: t.line } as const;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 100 }}>
      <ScreenTitle>Profile</ScreenTitle>

      {user ? (
        <View style={[group, { padding: 16, flexDirection: "row", alignItems: "center", gap: 14 }]}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: brand[600], alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 24, color: brand.gold300 }}>{user.name.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 19, fontWeight: "700", color: t.text }}>{user.name}</Text>
            <Text style={{ fontSize: 14, color: t.muted }}>{user.email}</Text>
            {tier ? <Text style={{ fontSize: 13, fontWeight: "700", color: brand.gold600, marginTop: 2 }}>CheckInn Club · {tier}</Text> : null}
          </View>
        </View>
      ) : token ? null : (
        <View style={[group, { padding: 16, gap: 10 }]}>
          <Text style={{ fontSize: 17, fontWeight: "700", color: t.text }}>Sign in to CheckInn</Text>
          <Text style={{ fontSize: 14, color: t.muted }}>{"Book tables, keep your bookings and get members' offers."}</Text>
          <Button label="Sign in or create account" onPress={signIn} />
        </View>
      )}

      <View style={group}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, paddingHorizontal: 14, borderBottomWidth: 0.5, borderBottomColor: t.line }}>
          <Ionicons name="leaf" size={20} color={brand.veg} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, color: t.text }}>Veg mode</Text>
            <Text style={{ fontSize: 12, color: t.muted }}>Show pure veg restaurants only</Text>
          </View>
          <Switch value={veg} onValueChange={setVeg} trackColor={{ true: brand.veg }} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 14 }}>
          <Ionicons name="location" size={20} color={t.accent} />
          <Text style={{ flex: 1, fontSize: 16, color: t.text }}>City</Text>
          <Text style={{ fontSize: 16, color: t.muted }}>{city}</Text>
        </View>
      </View>

      <View style={group}>
        {row("diamond-outline", "CheckInn Club membership", () => openWeb("/membership"))}
        {row("gift-outline", "Offers & scratch cards", () => openWeb("/offers"))}
        {user && row("shield-checkmark-outline", "Sign-in & security", () => openWeb("/account/security"))}
        {row("restaurant-outline", "Partner with CheckInn", () => openWeb("/partner"), true)}
      </View>

      {token && (
        <Button
          label="Sign out"
          kind="danger"
          style={{ marginHorizontal: 16, marginTop: 22 }}
          onPress={() =>
            Alert.alert("Sign out of CheckInn?", undefined, [
              { text: "Cancel", style: "cancel" },
              { text: "Sign out", style: "destructive", onPress: signOut },
            ])
          }
        />
      )}

      <Text style={{ textAlign: "center", fontSize: 12, color: t.muted, marginTop: 24 }}>CheckInn {Constants.expoConfig?.version ?? ""}</Text>
    </ScrollView>
  );
}
