import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, fmtDate, fmtTime, img, inr, type Booking } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { Button } from "../../components/ui";

export default function BookingScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { code, new: isNew } = useLocalSearchParams<{ code: string; new?: string }>();
  const { token } = useSession();
  const [b, setB] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ booking: Booking }>(`/api/app/bookings/${encodeURIComponent(code)}`, { token }).then(
      (x) => live && setB(x.booking),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [code, token]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/bookings"));

  if (!b) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center", padding: 24 }}>
        {error ? <Text style={{ color: t.muted }}>{error}</Text> : <ActivityIndicator color={t.accent} />}
      </View>
    );
  }

  const cancel = () =>
    Alert.alert("Cancel this table?", `${b.restaurant.name}, ${fmtDate(b.date)} at ${fmtTime(b.slot)}`, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel table",
        style: "destructive",
        onPress: async () => {
          setCancelling(true);
          try {
            const x = await api<{ booking: Booking }>(`/api/app/bookings/${encodeURIComponent(code)}`, { token, method: "DELETE" });
            setB(x.booking);
          } catch (e) {
            Alert.alert("Couldn't cancel", (e as Error).message);
          }
          setCancelling(false);
        },
      },
    ]);

  const directions = () => {
    const q = encodeURIComponent(`${b.restaurant.name}, ${b.restaurant.address}`);
    Linking.openURL(Platform.OS === "ios" ? `http://maps.apple.com/?q=${q}` : `geo:0,0?q=${q}`);
  };

  const cancelled = b.status === "cancelled";
  const fee =
    b.amount > 0
      ? `${inr(b.amount)} ${b.payment_status === "paid" ? "paid" : b.payment_status === "review" ? "paid, being checked" : "to pay at the restaurant"}`
      : b.coupon_discount > 0
        ? "Free with your offer"
        : "Free";

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 56, paddingHorizontal: 16, paddingBottom: insets.bottom + 40 }}>
        {isNew === "1" && !cancelled && (
          <View style={{ alignItems: "center", marginBottom: 18 }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: brand[600], alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="checkmark" size={36} color={brand.gold300} />
            </View>
            <Text style={{ fontFamily: fonts.display, fontSize: 26, color: t.text, marginTop: 12 }}>Table booked!</Text>
            <Text style={{ fontSize: 15, color: t.muted, marginTop: 2 }}>{"We've sent the details to your email."}</Text>
          </View>
        )}

        <View style={{ backgroundColor: t.card, borderRadius: 22, overflow: "hidden", borderWidth: 0.5, borderColor: t.line, opacity: cancelled ? 0.7 : 1 }}>
          <Image source={img(b.restaurant.image_url)} style={{ height: 140 }} contentFit="cover" />
          <View style={{ padding: 16 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 22, color: t.text, flex: 1 }}>{b.restaurant.name}</Text>
              <View style={{ backgroundColor: cancelled ? "rgba(179,38,30,0.12)" : brand[50], borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: cancelled ? brand.nonveg : brand[600] }}>{cancelled ? "Cancelled" : "Confirmed"}</Text>
              </View>
            </View>
            <Text style={{ fontSize: 14, color: t.muted, marginTop: 2 }}>
              {b.restaurant.area}, {b.restaurant.city}
            </Text>

            <View style={{ flexDirection: "row", marginTop: 16, gap: 10 }}>
              <Info t={t} icon="calendar-outline" text={fmtDate(b.date)} />
              <Info t={t} icon="time-outline" text={fmtTime(b.slot)} />
              <Info t={t} icon="people-outline" text={`${b.guests} ${b.guests === 1 ? "guest" : "guests"}`} />
            </View>

            <View style={{ borderTopWidth: 1, borderStyle: "dashed", borderColor: t.line, marginVertical: 16 }} />

            <Text style={{ fontSize: 12, color: t.muted, textTransform: "uppercase", letterSpacing: 1 }}>Booking code</Text>
            <Text selectable style={{ fontSize: 26, fontWeight: "800", letterSpacing: 2, color: t.text, marginTop: 2 }}>
              {b.code}
            </Text>
            <Text style={{ fontSize: 13, color: t.muted, marginTop: 2 }}>Show this at the restaurant.</Text>

            <View style={{ gap: 6, marginTop: 16 }}>
              <Line t={t} left="Name" right={b.name} />
              <Line t={t} left="Phone" right={b.phone} />
              {b.discount_percent > 0 && <Line t={t} left="Discount on bill" right={`${b.discount_percent}% off`} />}
              {b.coupon_code && <Line t={t} left={`Offer ${b.coupon_code}`} right={`−${inr(b.coupon_discount)}`} />}
              <Line t={t} left="Table fee" right={fee} />
              {b.request && <Line t={t} left="Request" right={b.request} />}
            </View>
          </View>
        </View>

        <View style={{ gap: 10, marginTop: 18 }}>
          {!cancelled && <Button label="Directions" kind="plain" onPress={directions} />}
          <Button label="View restaurant" kind="plain" onPress={() => router.push(`/restaurant/${b.restaurant.slug}`)} />
          {b.can_cancel && <Button label="Cancel booking" kind="danger" onPress={cancel} busy={cancelling} />}
        </View>
      </ScrollView>

      <Pressable onPress={back} hitSlop={8} style={{ position: "absolute", top: insets.top + 6, left: 16, width: 38, height: 38, borderRadius: 19, backgroundColor: t.field, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={22} color={t.text} />
      </Pressable>
    </View>
  );
}

function Info({ t, icon, text }: { t: ReturnType<typeof useTheme>; icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 4, backgroundColor: t.bg, borderRadius: 12, paddingVertical: 10 }}>
      <Ionicons name={icon} size={18} color={t.accent} />
      <Text style={{ fontSize: 13, fontWeight: "600", color: t.text }}>{text}</Text>
    </View>
  );
}

function Line({ t, left, right }: { t: ReturnType<typeof useTheme>; left: string; right: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
      <Text style={{ fontSize: 14, color: t.muted }}>{left}</Text>
      <Text style={{ fontSize: 14, color: t.text, fontWeight: "500", flexShrink: 1, textAlign: "right" }}>{right}</Text>
    </View>
  );
}
