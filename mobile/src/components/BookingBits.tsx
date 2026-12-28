import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { api, inr, type Booking } from "../lib/api";
import { useTheme } from "../lib/theme";
import { Icon } from "./Icon";
import { Press, Spinner } from "./ui";

/** The booking fee line, as on the website. */
export function feeLabel(b: Pick<Booking, "payment_status" | "amount" | "coupon_discount">): string | null {
  if (b.coupon_discount > 0) {
    if (b.amount === 0) return "Free with an offer";
    const base = feeLabel({ ...b, coupon_discount: 0 });
    return base && `${base} (${inr(b.coupon_discount)} offer applied)`;
  }
  if (b.payment_status === "paid") return `${inr(b.amount)} paid`;
  if (b.payment_status === "due") return `${inr(b.amount)} payable at the restaurant`;
  return null;
}

export const directionsTo = (b: Booking) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.restaurant.name}, ${b.restaurant.address}`)}`;

/** Two-tap cancel, as on the website: the first tap asks for confirmation, the second cancels. */
export function CancelButton({ code, token, onCancelled, big }: { code: string; token: string; onCancelled: (b: Booking) => void; big?: boolean }) {
  const t = useTheme();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!confirming) return;
    const id = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(id);
  }, [confirming]);
  const press = async () => {
    if (!confirming) {
      Haptics.selectionAsync().catch(() => {});
      return setConfirming(true);
    }
    setBusy(true);
    try {
      const x = await api<{ booking: Booking }>(`/api/app/bookings/${encodeURIComponent(code)}`, { token, method: "DELETE" });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      onCancelled(x.booking);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  const text = busy ? "Cancelling…" : confirming ? "Tap to confirm" : big ? "Cancel booking" : "Cancel";
  if (big) {
    return (
      <View>
        <Press onPress={press} disabled={busy} style={{ borderRadius: 12, backgroundColor: t.dark ? "#26322e" : "#121614", paddingVertical: 12, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8, opacity: busy ? 0.7 : 1 }}>
          {busy && <Spinner size={18} color="#fff" />}
          <Text style={{ fontWeight: "600", fontSize: 16, color: "#fff" }}>{text}</Text>
        </Press>
        {error && <Text style={{ marginTop: 8, color: t.red, fontSize: 13 }}>{error}</Text>}
      </View>
    );
  }
  return (
    <Press onPress={press} disabled={busy} style={{ alignItems: "center", gap: 4, paddingVertical: 12 }}>
      {busy ? <Spinner size={20} color={t.red} /> : <Icon name="x" size={20} color={t.red} />}
      <Text style={{ fontSize: 12, fontWeight: "600", color: t.red }}>{text}</Text>
    </Press>
  );
}
