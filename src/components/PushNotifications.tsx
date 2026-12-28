"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, BellOff, Loader2, X } from "lucide-react";
import { disablePush, enablePush, inInstalledApp, syncPush, usePush, warmPush } from "@/lib/push-client";

const ASKED = "checkinn_push_asked"; // when this phone last said "Not now" to the card

/**
 * Keeps this phone's real notifications current (its city and account), and once, in the installed app, offers to
 * turn them on with a card at the top. "Not now" hides it for 30 days; the Profile page has the switch for later.
 */
export function PushSetup() {
  const state = usePush();
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void syncPush();
  }, [pathname]);
  useEffect(() => {
    let away = 0;
    const vis = () => {
      if (document.hidden) away = Date.now();
      else if (Date.now() - away > 5000) void syncPush(true);
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);

  useEffect(() => {
    if (state !== "off" || !inInstalledApp() || pathname !== "/") return;
    let asked = 0;
    try {
      asked = Number(localStorage.getItem(ASKED)) || 0;
    } catch {}
    if (Date.now() - asked < 30 * 864e5) return;
    warmPush();
    const t = window.setTimeout(() => setShow(true), 4000);
    return () => window.clearTimeout(t);
  }, [state, pathname]);

  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(ASKED, String(Date.now()));
    } catch {}
  };
  if (!show || state === "on") return null;

  return (
    <aside
      aria-label="Turn on notifications"
      className="install-card fixed inset-x-2.5 top-[calc(env(safe-area-inset-top,0px)+4.5rem)] z-45 flex items-center gap-3 rounded-[20px] bg-brand-900/95 p-3 pr-2 text-white shadow-[0_14px_38px_-12px_rgba(6,31,25,0.7)] ring-1 ring-gold-400/40 backdrop-blur-xl md:hidden print:hidden"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] bg-white/10 text-gold-400 ring-1 ring-white/10">
        <Bell className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[13.5px] font-semibold leading-tight">Turn on notifications</b>
        <span className="block text-[11.5px] leading-snug text-white/65">Booking confirmations and new offers, even when the app is closed.</span>
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await enablePush();
          setBusy(false);
          close();
        }}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-gold-400 px-4 py-2 text-sm font-bold text-brand-900"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        Turn on
      </button>
      <button type="button" onClick={close} aria-label="Not now" className="shrink-0 rounded-full p-1.5 text-white/55 transition-colors hover:text-white">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </aside>
  );
}

/** The Profile page's switch: on/off, or why it can't be turned on here. */
export function NotificationsRow() {
  const state = usePush();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void syncPush(true);
    warmPush();
  }, []);
  if (state === "loading" || state === "unsupported") return null;

  const note =
    state === "needs-install"
      ? "On iPhone, add CheckInn to your Home Screen (Share → Add to Home Screen), then turn them on in the app."
      : state === "blocked"
        ? "Blocked for CheckInn. Allow them in your phone's Settings → Notifications."
        : "Booking confirmations and new offers, even when the app is closed.";
  const on = state === "on";
  const canToggle = state === "on" || state === "off";

  return (
    <div className="flex items-center gap-3 px-4 py-4">
      <span className="text-brand-600">{on ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Notifications</span>
        <span className="block text-xs leading-snug text-muted">{note}</span>
      </span>
      {canToggle && (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Notifications"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await (on ? disablePush() : enablePush());
            setBusy(false);
          }}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? "bg-brand-600" : "bg-black/15"}`}
        >
          <span className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
        </button>
      )}
    </div>
  );
}
