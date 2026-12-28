"use client";

import { useEffect } from "react";

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "";

/**
 * Keeps phones on the newest version. An app added to the home screen (and a Safari tab left open) stays paused in
 * the background with the code it first loaded, so changes to the site don't show. Whenever the app comes back to the
 * screen, it asks which build is live and, if that is newer, reloads straight away, before anyone has started tapping.
 */
export function AppUpdate() {
  useEffect(() => {
    if (!BUILD) return;
    let away = 0;
    const check = async () => {
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { build } = (await r.json()) as { build?: string };
        if (build && build !== BUILD) location.reload();
      } catch {
        // offline: try again next time
      }
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") away = Date.now();
      else if (away && Date.now() - away > 5000) void check();
    };
    // Opened from the app switcher: iPhone may restore the page from memory without running it again.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) void check();
    };
    document.addEventListener("visibilitychange", onVis);
    addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      removeEventListener("pageshow", onShow);
    };
  }, []);
  return null;
}
