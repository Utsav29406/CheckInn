"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Compass, House, UserRound } from "lucide-react";

const TABS = [
  { href: "/", label: "Home", icon: House, match: (p: string) => p === "/" },
  { href: "/restaurants", label: "Explore", icon: Compass, match: (p: string) => p.startsWith("/restaurants") },
  { href: "/bookings", label: "Bookings", icon: CalendarDays, match: (p: string) => p.startsWith("/bookings") },
  { href: "/account", label: "Profile", icon: UserRound, match: (p: string) => ["/account", "/login", "/signup"].includes(p) },
];

const EASE = "[transition-timing-function:cubic-bezier(.2,.8,.2,1)]";

type Drag = { id: number; startX: number; grip: number; left: number; w: number; moved: boolean; x: number; lastX: number; lastT: number; v: number; ry: number };

/**
 * Phone-only floating bottom navigation. A pill slides to the tapped tab straight away, before the page has loaded.
 * On restaurant pages the bar sinks away and the "Book a table" bar (BookingPanel) rises in its place.
 * Android: a Material bar floating above the bottom edge in frosted white glass, a soft green pill behind the icon.
 * iPhone: a clear liquid-glass capsule (.tab-glass in globals.css) with a clear glass cover behind the chosen tab.
 * The cover can be dragged along the bar with a finger: it lifts out of the bar, follows the finger, stretches with
 * speed, and on release snaps to the nearest tab and opens it. A tap still works as before.
 * iPhone extras: while dragged the lens leans in 3D the way it moves (faster = more), showing the side of the glass, and
 * rocks back flat on release. The bar's edge bends what is behind it (SVG filter #tab-lg; Safari may draw the glass
 * without the bend).
 */
