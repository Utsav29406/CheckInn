import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import Ionicons from "@expo/vector-icons/Ionicons";
import { addDays, api, fmtDate, fmtTime, inr, toMin, type RestaurantDetail } from "../../lib/api";
import { brand, fonts, useTheme } from "../../lib/theme";
import { useSession } from "../../lib/session";
import { Button, SignInPrompt } from "../../components/ui";

const DAYS_AHEAD = 30;

export default function BookScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ slug: string; date?: string; slot?: string }>();
  const { token, user } = useSession();
  const [d, setD] = useState<RestaurantDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [date, setDate] = useState(params.date ?? "");
  const [slot, setSlot] = useState(params.slot ?? "");
  const [guests, setGuests] = useState(2);
  const [seats, setSeats] = useState<{ date: string; usage: Record<string, number>; blocked: string[] } | null>(null);
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api<RestaurantDetail>(`/api/app/restaurants/${encodeURIComponent(params.slug)}`, { token }).then(
      (x) => {
        if (!live) return;
        setD(x);
        setDate((cur) => cur || x.now.date);
      },
      (e: Error) => live && setLoadError(e.message),
    );
    return () => {
      live = false;
    };
  }, [params.slug, token]);

  // Seats already taken on the chosen day.
  useEffect(() => {
    if (!d || !date) return;
    let live = true;
    api<{ usage: Record<string, number>; blocked: string[] }>(`/api/availability?restaurantId=${d.restaurant.id}&date=${date}`).then(
      (x) => live && setSeats({ date, ...x }),
      () => live && setSeats({ date, usage: {}, blocked: [] }),
    );
    return () => {
      live = false;
    };
  }, [d, date]);

  // Fill in the guest's details once they have signed in (adjusted while rendering, not in an effect).
  const [filledFor, setFilledFor] = useState(user?.id ?? 0);
  if (user && filledFor !== user.id) {
    setFilledFor(user.id);
    setName((v) => v || user.name);
    setPhone((v) => v || user.phone || "");
    setEmail((v) => v || user.email);
  }

  const dates = useMemo(() => (d ? Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(d.now.date, i)) : []), [d]);

  const slotState = (s: string): "open" | "soon" | "full" | "closed" => {
    if (!d) return "closed";
    if (date === d.now.date && toMin(s) <= d.now.minutes + 30) return "soon";
    if (seats?.date !== date) return "open";
    if (seats.blocked.includes(s)) return "closed";
    return d.restaurant.capacity_per_slot - (seats.usage[s] ?? 0) >= guests ? "open" : "full";
  };

  if (!token) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <Close top={12} />
        <SignInPrompt title="Sign in to book" text="Your bookings, offers and confirmations stay with your CheckInn account." />
      </View>
    );
  }

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: "center", alignItems: "center", padding: 24 }}>
        <Close top={12} />
        {loadError ? <Text style={{ color: t.muted }}>{loadError}</Text> : <ActivityIndicator color={t.accent} />}
      </View>
    );
  }

  const r = d.restaurant;
  const fee = r.booking_fee * guests;
  const chosenOk = slot && slotState(slot) === "open";
  const field = { backgroundColor: t.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: t.text, borderWidth: 0.5, borderColor: t.line } as const;
  const label = { fontSize: 13, fontWeight: "600", color: t.muted, marginTop: 22, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.6 } as const;

  const submit = async () => {
    setError(null);
    if (!chosenOk) return setError("Please pick an available time.");
    setBusy(true);
    try {
      const { code } = await api<{ code: string }>("/api/app/bookings", {
        token,
        method: "POST",
        body: { restaurantId: r.id, date, slot, guests, name, phone, email, request },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace({ pathname: "/booking/[code]", params: { code, new: "1" } });
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 13, color: t.muted, marginTop: 8 }}>Reserve a table at</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 26, color: t.text, marginRight: 40 }}>{r.name}</Text>

        <Text style={label}>Date</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -16 }}>
          <View style={{ width: 8 }} />
          {dates.map((x, i) => {
            const on = x === date;
            const [dow, rest] = fmtDate(x).split(", ");
            return (
              <Pressable
                key={x}
                onPress={() => {
                  setDate(x);
                  Haptics.selectionAsync();
                }}
                style={{ width: 62, paddingVertical: 10, borderRadius: 14, alignItems: "center", backgroundColor: on ? brand[600] : t.card, borderWidth: 0.5, borderColor: on ? brand[600] : t.line }}
              >
                <Text style={{ fontSize: 12, color: on ? "#fff" : t.muted }}>{i === 0 ? "Today" : i === 1 ? "Tmrw" : dow}</Text>
                <Text style={{ fontSize: 17, fontWeight: "700", color: on ? "#fff" : t.text, marginTop: 2 }}>{rest.split(" ")[0]}</Text>
                <Text style={{ fontSize: 11, color: on ? "rgba(255,255,255,0.8)" : t.muted }}>{rest.split(" ")[1]}</Text>
              </Pressable>
            );
          })}
          <View style={{ width: 8 }} />
        </ScrollView>

        <Text style={label}>Guests</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: t.card, borderRadius: 14, padding: 8, borderWidth: 0.5, borderColor: t.line }}>
          <Stepper icon="remove" disabled={guests <= 1} onPress={() => setGuests((g) => Math.max(1, g - 1))} />
          <Text style={{ fontSize: 18, fontWeight: "700", color: t.text }}>
            {guests} {guests === 1 ? "guest" : "guests"}
          </Text>
          <Stepper icon="add" disabled={guests >= 20} onPress={() => setGuests((g) => Math.min(20, g + 1))} />
        </View>

        <Text style={label}>Time</Text>
        {seats?.date !== date ? (
          <ActivityIndicator color={t.accent} style={{ alignSelf: "flex-start", marginLeft: 8 }} />
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.slots.map((s) => {
              const st = slotState(s);
              const on = s === slot && st === "open";
              return (
                <Pressable
                  key={s}
                  disabled={st !== "open"}
                  onPress={() => {
                    setSlot(s);
                    Haptics.selectionAsync();
                  }}
                  style={{
                    width: "23%",
                    paddingVertical: 10,
                    borderRadius: 10,
                    alignItems: "center",
                    backgroundColor: on ? brand[600] : t.card,
                    borderWidth: 1,
                    borderColor: on ? brand[600] : st === "open" ? t.accent : t.line,
                    opacity: st === "open" ? 1 : 0.4,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: on ? "#fff" : st === "open" ? t.accent : t.muted }}>{fmtTime(s)}</Text>
                  {st === "full" && <Text style={{ fontSize: 10, color: t.muted }}>Full</Text>}
                </Pressable>
              );
            })}
          </View>
        )}

        <Text style={label}>Your details</Text>
        <View style={{ gap: 10 }}>
          <TextInput value={name} onChangeText={setName} placeholder="Name for the reservation" placeholderTextColor={t.muted} style={field} autoComplete="name" textContentType="name" />
          <TextInput value={phone} onChangeText={setPhone} placeholder="Phone number" placeholderTextColor={t.muted} style={field} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
          <TextInput value={email} onChangeText={setEmail} placeholder="Email (for the confirmation)" placeholderTextColor={t.muted} style={field} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
          <TextInput value={request} onChangeText={setRequest} placeholder="Special request (optional)" placeholderTextColor={t.muted} style={[field, { minHeight: 70, textAlignVertical: "top" }]} multiline maxLength={500} />
        </View>

        <View style={{ marginTop: 22, backgroundColor: t.card, borderRadius: 16, padding: 14, gap: 6, borderWidth: 0.5, borderColor: t.line }}>
          <Row t={t} left={`Table fee${r.booking_fee > 0 ? ` (${inr(r.booking_fee)} × ${guests})` : ""}`} right={fee > 0 ? inr(fee) : "Free"} />
          {r.discount_percent + r.member_extra > 0 && <Row t={t} left="Discount on your bill" right={`${r.discount_percent + r.member_extra}% off`} />}
          <Text style={{ fontSize: 12, color: t.muted, marginTop: 4 }}>
            {fee > 0 ? "Pay the table fee at the restaurant. " : ""}Your best offer is applied automatically when you book.
          </Text>
        </View>

        {error && (
          <View style={{ marginTop: 14, flexDirection: "row", gap: 8, backgroundColor: "rgba(179,38,30,0.1)", borderRadius: 12, padding: 12 }}>
            <Ionicons name="alert-circle" size={18} color={brand.nonveg} />
            <Text style={{ flex: 1, color: brand.nonveg, fontSize: 14 }}>{error}</Text>
          </View>
        )}
      </ScrollView>

      <Close top={12} />

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: insets.bottom + 12, backgroundColor: t.bg, borderTopWidth: 0.5, borderTopColor: t.line }}>
        <Button label={chosenOk ? `Confirm · ${fmtDate(date)}, ${fmtTime(slot)}` : "Pick a time"} onPress={submit} busy={busy} />
      </View>
    </KeyboardAvoidingView>
  );
}

function Close({ top }: { top: number }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => router.back()} hitSlop={10} style={{ position: "absolute", top, right: 16, width: 32, height: 32, borderRadius: 16, backgroundColor: t.field, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Close">
      <Ionicons name="close" size={20} color={t.muted} />
    </Pressable>
  );
}

function Stepper({ icon, onPress, disabled }: { icon: "add" | "remove"; onPress: () => void; disabled: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => {
        onPress();
        Haptics.selectionAsync();
      }}
      disabled={disabled}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.field, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : 1 }}
    >
      <Ionicons name={icon} size={22} color={t.text} />
    </Pressable>
  );
}

function Row({ t, left, right }: { t: ReturnType<typeof useTheme>; left: string; right: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text style={{ fontSize: 15, color: t.text }}>{left}</Text>
      <Text style={{ fontSize: 15, fontWeight: "600", color: t.text }}>{right}</Text>
    </View>
  );
}
