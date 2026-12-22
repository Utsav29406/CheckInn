"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Names shown when moving to each page. A link can name its own page with data-reveal (restaurant cards use the restaurant's name).
 * An empty name (the home page) means a plain, quicker fade with no name.
 */
const NAMES: Record<string, string> = {
  "/": "",
  "/restaurants": "Restaurants",
  "/offers": "Offers",
  "/membership": "CheckInn Club",
  "/partner": "For Restaurants",
  "/bookings": "My Bookings",
  "/account": "Your profile",
  "/login": "Sign in",
  "/signup": "Join free",
};

/** How long the name stays on screen at least, so it reads as a moment rather than a flicker. A plain fade needs only the cover. */
const HOLD = 1000;
const HOLD_PLAIN = 320;
/** If the next page is slow, the cover lifts anyway after this long. */
const GIVE_UP = 8000;

/**
 * Computers only: changing pages fades the page out, shows the next page's name in large italic letters, then the new page
 * rises in. Only opacity and transform are animated, so it stays smooth. Phones, back/forward, links that open new tabs
 * and links within the same page are left alone, as is anyone who has asked their computer for less motion.
 */
export function PageReveal() {
  const router = useRouter();
  const pathname = usePathname();
  const [name, setName] = useState<string | null>(null);
  const [phase, setPhase] = useState<"in" | "out" | null>(null);
  const started = useRef(0);
  const from = useRef("");
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!matchMedia("(min-width: 768px)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.closest("[data-no-reveal]")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || url.pathname.startsWith("/admin") || url.pathname.startsWith("/api")) return;
      const label = a.dataset.reveal || NAMES[url.pathname];
      if (label === undefined) return;
      // Take over from the link: cover the page and show the name first, then move.
      e.preventDefault();
      e.stopPropagation();
      timers.current.forEach(clearTimeout);
      timers.current = [];
      from.current = location.pathname;
      started.current = performance.now();
      router.prefetch(url.pathname + url.search);
      setName(label);
      setPhase("in");
      timers.current.push(window.setTimeout(() => router.push(url.pathname + url.search + url.hash), 280));
      timers.current.push(window.setTimeout(() => setPhase((p) => (p === "in" ? "out" : p)), GIVE_UP));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  // The new page has arrived: once the name has had its moment, lift the cover and let the page rise in.
  useEffect(() => {
    if (phase !== "in" || pathname === from.current) return;
    const wait = Math.max(0, (name ? HOLD : HOLD_PLAIN) - (performance.now() - started.current));
    const t = window.setTimeout(() => {
      setPhase("out");
      document.querySelector("main")?.animate(
        [{ opacity: 0, transform: "translate3d(0,28px,0)" }, { opacity: 1, transform: "none" }],
        { duration: 850, delay: name ? 220 : 0, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" },
      );
    }, wait);
    timers.current.push(t);
  }, [pathname, phase, name]);

  useEffect(() => {
    if (phase !== "out") return;
    const t = window.setTimeout(() => {
      setPhase(null);
      setName(null);
    }, 760);
    timers.current.push(t);
  }, [phase]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  if (name === null || !phase) return null;
  return (
    <div className={`page-reveal page-reveal-${phase}`} aria-hidden="true">
      {name && <span>{name}</span>}
    </div>
  );
}
