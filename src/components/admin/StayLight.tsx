"use client";

import { useEffect } from "react";

/** The admin panel is always light: dark mode is switched off while it is open and back on when leaving it. */
export function StayLight() {
  useEffect(() => {
    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    html.classList.remove("dark");
    return () => {
      if (wasDark) html.classList.add("dark");
    };
  }, []);
  return null;
}
