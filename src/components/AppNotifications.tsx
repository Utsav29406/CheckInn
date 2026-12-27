"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarCheck } from "lucide-react";
import type { Note } from "@/app/api/notifications/route";

const SEEN = "checkinn_notes_seen"; // keys of everything this phone has already been told about
const SCOPES = "checkinn_notes_scopes"; // cities and accounts this phone has taken in
const CITY = "checkinn_city"; // the city last picked on Home
const KEEP = 400;
const HIDE_MS = 5000;
const PEEK = [0, 10, 19]; // how far the cards behind the newest one peek out underneath
const SHRINK = [1, 0.94, 0.88];
const ROW = 80; // card height plus the gap, when the stack is fanned out

type Item = Note & { at: number };
type Glass = { rings: HTMLElement[] };

const read = (k: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const write = (k: string, v: string[]) => {
  try {
    localStorage.setItem(k, JSON.stringify(v.slice(-KEEP)));
  } catch {}
};
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The liquid glass recipe that works on iPhone too: the card holds a few thin rings, each with a copy of what is under
 * it (the top bar on the page's background), zoomed a little more towards the rim, so at the edge the top bar looks
 * bent like through thick glass. (iPhone Safari can't bend what's behind an element any other way.)
 */
function buildGlass(host: HTMLElement): Glass {
  host.replaceChildren();
  const header = document.querySelector("body header");
  const under = document.createElement("div");
  under.className = "an-under";
  under.style.width = `${innerWidth}px`;
  under.style.height = `${innerHeight}px`;
  under.style.background = getComputedStyle(document.body).backgroundColor;
  if (header) {
    const r = header.getBoundingClientRect();
    const c = header.cloneNode(true) as HTMLElement;
    c.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
    Object.assign(c.style, { position: "absolute", top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, margin: "0", backdropFilter: "none", webkitBackdropFilter: "none" });
    under.append(c);
  }
  const n = 7, step = 2.2, rad = 26, zIn = 1.02, zOut = 1.17;
  const rings: HTMLElement[] = [];
  for (let k = 0; k < n; k++) {
    const g = document.createElement("span");
    g.className = "an-ring";
    g.style.clipPath = `inset(${k * step}px round ${Math.max(0, rad - k * step)}px)`;
    const t = (n - 1 - k) / (n - 1);
    g.dataset.z = (zIn + (zOut - zIn) * t * t).toFixed(4);
    g.append(k ? under.cloneNode(true) : under);
    host.append(g);
    rings.push(g);
  }
  return { rings };
}
/** Lines each copy up with the spot the card sits on (left, top: the card's place on screen). */
function placeGlass(g: Glass, left: number, top: number, w: number, h: number) {
  for (const ring of g.rings) {
    const c = ring.firstElementChild as HTMLElement | null;
    if (!c) continue;
    // The first time it jumps into place; after that it glides along with its card.
    c.style.transition = c.dataset.placed ? "transform .45s cubic-bezier(.3,1.25,.5,1)" : "none";
    c.dataset.placed = "1";
    c.style.transformOrigin = `${left + w / 2}px ${top + h / 2}px`;
    c.style.transform = `translate(${-left}px,${-top}px) scale(${ring.dataset.z})`;
  }
}

/**
 * In-app notifications on phones (iPhone and Android; computers don't get them): when a restaurant in your city puts
 * up a discount, when a new offer goes live, and when your booking is confirmed. Each drops out of the top of the screen
 * as a liquid glass card. They stack like iPhone's own: the newest on top, older ones tucked in behind and peeking out
 * underneath. Tap the stack to fan it out into a list, tap one to open it, or swipe it up. Left alone for 5 seconds the
 * stack slips back up.
 * The phone keeps the keys of what it has already shown (localStorage), so each thing is announced once; the first time
 * it sees a city or an account it takes in what is already there quietly.
 */
export function AppNotifications() {
  const pathname = usePathname();
  const router = useRouter();
  const [list, setList] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const stack = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const glass = useRef(new Map<string, Glass>());
  const fresh = useRef(new Set<string>());
  const lastCheck = useRef(0);
  const busy = useRef(false);
  const hideT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaving = useRef(false);

  const check = useCallback(async () => {
    if (busy.current || !matchMedia("(max-width: 767px)").matches) return;
    // Don't talk over the welcome card shown after signing in.
    if (document.querySelector(".welcome-toast-wrap")) {
      setTimeout(check, 5000);
      return;
    }
    busy.current = true;
    lastCheck.current = Date.now();
    try {
      const city = localStorage.getItem(CITY) ?? "";
      const res = await fetch(`/api/notifications?city=${encodeURIComponent(city)}`, { cache: "no-store" });
      if (!res.ok) return;
      const { scope, notes } = (await res.json()) as { scope: { city: string; user: string | null }; notes: Note[] };
      const seen = new Set(read(SEEN));
      const scopes = new Set(read(SCOPES));
      // A city or account seen for the first time: take in what's there without announcing it.
      const quiet = (kind: Note["kind"], s: string) => {
        if (scopes.has(s)) return;
        scopes.add(s);
        notes.filter((n) => n.kind === kind).forEach((n) => seen.add(n.key));
      };
      quiet("offer", `city:${scope.city}`);
      if (scope.user) quiet("booked", `user:${scope.user}`);
      const news = notes.filter((n) => !seen.has(n.key));
      news.forEach((n) => seen.add(n.key));
      write(SEEN, [...seen]);
      write(SCOPES, [...scopes]);
      if (!news.length) return;
      // Bookings first, then offers; a few at most, arriving one after another so they stack.
      const show = news.slice(0, 4).reverse();
      show.forEach((n, i) =>
        setTimeout(() => {
          fresh.current.add(n.key);
          leaving.current = false;
          setList((l) => [{ ...n, at: Date.now() }, ...l.filter((x) => x.key !== n.key)].slice(0, 6));
        }, i * 650),
      );
    } catch {
      // Offline or the server is busy: try again next time.
    } finally {
      busy.current = false;
    }
  }, []);

  // When to look: shortly after the app opens, after moving to another page (not more than every 15 s; a little later
  // on a just-booked confirmation page so the invoice prints first), on coming back to the app, and every 5 minutes.
  useEffect(() => {
    if (pathname === "/") {
      const c = new URLSearchParams(location.search).get("city");
      if (c) localStorage.setItem(CITY, c);
    }
    const justBooked = location.search.includes("new=1");
    const wait = lastCheck.current === 0 ? 2500 : justBooked ? 4500 : Math.max(1500, 15000 - (Date.now() - lastCheck.current));
    const t = setTimeout(check, wait);
    return () => clearTimeout(t);
  }, [pathname, check]);
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && Date.now() - lastCheck.current > 60000 && check();
    document.addEventListener("visibilitychange", back);
    const every = setInterval(() => document.visibilityState === "visible" && check(), 5 * 60000);
    return () => {
      document.removeEventListener("visibilitychange", back);
      clearInterval(every);
    };
  }, [check]);

  // The whole stack slips back up.
  const retract = useCallback(() => {
    clearTimeout(hideT.current);
    if (leaving.current) return;
    leaving.current = true;
    const els = [...cards.current.values()];
    if (calm() || !els.length) {
      setList([]);
      setOpen(false);
      return;
    }
    let left = els.length;
    els.forEach((el, i) => {
      const a = el.animate(
        [{ opacity: 1, transform: getComputedStyle(el).transform }, { opacity: 0, transform: "translateY(-46px) scale(.36,.5)" }],
        { duration: 420, delay: i * 30, easing: "cubic-bezier(.5,0,.7,.4)", fill: "forwards" },
      );
      a.onfinish = () => {
        if (--left === 0) {
          setList([]);
          setOpen(false);
        }
      };
    });
  }, []);

  // Left alone for 5 seconds (and not fanned out), the stack goes.
  useEffect(() => {
    clearTimeout(hideT.current);
    if (list.length && !open) hideT.current = setTimeout(retract, HIDE_MS);
    return () => clearTimeout(hideT.current);
  }, [list, open, retract]);

  // After each change: new cards drop out of the top with a shine, and every card's glass copy is lined up again.
  useLayoutEffect(() => {
    const top = stack.current?.getBoundingClientRect().top ?? 0;
    list.forEach((n, i) => {
      const el = cards.current.get(n.key);
      if (!el) return;
      let g = glass.current.get(n.key);
      if (!g) {
        g = buildGlass(el.querySelector<HTMLElement>(".an-refr")!);
        glass.current.set(n.key, g);
      }
      const ty = open ? i * ROW : PEEK[Math.min(i, 2)];
      placeGlass(g, el.offsetLeft + (stack.current?.getBoundingClientRect().left ?? 0), top + ty, el.offsetWidth, el.offsetHeight);
      if (fresh.current.delete(n.key) && !calm()) {
        el.animate(
          [
            { opacity: 0, transform: "translateY(-44px) scale(.34,.5)", borderRadius: "40px" },
            { opacity: 1, transform: "translateY(4px) scale(1.02,1.04)", offset: 0.55 },
            { opacity: 1, transform: "translateY(-1px) scale(.995)", offset: 0.8 },
            { opacity: 1, transform: "none", borderRadius: "26px" },
          ],
          { duration: 650, easing: "cubic-bezier(.2,.9,.3,1)" },
        );
        el.querySelector(".an-shine i")?.animate(
          [{ transform: "translateX(-120%) skewX(-20deg)" }, { transform: "translateX(320%) skewX(-20deg)" }],
          { duration: 900, delay: 380, easing: "ease-in-out" },
        );
      }
    });
    for (const k of [...glass.current.keys()]) if (!list.some((n) => n.key === k)) glass.current.delete(k);
  }, [list, open]);

  // Opening one: go to the offer or the booking, and that card goes.
  const openNote = (n: Item) => {
    const el = cards.current.get(n.key);
    const rest = list.filter((x) => x.key !== n.key);
    router.push(n.href);
    if (!rest.length || !open) return retract();
    if (rest.length < 2) setOpen(false);
    if (el && !calm()) {
      el.style.pointerEvents = "none";
      el.animate([{ opacity: 1 }, { opacity: 0, transform: `${getComputedStyle(el).transform} translateX(-40px)` }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = () =>
        setList((l) => l.filter((x) => x.key !== n.key));
    } else setList(rest);
  };
  const tap = (n: Item, i: number) => {
    if (!open && list.length > 1 && i === 0) return setOpen(true);
    openNote(n);
  };

  // Swipe the stack up to put it away.
  const swipe = useRef<{ y: number; id: number } | null>(null);
  const moved = useRef(false);

  if (!list.length) return <div ref={stack} className="an-stack" aria-live="polite" />;

  return (
    <div
      ref={stack}
      className="an-stack"
      data-open={open || undefined}
      aria-live="polite"
      style={{ height: open ? list.length * ROW + 44 : 72 }}
      onPointerDown={(e) => {
        swipe.current = { y: e.clientY, id: e.pointerId };
        moved.current = false;
      }}
      onPointerMove={(e) => {
        const s = swipe.current;
        if (!s || s.id !== e.pointerId || open) return;
        if (e.clientY - s.y < -24) {
          swipe.current = null;
          moved.current = true;
          retract();
        }
      }}
      onPointerUp={() => (swipe.current = null)}
      onPointerCancel={() => (swipe.current = null)}
    >
      {list.map((n, i) => {
        const ty = open ? i * ROW : PEEK[Math.min(i, 2)];
        const sc = open ? 1 : SHRINK[Math.min(i, 2)];
        const mins = Math.floor((Date.now() - n.at) / 60000);
        return (
          <button
            key={n.key}
            type="button"
            ref={(el) => {
              if (el) cards.current.set(n.key, el);
              else cards.current.delete(n.key);
            }}
            onClick={() => !moved.current && tap(n, i)}
            className="an-card"
            data-peek={(!open && i > 0) || undefined}
            tabIndex={open || i === 0 ? 0 : -1}
            aria-hidden={!open && i > 0 ? true : undefined}
            style={{
              zIndex: 100 - i,
              transform: ty || sc !== 1 ? `translateY(${ty}px) scale(${sc})` : undefined,
              opacity: open || i < 3 ? 1 : 0,
              pointerEvents: open || i === 0 ? "auto" : "none",
            }}
          >
            <span className="an-refr" aria-hidden inert />
            <span className="an-tint" />
            <span className="an-shine">
              <i />
            </span>
            <span className={`an-ic an-ic-${n.kind}`} aria-hidden>
              {n.kind === "booked" ? <CalendarCheck className="h-6 w-6" strokeWidth={2} /> : <b>%</b>}
            </span>
            <span className="an-tt">
              <b>
                <span>{n.title}</span>
                <small>{mins < 1 ? "now" : `${mins}m ago`}</small>
              </b>
              <span>{n.line}</span>
              {!open && i === 0 && list.length > 1 && <span className="sr-only">{`, and ${list.length - 1} more. Tap to see all.`}</span>}
            </span>
            <span className="an-rim" />
          </button>
        );
      })}
      <div className="an-ctl" style={{ top: list.length * ROW + 4 }}>
        <button type="button" onClick={() => setOpen(false)}>
          Show less
        </button>
        <button type="button" onClick={retract}>
          Clear
        </button>
      </div>
    </div>
  );
}
