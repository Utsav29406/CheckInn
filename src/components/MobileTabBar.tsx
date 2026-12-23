"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Compass, House, UserRound } from "lucide-react";

const TABS = [
  { href: "/", label: "Home", icon: House, match: (p: string) => p === "/" },
  { href: "/restaurants", label: "Explore", icon: Compass, match: (p: string) => p.startsWith("/restaurants") },
  { href: "/bookings", label: "Bookings", icon: CalendarDays, match: (p: string) => p.startsWith("/bookings") },
  { href: "/account", label: "Profile", icon: UserRound, match: (p: string) => ["/account", "/login", "/signup"].includes(p) },
];

const EASE = "[transition-timing-function:cubic-bezier(.2,.8,.2,1)]";

/**
 * Phone-only floating bottom navigation. A pill slides to the tapped tab straight away, before the page has loaded.
 * On restaurant pages the bar sinks away and the "Book a table" bar (BookingPanel) rises in its place.
 * Android: a Material bar floating above the bottom edge in frosted white glass, a soft green pill behind the icon.
 * iPhone: a clear liquid-glass capsule (.tab-glass in globals.css) with a glass droplet behind the whole tab, which
 * stretches like liquid as it moves to another tab and swells while a finger is on a tab.
 */
export function MobileTabBar() {
  const pathname = usePathname();
  // The tab just tapped, so the pill moves on the tap instead of when the next page arrives.
  const [tapped, setTapped] = useState<{ from: string; index: number } | null>(null);
  const hidden = /^\/restaurants\/[^/]+$/.test(pathname);
  const current = TABS.findIndex((t) => t.match(pathname));
  const index = tapped && tapped.from === pathname ? tapped.index : current;
  const [pressed, setPressed] = useState(false);
  const drop = useRef<HTMLSpanElement>(null);
  const last = useRef(index);

  // iPhone: the droplet stretches along its path, then wobbles to rest (further moves stretch more).
  useEffect(() => {
    const from = last.current;
    last.current = index;
    if (from < 0 || index < 0 || from === index || document.documentElement.dataset.os !== "ios") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stretch = 1 + 0.18 * Math.min(Math.abs(index - from), 2);
    drop.current?.animate(
      [{ transform: "scale(1,1)" }, { transform: `scale(${stretch},.84)`, offset: 0.35 }, { transform: "scale(.95,1.06)", offset: 0.7 }, { transform: "scale(1,1)" }],
      { duration: 600, easing: "ease-out" },
    );
  }, [index]);

  useEffect(() => {
    if (!pressed) return;
    const up = () => setPressed(false);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    return () => {
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
    };
  }, [pressed]);

  return (
    <div
      inert={hidden}
      aria-hidden={hidden || undefined}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 transition-[translate,opacity] duration-450 md:hidden motion-reduce:transition-none ${EASE} ${hidden ? "translate-y-[calc(100%+1rem)] opacity-0" : ""}`}
    >
      <nav
        className={[
          "pointer-events-auto relative mx-3 mb-[calc(1rem+env(safe-area-inset-bottom))] grid h-18 grid-cols-4 rounded-[28px] frosted-glass tab-glass",
          "ios:mx-5 ios:mb-[calc(1.5rem+env(safe-area-inset-bottom))] ios:h-16 ios:rounded-full ios:p-1",
        ].join(" ")}
      >
        {/* The sliding pill: one quarter of the bar wide, moved a whole tab at a time. */}
        {index >= 0 && (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/4 ios:inset-y-1 ios:left-1 ios:w-[calc((100%-0.5rem)/4)]">
            <span
              className={`absolute inset-0 transition-transform duration-500 motion-reduce:transition-none ${EASE}`}
              style={{ transform: `translateX(${index * 100}%)` }}
            >
              <span
                ref={drop}
                data-press={pressed || undefined}
                className="absolute top-2.5 left-1/2 h-8 w-14 -translate-x-1/2 frosted-pill tab-drop rounded-full ios:inset-0 ios:top-0 ios:left-0 ios:h-auto ios:w-auto ios:translate-x-0"
              />
            </span>
          </span>
        )}
        {TABS.map(({ href, label, icon: Icon }, i) => {
          const active = i === index;
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setTapped({ from: pathname, index: i })}
              onPointerDown={() => setPressed(true)}
              data-on={active || undefined}
              aria-current={i === current ? "page" : undefined}
              className={[
                "relative flex flex-col items-center justify-center gap-1 pt-0.5 text-xs transition-colors duration-300 active:scale-95 motion-reduce:transition-none",
                "ios:gap-px ios:rounded-full ios:pt-0 ios:text-[10px] ios:font-semibold",
                active ? "font-bold text-brand-700" : "font-medium text-[#5b625e]",
              ].join(" ")}
            >
              <span className="grid h-8 w-14 place-items-center ios:h-auto ios:w-auto">
                <Icon className="h-5.5 w-5.5 transition-[stroke-width] duration-300" strokeWidth={active ? 2.3 : 1.8} />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
