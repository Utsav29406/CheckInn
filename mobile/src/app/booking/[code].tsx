import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { api, fmtTime, type Booking } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { TopBar, useTopBarHeight } from "../../components/TopBar";
import { Icon, type IconName } from "../../components/Icon";
import { PrintedInvoice } from "../../components/PrintedInvoice";
import { PageSkeleton, Press, SignInPrompt } from "../../components/ui";
import { CancelButton, directionsTo, feeLabel } from "../../components/BookingBits";

const LONG_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** One booking (the website's /bookings/CODE). Straight after booking, the invoice prints first. */
export default function BookingScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const top = useTopBarHeight();
  const { code, new: fresh } = useLocalSearchParams<{ code: string; new?: string }>();
  const { token } = useSession();
  const [b, setB] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(fresh === "1");

  useEffect(() => {
    if (!token) return;
    let live = true;
    api<{ booking: Booking }>(`/api/app/bookings/${encodeURIComponent(code)}`, { token }).then(
      (x) => live && setB(x.booking),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [code, token]);

  if (!token) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: top }}>
        <SignInPrompt title="Sign in to see this booking" text="Bookings are kept with your CheckInn account." />
        <TopBar />
      </View>
    );
  }

  const cancelled = b ? b.status !== "confirmed" : false;
  const fee = b && feeLabel(b);
  const d = b ? new Date(`${b.date}T00:00:00Z`) : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: top + 24, paddingBottom: insets.bottom + 40, paddingHorizontal: 16 }} contentInsetAdjustmentBehavior="never">
        {!b && !error && <PageSkeleton />}
        {error && <Text style={{ color: t.red }}>{error}</Text>}
        {b && d && (
          <>
            <View style={{ borderRadius: 24, backgroundColor: t.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: t.hair, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 25, shadowOffset: { width: 0, height: 20 } }}>
              <View style={{ paddingHorizontal: 32, paddingVertical: 40, alignItems: "center", backgroundColor: cancelled ? (t.dark ? "rgba(38,50,46,0.8)" : "rgba(18,22,20,0.8)") : brand[600] }}>
                <Icon name={cancelled ? "circle-x" : "circle-check"} size={56} color={cancelled ? "rgba(255,255,255,0.7)" : brand.gold300} />
                <Text style={{ marginTop: 16, fontFamily: fonts.display, fontSize: 30, color: "#fff", textAlign: "center" }}>{cancelled ? "Booking cancelled" : "Table confirmed!"}</Text>
                <Text style={{ marginTop: 8, fontSize: 16, color: "rgba(255,255,255,0.75)", textAlign: "center" }}>
                  {cancelled ? "This reservation is no longer active." : `See you at ${b.restaurant.name}, ${b.name.split(" ")[0]}.`}
                </Text>
              </View>
              <View style={{ paddingHorizontal: 32, paddingVertical: 24, alignItems: "center", borderBottomWidth: 2, borderStyle: "dashed", borderBottomColor: t.line }}>
                <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 1.6, color: t.muted }}>BOOKING CODE</Text>
                <Text style={{ marginTop: 4, fontFamily: fonts.mono, fontSize: 30, fontWeight: "700", letterSpacing: 9, color: t.green }}>{b.code}</Text>
                <View style={{ position: "absolute", bottom: -12, left: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: t.bg }} />
                <View style={{ position: "absolute", bottom: -12, right: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: t.bg }} />
              </View>
              <View style={{ paddingHorizontal: 32, paddingVertical: 24, gap: 16 }}>
                <Row icon="map-pin" label="Restaurant">
                  <Text onPress={() => router.push(`/restaurant/${b.restaurant.slug}`)} style={{ fontSize: 16, fontWeight: "600", color: t.text }}>
                    {b.restaurant.name}
                  </Text>
                  <Text style={{ fontSize: 14, color: t.muted }}>
                    {b.restaurant.area}, {b.restaurant.city}
                  </Text>
                </Row>
                <Row icon="calendar" label="Date">
                  <Text style={{ fontSize: 16, color: t.text }}>{`${LONG_DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${LONG_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`}</Text>
                </Row>
                <Row icon="clock" label="Time">
                  <Text style={{ fontSize: 16, color: t.text }}>{fmtTime(b.slot)}</Text>
                </Row>
                <Row icon="users" label="Guests">
                  <Text style={{ fontSize: 16, color: t.text }}>{b.guests}</Text>
                </Row>
                {fee && (
                  <Row icon="ticket" label="Booking fee">
                    <Text style={{ fontSize: 16, color: t.text }}>{fee}</Text>
                  </Row>
                )}
                {b.discount_percent > 0 && (
                  <Row icon="percent" label="Offer">
                    <Text style={{ fontSize: 16, color: t.text }}>Flat {b.discount_percent}% off the total bill</Text>
                  </Row>
                )}
                {b.request ? (
                  <View style={{ borderRadius: 12, backgroundColor: t.sand, paddingHorizontal: 16, paddingVertical: 12 }}>
                    <Text style={{ fontSize: 14, color: t.text }}>“{b.request}”</Text>
                  </View>
                ) : null}
              </View>
              <View style={{ paddingHorizontal: 32, paddingBottom: 32, gap: 12 }}>
                <Press onPress={() => router.navigate("/bookings")} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingVertical: 12, alignItems: "center" }}>
                  <Text style={{ fontWeight: "600", fontSize: 16, color: t.text }}>My bookings</Text>
                </Press>
                {!cancelled && (
                  <Press onPress={() => Linking.openURL(directionsTo(b))} style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingVertical: 12, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8 }}>
                    <Icon name="navigation" size={18} color={t.green} />
                    <Text style={{ fontWeight: "600", fontSize: 16, color: t.green }}>Directions</Text>
                  </Press>
                )}
                {b.can_cancel && <CancelButton code={b.code} token={token} onCancelled={setB} big />}
              </View>
            </View>

            {!cancelled && b.amount > 0 && b.payment_status === "due" && (
              <View style={{ marginTop: 24, flexDirection: "row", alignItems: "center", gap: 16, borderRadius: 24, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(214,191,138,0.7)", backgroundColor: t.card, padding: 20 }}>
                <Icon name="gift" size={36} color={brand.gold500} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.display, fontSize: 18, color: t.text }}>A scratch card is waiting for you</Text>
                  <Text style={{ fontSize: 14, color: t.muted }}>Pay the booking fee at the restaurant and it unlocks here. Win up to a free table booking.</Text>
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <TopBar />
      {printing && b && !cancelled && (
        <PrintedInvoice
          b={b}
          onDone={() => {
            setPrinting(false);
            // A refresh shows the booking without printing it again.
            router.setParams({ new: undefined });
          }}
        />
      )}
    </View>
  );
}

function Row({ icon, label, children }: { icon: IconName; label: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 16 }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.brand50, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={20} color={t.green} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, letterSpacing: 0.9, color: t.muted }}>{label.toUpperCase()}</Text>
        {children}
      </View>
    </View>
  );
}
