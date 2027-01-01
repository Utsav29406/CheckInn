import { useEffect, useState } from "react";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import { api, fmtDate, fmtTime, type Booking } from "./api";

/**
 * Notifications made on the phone itself (local), which work in Expo Go: "Booking confirmed" straight after a booking,
 * and a reminder 2 hours before each upcoming table. The reminders are handed to iOS, so they arrive even when the
 * app is closed. Offers and discounts sent from the site need real push, which needs the app's own build.
 */
const KEY = "checkinn_notify";
const BEFORE = 2 * 60 * 60 * 1000;

// Show them as a banner even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let on: boolean | null = null;
const listeners = new Set<(v: boolean) => void>();
const set = (v: boolean) => {
  on = v;
  listeners.forEach((l) => l(v));
};

async function isOn() {
  if (on === null) {
    const [saved, perm] = await Promise.all([SecureStore.getItemAsync(KEY).catch(() => null), Notifications.getPermissionsAsync()]);
    on = saved === "on" && perm.granted;
  }
  return on;
}

/** The switch's value, kept in step everywhere it shows. null while it is being read. */
export function useNotifications() {
  const [value, setValue] = useState<boolean | null>(on);
  useEffect(() => {
    let live = true;
    isOn().then((v) => live && setValue(v));
    listeners.add(setValue);
    return () => {
      live = false;
      listeners.delete(setValue);
    };
  }, []);
  return value;
}

/** Asks iOS for permission. "denied" means it was refused earlier and can only be turned on in Settings. */
export async function turnOn(token: string | null): Promise<"on" | "denied"> {
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return "denied";
  await SecureStore.setItemAsync(KEY, "on").catch(() => {});
  set(true);
  if (token) await refreshReminders(token);
  return "on";
}

let syncGen = 0;

export async function turnOff() {
  syncGen++;
  await SecureStore.setItemAsync(KEY, "off").catch(() => {});
  set(false);
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}

/** When a table starts: the booking's date and time are India time. */
const startsAt = (b: Pick<Booking, "date" | "slot">) => new Date(`${b.date}T${b.slot.slice(0, 5)}:00+05:30`).getTime();

/** Sets the reminders to exactly the upcoming tables (cancelled ones and ones too soon are left out). */
export async function syncReminders(upcoming: Booking[]) {
  if (!(await isOn())) return;
  const gen = ++syncGen;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  if (gen !== syncGen || !(await isOn())) return;
  const now = Date.now();
  for (const b of upcoming) {
    if (gen !== syncGen || !(await isOn())) return;
    if (b.status === "cancelled") continue;
    const at = startsAt(b) - BEFORE;
    if (!(at > now + 60_000)) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Your table at ${b.restaurant.name} is in 2 hours`,
        body: `${fmtTime(b.slot)} · ${b.guests} ${b.guests === 1 ? "guest" : "guests"} · ${b.restaurant.area}`,
        data: { url: `/booking/${b.code}` },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
    }).catch(() => {});
  }
}

export async function refreshReminders(token: string) {
  if (!(await isOn())) return;
  const data = await api<{ upcoming: Booking[] }>("/api/app/bookings", { token }).catch(() => null);
  if (data) await syncReminders(data.upcoming);
}

/** Straight after booking, as the site's "Booking confirmed" notification, then the reminder for it. */
export async function notifyBooked(token: string, b: { code: string; name: string; date: string; slot: string; guests: number }) {
  if (!(await isOn())) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Booking confirmed",
      body: `${b.name} · ${fmtDate(b.date)}, ${fmtTime(b.slot)} · ${b.guests} ${b.guests === 1 ? "guest" : "guests"}`,
      data: { url: `/booking/${b.code}` },
    },
    trigger: null,
  }).catch(() => {});
  await refreshReminders(token);
}

/** Forget everything on sign-out: the reminders belong to the account. */
export const clearReminders = () => {
  syncGen++;
  return Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
};

/** Tapping a notification opens that booking, also when it started the app. */
export function useNotificationTaps(ready: boolean) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready) return;
    const url = last?.notification.request.content.data?.url;
    if (typeof url === "string" && url.startsWith("/booking/")) {
      router.push(url as `/booking/${string}`);
      // Handled once: the next time the app opens it doesn't jump to this booking again.
      Notifications.clearLastNotificationResponse();
    }
  }, [ready, last]);
}