export function MobileTabBar({ initial }: { initial?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  // The tab just tapped, so the pill moves on the tap instead of when the next page arrives.
  const [tapped, setTapped] = useState<{ from: string; index: number } | null>(null);
  const hidden = /^\/restaurants\/[^/]+$/.test(pathname);
  const current = TABS.findIndex((t) => t.match(pathname));
  const index = tapped && tapped.from === pathname ? tapped.index : current;
  const [pressed, setPressed] = useState(false);
  // While the cover is dragged: the tab under it (shown as the chosen one).
  const [under, setUnder] = useState<number | null>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const nav = useRef<HTMLElement>(null);
  const slide = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const justDragged = useRef(false);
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

  // iPhone: the bar's glass edge bends what is behind it, as in the preview: an SVG displacement map for a pill, neutral
  // inside and pushing inwards near the rim (#tab-lg, used by .tab-glass in globals.css). Remade when the bar changes size.
  const lg = useRef<SVGFilterElement>(null);
  const lgMap = useRef<SVGFEImageElement>(null);
  useEffect(() => {
    const el = nav.current;
    if (!el || document.documentElement.dataset.os !== "ios") return;
    let size = "";
    const make = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h || `${w}x${h}` === size || !lg.current || !lgMap.current) return;
      size = `${w}x${h}`;
      const k = 2;
      const c = document.createElement("canvas");
      c.width = w * k;
      c.height = h * k;
      const g = c.getContext("2d");
      if (!g) return;
      const im = g.createImageData(c.width, c.height);
      const D = im.data;
      const r = h / 2;
      const band = 17;
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++) {
          const px = (x + 0.5) / k;
          const py = (y + 0.5) / k;
          const dx = px - Math.max(r, Math.min(w - r, px));
          const dy = py - r;
          const dist = Math.hypot(dx, dy) || 1;
          const d = r - dist;
          let ox = 0;
          let oy = 0;
          if (d >= 0 && d < band) {
            const t = 1 - d / band;
            const m = t * t * (3 - 2 * t);
            ox = (-dx / dist) * m;
            oy = (-dy / dist) * m;
          }
          const i = (y * c.width + x) * 4;
          D[i] = 128 + ox * 127;
          D[i + 1] = 128 + oy * 127;
          D[i + 2] = 128;
          D[i + 3] = 255;
        }
      g.putImageData(im, 0, 0);
      for (const e of [lg.current, lgMap.current]) {
        e.setAttribute("width", String(w));
        e.setAttribute("height", String(h));
      }
      lgMap.current.setAttribute("href", c.toDataURL());
    };
    make();
    const ro = new ResizeObserver(make);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- iPhone: drag the cover with a finger ----
  const onDown = (e: React.PointerEvent<HTMLElement>) => {
    setPressed(true);
    justDragged.current = false;
    if (document.documentElement.dataset.os !== "ios" || index < 0 || !track.current || !e.isPrimary) return;
    const r = track.current.getBoundingClientRect();
    const w = r.width / 4;
    const fx = e.clientX - r.left;
    const at = index * w;
    // Held on the cover: it keeps its grip. Held on another tab: the cover jumps under the finger once it moves.
    const grip = fx >= at && fx <= at + w ? fx - at : w / 2;
    drag.current = { id: e.pointerId, startX: e.clientX, grip, left: r.left, w, moved: false, x: at, lastX: e.clientX, lastT: e.timeStamp, v: 0, ry: 0 };
  };

  // One write per screen frame, so the cover moves smoothly however often the finger reports.
  const frame = useRef(0);
  const paint = () => {
    frame.current = 0;
    const d = drag.current;
    const el = slide.current;
    if (!d || !el) return;
    // The finger stopped but is still down: the lens eases back to straight and flat.
    if (performance.now() - d.lastT > 60) d.v *= 0.9;
    const k = Math.min(0.3, Math.abs(d.v) * 0.15); // stretches with speed, like liquid being pulled
    el.style.transform = `translate3d(${(d.x / d.w) * 100}%,0,0) scale(${1 + k},${1 - k / 2})`;
    magnify(d.x / d.w);
    // 3D: the lens leans the way it moves, faster means more (up to 20°), tipped back a little so its side shows.
    const ry = Math.max(-20, Math.min(20, d.v * -26));
    tiltTo(ry, 8);
    d.ry = ry;
    if (Math.abs(d.v) > 0.01) frame.current = requestAnimationFrame(paint);
  };
  const tiltTo = (ry: number, rx: number) => {
    const dr = drop.current;
    if (!dr) return;
    dr.style.setProperty("--ry", ry.toFixed(2));
    dr.style.setProperty("--rx", String(rx));
    dr.style.transform = ry || rx ? `perspective(340px) rotateX(${rx}deg) rotateY(${ry.toFixed(2)}deg)` : "";
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // Like a drop of water: the icon under the lens grows up to 30%, shrinking back as the lens slides on to the next tab.
  // null puts them all back to normal size.
  const magnify = (at: number | null) => {
    nav.current?.querySelectorAll<HTMLElement>("a").forEach((a, j) => {
      a.style.transform = at === null ? "" : `scale(${1 + 0.3 * Math.max(0, 1 - Math.abs(at - j))})`;
    });
  };

  const onMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.startX) < 6) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.setAttribute("data-drag", "");
      // No animation while dragging: the cover sits exactly under the finger.
      if (slide.current) slide.current.style.transition = "none";
      drop.current?.setAttribute("data-lift", "");
    }
    d.x = Math.max(-d.w * 0.12, Math.min(d.w * 3.12, e.clientX - d.left - d.grip));
    const dt = Math.max(8, e.timeStamp - d.lastT);
    d.v = d.v * 0.7 + ((e.clientX - d.lastX) / dt) * 0.3;
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    if (!frame.current) frame.current = requestAnimationFrame(paint);
    const n = Math.max(0, Math.min(3, Math.round(d.x / d.w)));
    setUnder((u) => (u === n ? u : n));
  };

  const onUp = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.moved) return; // a tap: the link opens as usual
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    justDragged.current = true;
    e.currentTarget.removeAttribute("data-drag");
    drop.current?.removeAttribute("data-lift");
    // A quick flick carries it one tab further.
    const n = e.type === "pointercancel" ? index : Math.max(0, Math.min(3, Math.round((d.x + d.v * 60) / d.w)));
    const el = slide.current;
    if (el) {
      el.style.transform = `translate3d(${(d.x / d.w) * 100}%,0,0)`;
      void el.offsetWidth; // start the snap from where the finger let go
      el.style.transition = "";
      el.style.transform = `translateX(${n * 100}%)`;
    }
    magnify(null);
    setUnder(null);
    // Let go: the lens settles flat with a small rock, like setting a glass down (and wobbles if it moved to a new tab).
    const ry = d.ry;
    tiltTo(0, 0);
    const p = "perspective(340px) ";
    const [s1, s2] = n !== index ? ["scale(1.12,.88)", "scale(.96,1.05)"] : ["scale(1,1)", "scale(1,1)"];
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      drop.current?.animate(
        [
          { transform: `${p}rotateX(8deg) rotateY(${ry}deg) scale(1,1)` },
          { transform: `${p}rotateX(-3deg) rotateY(${-ry * 0.35}deg) ${s1}`, offset: 0.35 },
          { transform: `${p}rotateX(1deg) rotateY(${ry * 0.12}deg) ${s2}`, offset: 0.7 },
          { transform: `${p}rotateX(0deg) rotateY(0deg) scale(1,1)` },
        ],
        { duration: 600, easing: "ease-out" },
      );
    if (n !== index) {
      last.current = n; // the wobble above replaces the travel stretch
      setTapped({ from: pathname, index: n });
      router.push(TABS[n].href);
    }
  };

  const shown = under ?? index;

  return (
    <div
      inert={hidden}
      aria-hidden={hidden || undefined}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 transition-[translate,opacity] duration-450 md:hidden motion-reduce:transition-none ${EASE} ${hidden ? "translate-y-[calc(100%+1rem)] opacity-0" : ""}`}
    >
      <nav
        ref={nav}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          // The click that follows a drag must not also open the tab the finger started on.
          if (justDragged.current) {
            e.preventDefault();
            e.stopPropagation();
            justDragged.current = false;
          }
        }}
        className={[
          "pointer-events-auto relative mx-3 mb-[calc(1rem+env(safe-area-inset-bottom))] grid h-18 grid-cols-4 rounded-[28px] frosted-glass tab-glass",
          "ios:mx-5 ios:mb-[calc(0.5rem+env(safe-area-inset-bottom))] ios:h-16 ios:touch-none ios:rounded-full ios:p-1",
        ].join(" ")}
      >
        {/* The track the cover moves along (the bar minus its padding on iPhone). */}
        <span ref={track} aria-hidden className="pointer-events-none absolute inset-0 ios:inset-1" />
        {/* The sliding pill: one quarter of the bar wide, moved a whole tab at a time. */}
        {index >= 0 && (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/4 ios:inset-y-1 ios:left-1 ios:w-[calc((100%-0.5rem)/4)]">
            <span
              ref={slide}
              className={`absolute inset-0 transition-transform duration-500 will-change-transform motion-reduce:transition-none ${EASE}`}
              style={{ transform: `translateX(${index * 100}%)` }}
            >
              <span
                ref={drop}
                data-press={pressed || undefined}
                className="absolute top-2.5 left-1/2 h-8 w-14 -translate-x-1/2 frosted-pill tab-drop rounded-full ios:inset-0 ios:top-0 ios:left-0 ios:h-auto ios:w-auto ios:translate-x-0"
              >
                {/* iPhone: the side of the glass, seen when the lens tilts */}
                <s />
                <s />
                <s />
                <s />
              </span>
            </span>
          </span>
        )}
        {TABS.map(({ href, label, icon: Icon }, i) => {
          const active = i === shown;
          // iPhone, signed in: the Profile tab shows the person's first letter in a circle instead of the person icon.
          const avatar = href === "/account" && initial;
          return (
            <Link
              key={href}
              href={href}
              draggable={false}
              onClick={() => setTapped({ from: pathname, index: i })}
              data-on={active || undefined}
              aria-current={i === current ? "page" : undefined}
              className={[
                "relative flex flex-col items-center justify-center gap-1 pt-0.5 text-xs transition-colors duration-300 active:scale-95 motion-reduce:transition-none",
                "ios:gap-px ios:rounded-full ios:pt-0 ios:text-[10px] ios:font-semibold",
                active ? "font-bold text-brand-700" : "font-medium text-[#5b625e]",
              ].join(" ")}
            >
              <span className="grid h-8 w-14 place-items-center ios:h-auto ios:w-auto">
                <Icon className={`h-5.5 w-5.5 transition-[stroke-width] duration-300 ${avatar ? "ios:hidden" : ""}`} strokeWidth={active ? 2.3 : 1.8} />
                {avatar && <span className="tab-avatar hidden ios:grid">{initial}</span>}
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
      {/* iPhone: the bending glass edge of the bar (map drawn by the effect above) */}
      <svg aria-hidden width="0" height="0" className="absolute">
        <filter ref={lg} id="tab-lg" x="0" y="0" width="350" height="64" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage ref={lgMap} x="0" y="0" width="350" height="64" preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="32" xChannelSelector="R" yChannelSelector="G" result="dr" />
          <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="30" xChannelSelector="R" yChannelSelector="G" result="dg" />
          <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="28" xChannelSelector="R" yChannelSelector="G" result="db" />
          <feColorMatrix in="db" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
          <feBlend in="r" in2="g" mode="screen" result="rg" />
          <feBlend in="rg" in2="b" mode="screen" />
        </filter>
      </svg>
    </div>
  );
}
