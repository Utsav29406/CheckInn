"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BAR, THEME_KEY, VEG_COOKIE } from "@/lib/theme";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Shows a short message under the top bar (one at a time). */
function toast(text: string) {
  document.querySelector(".pref-toast")?.remove();
  const t = document.createElement("div");
  t.className = "pref-toast";
  t.setAttribute("role", "status");
  t.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="#22a052" stroke-width="1.6"/><circle cx="8" cy="8" r="3.6" fill="#22a052"/></svg>`;
  t.append(text);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add("show"));
  setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => t.remove(), 400);
  }, 2000);
}

/**
 * Veg mode: hides non-veg restaurants everywhere until it is turned off. Saved in a cookie so the server sends
 * pure veg lists. On the page already showing, the non-veg places (marked data-food="nonveg") fold away first.
 */
export function VegSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const btn = useRef<HTMLButtonElement>(null);

  // The server's answer wins after a refresh (another tab may have changed it).
  useEffect(() => setOn(initial), [initial]);

  function toggle() {
    const next = !on;
    setOn(next);
    document.cookie = `${VEG_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
    const html = document.documentElement;
    const non = [...document.querySelectorAll<HTMLElement>('[data-food="nonveg"]')].filter((el) => el.offsetParent);
    const calm = reduced();

    if (next && !calm && btn.current) {
      // A green wash spreads from the switch and a few leaves burst out.
      const r = btn.current.getBoundingClientRect();
      const wash = document.createElement("span");
      wash.className = "veg-wash";
      wash.style.left = `${r.left + r.width / 2}px`;
      wash.style.top = `${r.top + r.height / 2}px`;
      document.body.append(wash);
      setTimeout(() => wash.remove(), 950);
      for (let i = 0; i < 9; i++) {
        const leaf = document.createElement("span");
        leaf.className = "veg-leaf";
        const a = Math.PI * (0.15 + 0.7 * Math.random());
        const d = 26 + Math.random() * 30;
        leaf.style.setProperty("--x", `${Math.cos(a + Math.PI) * d * (Math.random() < 0.5 ? -1 : 1)}px`);
        leaf.style.setProperty("--y", `${Math.sin(a) * d * 0.9 + 8}px`);
        leaf.style.setProperty("--r", `${Math.random() * 360 - 180}deg`);
        leaf.style.background = ["#22a052", "#15803d", "#4ade80"][i % 3];
        btn.current.append(leaf);
        setTimeout(() => leaf.remove(), 850);
      }
    }

    const refresh = () => startTransition(() => router.refresh());
    if (next) {
      toast(non.length ? `Veg mode on · ${non.length} non-veg ${non.length === 1 ? "place" : "places"} hidden` : "Veg mode on · pure veg places only");
      if (!non.length || calm) return refresh();
      // Each non-veg place fades and shrinks, one after another; then the rest close up and the server's list arrives.
      non.forEach((el, i) =>
        el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.92) translateX(-16px)" }], {
          duration: 320,
          delay: Math.min(i, 6) * 60,
          easing: "cubic-bezier(.4,0,.6,1)",
          fill: "forwards",
        }),
      );
      setTimeout(() => {
        const hide = () => non.forEach((el) => (el.style.display = "none"));
        const vt = (document as Document & { startViewTransition?: (f: () => void) => unknown }).startViewTransition;
        if (vt) {
          // The veg places on screen each get a name for the moment, so they slide up into the gaps instead of jumping.
          const stay = [...document.querySelectorAll<HTMLElement>('[data-food="veg"]')].filter((el) => {
            const r = el.getBoundingClientRect();
            return el.offsetParent && r.bottom > 0 && r.top < innerHeight;
          });
          stay.forEach((el, i) => (el.style.viewTransitionName = `veg-${i}`));
          html.classList.add("vt-veg");
          const t = vt.call(document, hide) as { finished: Promise<void> };
          t.finished.finally(() => {
            html.classList.remove("vt-veg");
            stay.forEach((el) => (el.style.viewTransitionName = ""));
          });
        } else hide();
        refresh();
      }, 320 + Math.min(non.length - 1, 6) * 60);
    } else {
      toast("Veg mode off · showing all places");
      // The non-veg places the server sends back slide in.
      html.classList.add("veg-back");
      setTimeout(() => html.classList.remove("veg-back"), 2500);
      refresh();
    }
  }

  return (
    <button ref={btn} type="button" role="switch" aria-checked={on} aria-label="Veg mode: pure veg restaurants only" title="Veg mode" onClick={toggle} className="veg-switch">
      <small>VEG</small>
      <span className="veg-track">
        <span className="veg-knob">
          <svg className="mk-non" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="#9aa19d" strokeWidth="1.6" />
            <circle cx="8" cy="8" r="3.6" fill="#9aa19d" />
          </svg>
          <svg className="mk-veg" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="#15803d" strokeWidth="1.6" />
            <circle cx="8" cy="8" r="3.6" fill="#15803d" />
          </svg>
        </span>
      </span>
    </button>
  );
}

/** Light and dark mode: the sun turns into a moon and the new colours spread out from the button in a circle. */
export function ThemeButton({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const isDark = () => document.documentElement.classList.contains("dark");
    setDark(isDark());
    syncBar(isDark());
    // Follow the phone's own setting while this browser has never picked one.
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => {
      try {
        if (localStorage.getItem(THEME_KEY)) return;
      } catch {}
      document.documentElement.classList.toggle("dark", mq.matches);
      setDark(mq.matches);
      syncBar(mq.matches);
    };
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, []);

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    const next = !dark;
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {}
    const flip = () => {
      document.documentElement.classList.toggle("dark", next);
      setDark(next);
      syncBar(next);
    };
    const vt = (document as Document & { startViewTransition?: (f: () => void) => unknown }).startViewTransition;
    if (vt && !reduced()) {
      const r = e.currentTarget.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const s = document.documentElement.style;
      s.setProperty("--tx", `${x}px`);
      s.setProperty("--ty", `${y}px`);
      s.setProperty("--tr", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
      document.documentElement.classList.add("vt-theme");
      const t = vt.call(document, flip) as { finished: Promise<void> };
      t.finished.finally(() => document.documentElement.classList.remove("vt-theme"));
    } else flip();
  }

  return (
    <button type="button" onClick={toggle} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"} className={`theme-btn ${className}`}>
      <span className="sun-wrap">
        <svg className="sun" viewBox="0 0 24 24" aria-hidden="true">
          <mask id="sun-bite">
            <rect width="24" height="24" fill="#fff" />
            <circle className="bite" cx="24" cy="0" r="7" fill="#000" />
          </mask>
          <circle className="core" cx="12" cy="12" r="5" fill="currentColor" mask="url(#sun-bite)" />
          <g className="rays" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M4.6 19.4L6 18M18 6l1.4-1.4" />
          </g>
        </svg>
      </span>
    </button>
  );
}

/** The browser's bar (and Android's status bar) takes the page colour. */
function syncBar(dark: boolean) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? BAR.dark : BAR.light));
}
