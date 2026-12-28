"use client";

import { useSyncExternalStore } from "react";

/*
 * Real notifications on this phone (Web Push; the server side is lib/push, the service worker shows them).
 * Android: any browser or the installed app. iPhone (iOS 16.4+): only in the app opened from the Home Screen; in a
 * Safari tab the browser has no push at all, so there we say to add CheckInn to the Home Screen first.
 */

export type PushState = "loading" | "unsupported" | "needs-install" | "blocked" | "off" | "on";

const ON = "checkinn_push_on"; // this phone gets real notifications (AppNotifications then stays quiet)
const CITY = "checkinn_city";

let state: PushState = "loading";
const listeners = new Set<() => void>();
const set = (s: PushState) => {
  state = s;
  try {
    if (s === "on") localStorage.setItem(ON, "1");
    else if (s !== "loading") localStorage.removeItem(ON);
  } catch {}
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const usePush = () => useSyncExternalStore(subscribe, () => state, () => "loading" as PushState);

/** Real notifications are on here: in-app cards would only repeat them. */
export const pushOnHere = () => {
  try {
    return localStorage.getItem(ON) === "1" && Notification.permission === "granted";
  } catch {
    return false;
  }
};

const ios = () => document.documentElement.dataset.os === "ios";
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let key: Promise<Uint8Array<ArrayBuffer>> | null = null;
function serverKey() {
  key ??= fetch("/api/push", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no key"))))
    .then(({ key: k }: { key: string }) => {
      const raw = atob(k.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (k.length % 4)) % 4));
      return Uint8Array.from(raw, (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
    })
    .catch((e) => {
      key = null;
      throw e;
    });
  return key;
}

async function registration() {
  // Registered by InstallApp in production; register here too, so turning notifications on never waits on it.
  if (!navigator.serviceWorker.controller) await navigator.serviceWorker.register("/sw.js").catch(() => {});
  return navigator.serviceWorker.ready;
}

async function save(sub: PushSubscription) {
  let city: string | null = null;
  try {
    city = localStorage.getItem(CITY);
  } catch {}
  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: sub.toJSON(), city: city ?? "Ahmedabad" }),
  });
  if (!res.ok) throw new Error("not saved");
}

let lastSync = 0;
let lastCity: string | null = null;
/**
 * Works out the state, and (when on) tells the server this phone's current city and account. Cheap; called when the
 * app opens, comes back, and after moving between pages (at most once a minute unless the city changed).
 */
export async function syncPush(force = false) {
  if (!supported()) return set(ios() && !standalone() ? "needs-install" : "unsupported");
  if (Notification.permission === "denied") return set("blocked");
  let city: string | null = null;
  try {
    city = localStorage.getItem(CITY);
  } catch {}
  if (!force && state !== "loading" && city === lastCity && Date.now() - lastSync < 60_000) return;
  lastSync = Date.now();
  lastCity = city;
  try {
    const reg = await registration();
    let sub = await reg.pushManager.getSubscription();
    if (Notification.permission !== "granted") {
      if (sub) await sub.unsubscribe().catch(() => {});
      return set("off");
    }
    let wanted = false;
    try {
      wanted = localStorage.getItem(ON) === "1";
    } catch {}
    // Allowed, but the phone dropped its push address (iPhone does after a reinstall): quietly get a new one.
    if (!sub && wanted) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await serverKey() });
    if (!sub) return set("off");
    await save(sub);
    set("on");
  } catch {
    if (state === "loading") set("off");
  }
}

/** Turns notifications on. Call straight from a tap: the phone asks the person first. */
export async function enablePush(): Promise<boolean> {
  if (!supported()) return false;
  try {
    // Ask first, while the tap still counts (iPhone only shows its question in answer to a tap).
    const asked = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (asked !== "granted") {
      set(asked === "denied" ? "blocked" : "off");
      return false;
    }
    const reg = await registration();
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await serverKey() }));
    await save(sub);
    set("on");
    return true;
  } catch {
    set(Notification.permission === "denied" ? "blocked" : "off");
    return false;
  }
}

export async function disablePush() {
  try {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub?.endpoint ?? null }) });
    await sub?.unsubscribe();
  } catch {}
  set("off");
}

/** Get the key ahead of a tap, so enablePush has nothing slow to wait for before the phone's question. */
export const warmPush = () => {
  if (supported()) serverKey().catch(() => {});
};
export const inInstalledApp = standalone;
