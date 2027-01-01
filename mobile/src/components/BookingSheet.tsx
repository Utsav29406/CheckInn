import { useEffect, useRef, useState } from "react";
import { Dimensions, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type HostInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { addDays, api, couponDiscount, fmtTime, inr, toMin, type Coupon, type RestaurantDetail } from "../lib/api";
import { brand, fonts, useTheme } from "../lib/theme";
import { useSession } from "../lib/session";
import { useFx } from "./Fx";
import { Icon } from "./Icon";
import { SlideToBook } from "./SlideToBook";
import { CheckInnPay } from "./CheckInnPay";
import { Segmented, SlideUp, Spinner } from "./ui";
import { notifyBooked } from "../lib/notify";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** The website's booking form, in its phone sheet: green header, dates, guests, times, details, fee, slide to book. */
export function BookingSheet({ open, onClose, d, initialDate, initialSlot }: { open: boolean; onClose: () => void; d: RestaurantDetail; initialDate?: string; initialSlot?: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const fx = useFx();
  const { token, user, signIn } = useSession();
  const r = d.restaurant;
  const dates = Array.from({ length: 14 }, (_, i) => addDays(d.now.date, i));
  const [date, setDate] = useState(initialDate && dates.includes(initialDate) ? initialDate : dates[0]);
  const [slot, setSlot] = useState(initialSlot && d.slots.includes(initialSlot) ? initialSlot : "");
  const [meal, setMeal] = useState<string | null>(null);
  const [guests, setGuests] = useState(2);
  const [seats, setSeats] = useState<{ date: string; usage: Record<string, number>; blocked: string[]; failed?: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const [editDetails, setEditDetails] = useState(false);
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // The guest's choice for the fee, as on the website: pay now (CheckInn Pay) or at the restaurant (the default).
  const [payChoice, setPayChoice] = useState<"now" | "venue">("venue");
  // A table held for payment while the CheckInn Pay window is open.
  const [payment, setPayment] = useState<{ code: string; amount: number } | null>(null);

  // An open-table chip picked again while the sheet is closed: start on that time.
  const [seed, setSeed] = useState(`${initialDate}|${initialSlot}`);
  if (seed !== `${initialDate}|${initialSlot}`) {
    setSeed(`${initialDate}|${initialSlot}`);
    if (initialDate && dates.includes(initialDate)) setDate(initialDate);
    if (initialSlot && d.slots.includes(initialSlot)) setSlot(initialSlot);
  }
  // Signed in after opening: fill in the guest's details.
  const [seenUser, setSeenUser] = useState(user?.id);
  if (seenUser !== user?.id) {
    setSeenUser(user?.id);
    if (user) {
      setName(user.name);
      setPhone(user.phone ?? "");
      setEmail(user.email);
    }
  }

  useEffect(() => {
    let live = true;
    api<{ usage: Record<string, number>; blocked: string[] }>(`/api/availability?restaurantId=${r.id}&date=${date}`).then(
      (x) => live && setSeats({ date, usage: x.usage ?? {}, blocked: x.blocked ?? [] }),
      () => live && setSeats({ date, usage: {}, blocked: [], failed: true }),
    );
    return () => {
      live = false;
    };
  }, [r.id, date, retry]);

  const loading = seats?.date !== date;
  const usage = loading ? {} : seats!.usage;
  const blocked = loading ? [] : seats!.blocked;
  const isPast = (s: string) => date === d.now.date && toMin(s) <= d.now.minutes + 30;
  const slotState = (s: string) => {
    if (isPast(s)) return { ok: false, label: "" };
    if (blocked.includes(s)) return { ok: false, label: "Closed" };
    const left = r.capacity_per_slot - (usage[s] ?? 0);
    if (left < guests) return { ok: false, label: "Full" };
    return { ok: true, label: left <= 8 ? `${left} left` : "" };
  };
  // A chosen time that becomes unavailable after changing the day or party size is dropped.
  if (slot && !loading && !slotState(slot).ok) setSlot("");

  const groups = [
    { name: "Breakfast & Lunch", items: d.slots.filter((s) => s < "16:00") },
    { name: "Dinner", items: d.slots.filter((s) => s >= "16:00") },
  ].filter((g) => g.items.length);
  const activeMeal = meal ?? groups.find((g) => g.items.includes(slot))?.name ?? groups.find((g) => g.items.some((s) => !isPast(s)))?.name ?? groups[0]?.name;
  const totalOff = r.discount_percent + r.member_extra;
  const collapsed = Boolean(user?.name && user.phone) && !editDetails;
  const guestLabel = `${guests} ${guests === 1 ? "guest" : "guests"}`;
  const fee = r.booking_fee * guests;
  const eligible = d.coupons.filter((c) => guests >= c.min_guests && couponDiscount(c, fee) > 0).sort((a, b) => couponDiscount(b, fee) - couponDiscount(a, fee));
  const coupon = eligible.find((c) => c.code === picked) ?? eligible[0] ?? null;
  const off = coupon ? couponDiscount(coupon, fee) : 0;
  const toPay = fee - off;
  const payNow = Boolean(d.payNow) && payChoice === "now" && toPay > 0;

  // Celebrate each offer once it's on screen: when the sheet first shows it, and whenever another one is applied.
  const offerBox = useRef<HostInstance>(null);
  useEffect(() => {
    if (!open || !coupon) return;
    const id = setTimeout(() => offerBox.current?.measureInWindow((x, y, w, h) => w && fx.confetti(x + w / 2, y + h / 2, w)), 500);
    return () => clearTimeout(id);
  }, [open, coupon?.code, fx]); // eslint-disable-line react-hooks/exhaustive-deps

  const bookingRef = useRef(false);
  const book = async () => {
    if (bookingRef.current) return false;
    setError(null);
    // Signed out: sign in first; their details then fill in and they slide again.
    if (!token) {
      await signIn().catch(() => false);
      return false;
    }
    bookingRef.current = true;
    setBusy(true);
    try {
      const res = await api<{ code: string; pay?: { amount: number; holdMinutes: number } }>("/api/app/bookings", {
        token,
        method: "POST",
        body: { restaurantId: r.id, date, slot, guests, name, phone, email, request, coupon: coupon?.code ?? "", pay: payNow ? "now" : "venue" },
      });
      // Pay now: the table is held while CheckInn Pay opens; it's booked once paid.
      if (res.pay) setPayment({ code: res.code, amount: res.pay.amount });
      else {
        booked(res.code);
        return true;
      }
    } catch (e) {
      setError((e as Error).message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      bookingRef.current = false;
      setBusy(false);
    }
  };

  // Booked: the invoice prints out of its slot on the booking's page (PrintedInvoice).
  const booked = (code: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (token) notifyBooked(token, { code, name: r.name, date, slot, guests }).catch(() => {});
    onClose();
    router.push({ pathname: "/booking/[code]", params: { code, new: "1" } });
  };

  const paid = async (ok: boolean) => {
    const held = payment!;
    setPayment(null);
    if (ok) return booked(held.code);
    // Closed without paying: free the seats. If the payment went through but its reply was lost, the table is booked.
    const r2 = await api<{ confirmed: boolean }>(`/api/app/bookings/${held.code}/pay`, { token, method: "DELETE" }).catch(() => ({ confirmed: false }));
    if (r2.confirmed) booked(held.code);
    else setError("Payment cancelled, so your table isn't booked yet. Try again, or choose to pay at the restaurant.");
  };

  const label = (text: string, extra?: React.ReactNode) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 8 }}>
      <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>{text}</Text>
      {extra}
    </View>
  );
  const input = (value: string, set: (v: string) => void, placeholder: string, opts: Partial<React.ComponentProps<typeof TextInput>> = {}) => (
    <TextInput
      value={value}
      onChangeText={set}
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      style={{ borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16, color: t.text }}
      {...opts}
    />
  );

  return (
    <>
    <SlideUp open={open} onClose={onClose} inline>
      <KeyboardAvoidingView behavior={Platform.OS === "android" ? "padding" : undefined} enabled={Platform.OS === "android"}>
        <View style={{ maxHeight: Dimensions.get("window").height * 0.9, backgroundColor: t.card, borderTopLeftRadius: 12, borderTopRightRadius: 12, overflow: "hidden" }}>
          <View style={{ backgroundColor: brand[600], paddingHorizontal: 24, paddingTop: 12, paddingBottom: 20 }}>
            <View style={{ alignSelf: "center", width: 40, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)", marginBottom: 12 }} />
            <Pressable onPress={onClose} accessibilityLabel="Close" style={{ position: "absolute", right: 16, top: 20, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}>
              <Icon name="x" size={20} color="#fff" />
            </Pressable>
            <Text style={{ fontSize: 14, color: "rgba(255,255,255,0.75)" }}>{r.name}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="calendar" size={20} color={brand.gold300} />
              <Text style={{ fontFamily: fonts.display, fontSize: 20, color: "#fff" }}>Reserve a table</Text>
            </View>
            {totalOff > 0 && (
              <View style={{ marginTop: 4, flexDirection: "row", alignItems: "center", gap: 6 }}>
                {r.member_extra > 0 && <Icon name="crown" size={16} color={brand.gold300} />}
                <Text style={{ fontSize: 14, color: brand.gold300 }}>Flat {totalOff}% off your bill</Text>
              </View>
            )}
          </View>

          {/* On iPhone the list moves the field being typed in (e.g. the mobile number) up above the keyboard. */}
          <ScrollView
            contentContainerStyle={{ padding: 24, gap: 24 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            <View>
              {label("Date")}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
                {dates.map((x, i) => {
                  const on = x === date;
                  const dd = day(x);
                  return (
                    <Pressable
                      key={x}
                      onPress={() => setDate(x)}
                      style={{ width: 64, alignItems: "center", borderRadius: 12, borderWidth: 1, paddingVertical: 8, borderColor: on ? brand[600] : t.line, backgroundColor: on ? brand[600] : "transparent" }}
                    >
                      <Text style={{ fontSize: 12, color: on ? "rgba(255,255,255,0.8)" : t.muted }}>{i === 0 ? "Today" : DAYS[dd.getUTCDay()]}</Text>
                      <Text style={{ fontSize: 18, fontWeight: "700", color: on ? "#fff" : t.text }}>{dd.getUTCDate()}</Text>
                      <Text style={{ fontSize: 12, color: on ? "rgba(255,255,255,0.8)" : t.muted }}>{MONTHS[dd.getUTCMonth()]}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View>
              {label("Guests")}
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingHorizontal: 16, paddingVertical: 4 }}>
                <Pressable onPress={() => setGuests(Math.max(1, guests - 1))} style={{ padding: 12 }} accessibilityLabel="Fewer guests">
                  <Icon name="minus" size={16} color={t.text} />
                </Pressable>
                <Text style={{ fontWeight: "600", fontSize: 16, color: t.text }}>{guestLabel}</Text>
                <Pressable onPress={() => setGuests(Math.min(20, guests + 1))} style={{ padding: 12 }} accessibilityLabel="More guests">
                  <Icon name="plus" size={16} color={t.text} />
                </Pressable>
              </View>
            </View>

            <View>
              {label("Time", loading ? <Spinner size={14} color={t.text} /> : null)}
              {seats?.failed && !loading && (
                <Text style={{ marginBottom: 8, fontSize: 12, color: t.muted }}>
                  Couldn&apos;t check which times are free.{" "}
                  <Text onPress={() => setRetry((n) => n + 1)} style={{ fontWeight: "600", color: t.green, textDecorationLine: "underline" }}>
                    Try again
                  </Text>
                </Text>
              )}
              {groups.length > 1 && (
                <Segmented
                  style={{ marginBottom: 12 }}
                  items={groups.map((g) => ({ id: g.name, label: `${g.name === "Dinner" ? "Dinner" : "Lunch"} · ${fmtTime(g.items[0])}` }))}
                  value={activeMeal}
                  onChange={setMeal}
                />
              )}
              {groups
                .filter((g) => g.name === activeMeal)
                .map((g) => (
                  <View key={g.name} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {g.items.map((s) => {
                      const st = slotState(s);
                      const on = s === slot;
                      const off = !st.ok || loading;
                      return (
                        <Pressable
                          key={s}
                          disabled={off}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setSlot(s);
                          }}
                          style={{
                            width: "31.5%",
                            alignItems: "center",
                            borderRadius: 8,
                            borderWidth: 1,
                            paddingVertical: 8,
                            borderColor: on ? brand[600] : t.line,
                            backgroundColor: on ? brand[600] : "transparent",
                            opacity: off ? 0.35 : 1,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "500", color: on ? "#fff" : t.text }}>{fmtTime(s)}</Text>
                          {st.label ? <Text style={{ fontSize: 10, color: on ? "rgba(255,255,255,0.8)" : t.green500 }}>{st.label}</Text> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
            </View>

            {!token ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: t.dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", paddingHorizontal: 16, paddingVertical: 12 }}>
                <Icon name="user" size={20} color={t.muted} />
                <Text style={{ flex: 1, fontSize: 14, color: t.muted }}>Sign in to book and to manage your bookings later.</Text>
                <Text onPress={() => signIn()} style={{ fontWeight: "600", color: t.green }}>
                  Sign in
                </Text>
              </View>
            ) : collapsed ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: t.dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", paddingHorizontal: 16, paddingVertical: 12 }}>
                <Icon name="user" size={20} color={t.muted} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: t.muted }}>
                  Booking as <Text style={{ fontWeight: "700", color: t.text }}>{user!.name}</Text> · {user!.phone}
                </Text>
                <Text onPress={() => setEditDetails(true)} style={{ fontWeight: "600", color: t.green }}>
                  Edit
                </Text>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>Your details</Text>
                {input(name, setName, "Full name", { autoComplete: "name", textContentType: "name" })}
                {input(phone, setPhone, "Mobile number", { keyboardType: "phone-pad", autoComplete: "tel", textContentType: "telephoneNumber" })}
                {input(email, setEmail, "Email (for confirmation)", { keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" })}
                {input(request, setRequest, "Special request (birthday, window seat…)", { multiline: true, style: { borderRadius: 12, borderWidth: 1, borderColor: t.line, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16, color: t.text, minHeight: 64 } })}
              </View>
            )}

            {fee > 0 && (
              <View style={{ borderRadius: 12, backgroundColor: t.sand, paddingHorizontal: 16, paddingVertical: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="ticket" size={16} color={t.green} />
                    <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>Table booking fee</Text>
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>
                    {off > 0 && <Text style={{ fontWeight: "400", color: t.muted, textDecorationLine: "line-through" }}>{inr(fee)} </Text>}
                    {toPay > 0 ? inr(toPay) : "Free"}
                  </Text>
                </View>
                <Text style={{ marginTop: 2, fontSize: 12, color: t.muted }}>
                  {inr(r.booking_fee)} × {guestLabel}
                  {toPay > 0 ? (payNow ? " · paid now to confirm your table · non-refundable" : " · paid at the restaurant") : ""}
                </Text>
                {coupon && <AppliedOffer boxRef={offerBox} fee={fee} offers={eligible} applied={coupon} onPick={setPicked} />}
              </View>
            )}

            {toPay > 0 && d.payNow && (
              <View>
                {label("How would you like to pay?")}
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {(
                    [
                      { id: "now", title: "Pay now", hint: "CheckInn Pay · UPI or card", icon: "shield" },
                      { id: "venue", title: "At the restaurant", hint: "Pay when you arrive", icon: "store" },
                    ] as const
                  ).map((o) => {
                    const on = payChoice === o.id;
                    return (
                      <Pressable
                        key={o.id}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setPayChoice(o.id);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        style={{ flex: 1, flexDirection: "row", gap: 8, borderRadius: 12, borderWidth: 1, padding: 12, borderColor: on ? brand[500] : t.line, backgroundColor: on ? t.brand50 : "transparent" }}
                      >
                        <View style={{ marginTop: 2 }}>
                          <Icon name={o.icon} size={16} color={on ? t.green : t.muted} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 14, fontWeight: "600", color: t.text }}>{o.title}</Text>
                          <Text style={{ marginTop: 2, fontSize: 12, color: t.muted }}>{o.hint}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {error && (
              <View style={{ borderRadius: 8, backgroundColor: t.redBg, paddingHorizontal: 16, paddingVertical: 8 }}>
                <Text style={{ fontSize: 14, color: t.red }}>{error}</Text>
              </View>
            )}
          </ScrollView>
          <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hair, paddingHorizontal: 24, paddingTop: 12, paddingBottom: insets.bottom + 16 }}>
            <SlideToBook label={!token ? "Sign in to book" : slot ? `Slide to ${payNow ? `pay ${inr(toPay)}` : "book"} · ${fmtTime(slot)}` : "Select a time"} disabled={Boolean(token) && !slot} busy={busy} onSubmit={book} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SlideUp>
    <CheckInnPay
      open={payment !== null}
      amount={payment?.amount ?? toPay}
      label={`Table at ${r.name} · ${guestLabel}`}
      success="your table is booked"
      pay={(body) => (payment ? api(`/api/app/bookings/${payment.code}/pay`, { token, method: "POST", body }) : Promise.resolve({ paid: false, error: "Payment window closed." }))}
      onDone={paid}
    />
    </>
  );
}

/** The offer applied to this booking, and the other offers that fit to switch to. */
function AppliedOffer({ boxRef, fee, offers, applied, onPick }: { boxRef: React.Ref<HostInstance>; fee: number; offers: Coupon[]; applied: Coupon; onPick: (code: string) => void }) {
  const t = useTheme();
  const others = offers.filter((c) => c.code !== applied.code);
  return (
    <View style={{ marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hair, paddingTop: 12 }}>
      <View
        ref={boxRef}
        style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(29,102,80,0.4)", backgroundColor: t.card, paddingHorizontal: 12, paddingVertical: 8 }}
      >
        <Icon name="percent" size={20} color={t.green} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: "600", color: t.green, fontSize: 14 }}>{applied.title}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="check" size={14} color={t.green} />
            <Text style={{ fontSize: 12, color: t.muted }}>Applied automatically</Text>
          </View>
        </View>
        <Text style={{ fontWeight: "600", color: t.green, fontSize: 14 }}>−{inr(couponDiscount(applied, fee))}</Text>
      </View>
      {others.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 8, alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: t.muted }}>Or use</Text>
          {others.slice(0, 3).map((c) => (
            <Pressable
              key={c.code}
              onPress={() => onPick(c.code)}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(29,102,80,0.5)", backgroundColor: t.card, paddingHorizontal: 12, paddingVertical: 4 }}
            >
              {c.mine && (
                <View style={{ borderRadius: 999, backgroundColor: brand.gold300, paddingHorizontal: 6 }}>
                  <Text style={{ fontSize: 10, fontWeight: "600", color: brand.gold600 }}>Won</Text>
                </View>
              )}
              <Text style={{ fontSize: 12, fontWeight: "600", color: t.green }}>
                {c.title} · −{inr(couponDiscount(c, fee))}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
