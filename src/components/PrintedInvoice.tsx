"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { JetBrains_Mono } from "next/font/google";
import { Gift, X } from "lucide-react";

const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "600", "700"], preload: false });

export interface InvoiceLine {
  label: string;
  sub?: string;
  amount: string;
}

interface Props {
  code: string;
  restaurant: string;
  /** "Sat 26 Dec · 8:00 PM · 2 guests" */
  when: string;
  /** "Saturday": for "See you on Saturday". */
  day: string;
  guest: string;
  place: string;
  invoiceNo: string;
  issued: string;
  lines: InvoiceLine[];
  totalLabel: string;
  total: string;
  totalNote: string;
  pill: string;
  /** "card": a scratch card to scratch now (passed as `scratch`); "waiting": it unlocks once the fee is paid. */
  reward: "card" | "waiting" | null;
  scratch?: React.ReactNode;
  qrSvg: string;
  /** The guest gave an email, so the PDF invoice went there too. */
  emailed: boolean;
}

type Stage = "print" | "tear" | "torn" | "closing" | "closed";

/**
 * Straight after booking: the screen turns dark green, a slot opens and the invoice prints out of it bottom first, in
 * small steps like a till printer, while the button fills up. Tearing it off (drag the paper, or tap) brings up the
 * scratch card. Done (or ✕) shows the normal booking page underneath.
 */
export function PrintedInvoice(p: Props) {
  const [stage, setStage] = useState<Stage>("print");
  const [progress, setProgress] = useState(0);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const paper = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const sound = (dur: number, freq: number, q: number, vol: number) => {
    try {
      const a = (audio.current ??= new AudioContext());
      if (a.state !== "running") return;
      const src = a.createBufferSource();
      const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
      src.buffer = buf;
      const f = a.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = freq;
      f.Q.value = q;
      const g = a.createGain();
      g.gain.value = vol;
      src.connect(f).connect(g).connect(a.destination);
      src.start();
    } catch {
      // No sound: fine.
    }
  };

  // Fit a long invoice between the slot and the button on short screens.
  useLayoutEffect(() => {
    const fit = () => {
      if (!paper.current || !feed.current) return;
      const room = feed.current.clientHeight - 16;
      const h = paper.current.offsetHeight;
      const scale = Math.min(1, room / h);
      setFit({ scale, height: h * scale });
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);

  const stageRef = useRef<Stage>(stage);
  const closeTimer = useRef<number | null>(null);
  stageRef.current = stage;

  // Animations turned off on this device: skip straight to the booking page.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setStage("closed");
  }, []);

  // Close timers and audio context on unmount.
  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) clearTimeout(closeTimer.current);
      audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);

  // Keep the page behind still while the invoice is up.
  useEffect(() => {
    if (stage === "closed") return;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, [stage]);

  // Print: the paper feeds down in 16 steps (a pause every 4), bottom first, and the button fills with it.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let off = false;
    const timers: number[] = [];
    try {
      // The tap on "Book" a moment ago lets this page make sound; resume() is refused otherwise, which is fine.
      audio.current ??= new AudioContext();
      audio.current.resume().catch(() => {});
    } catch {}
    let t = 1000;
    for (let i = 1; i <= 16; i++) {
      timers.push(
        window.setTimeout(() => {
          if (off || stageRef.current !== "print") return;
          setProgress(i / 16);
          sound(0.05, 2600, 2, 0.18);
        }, t),
      );
      t += i % 4 === 0 ? 260 : 150;
    }
    timers.push(window.setTimeout(() => !off && stageRef.current === "print" && setStage("tear"), t + 450));
    return () => {
      off = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tear = (dir: number) => {
    if (stage !== "tear") return;
    try {
      audio.current?.resume();
    } catch {}
    sound(0.35, 1800, 0.7, 0.8);
    window.setTimeout(() => sound(0.18, 900, 0.8, 0.5), 90);
    navigator.vibrate?.(12);
    setStage("torn");
    if (paper.current) {
      paper.current.style.transition = "";
      paper.current.style.translate = "";
      paper.current.style.rotate = `${dir > 0 ? 2 : -2}deg`;
    }
  };

  const close = () => {
    if (stage === "closing" || stage === "closed") return;
    setStage("closing");
    closeTimer.current = window.setTimeout(() => {
      setStage("closed");
      // Drop ?new=1, so a refresh shows the booking without printing it again (and picks up a scratched card).
      const q = new URLSearchParams(params.toString());
      q.delete("new");
      router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
    }, 420);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // Drag the paper sideways (or down) to tear it.
  const drag = useRef<{ x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (stage !== "tear") return;
    drag.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (paper.current) paper.current.style.transition = "none";
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current || !paper.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = Math.max(0, e.clientY - drag.current.y);
    paper.current.style.translate = `${dx * 0.35}px ${dy * 0.25}px`;
    paper.current.style.rotate = `${dx * 0.03}deg`;
    if (Math.abs(dx) > 70 || dy > 80) {
      drag.current = null;
      tear(dx || 1);
    }
  };
  const onUp = () => {
    if (!drag.current || !paper.current) return;
    drag.current = null;
    paper.current.style.transition = "";
    paper.current.style.translate = "";
    paper.current.style.rotate = "";
  };

  if (stage === "closed") return null;

  const printing = stage === "print";
  const feedY = `${-101 + 101 * progress}%`;
  const torn = stage === "torn" || stage === "closing";

  return (
    <div className={`pi ${stage === "closing" ? "pi-out" : ""}`} role="dialog" aria-modal="true" aria-label="Your invoice">
      <button type="button" onClick={close} aria-label="Close" className="pi-x">
        <X className="h-5 w-5" />
      </button>
      <p className="pi-title" aria-live="polite">
        {torn ? `See you on ${p.day}` : "Table booked"}
      </p>
      <div className="pi-slot" />
      <div ref={feed} className={`pi-feed ${torn ? "pi-free" : ""}`}>
        <div className="pi-fit" style={{ transform: `translateY(${feedY})`, height: fit.height || undefined }}>
          <div style={{ scale: String(fit.scale), transformOrigin: "top center" }}>
            <div
              ref={paper}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              className={`pi-paper ${mono.className} ${torn ? "pi-torn" : ""} ${stage === "tear" ? "cursor-grab" : ""}`}
            >
              <div className="pi-head">
                <span className="pi-logo">
                  Check<i>Inn</i>
                </span>
                <span>INVOICE · {p.issued}</span>
              </div>
              <p className="pi-name">{p.restaurant}</p>
              <p className="pi-when">{p.when}</p>
              <hr className="pi-rule pi-solid" />
              <div className="pi-ln">
                <span>Billed to</span>
                <span>{p.guest}</span>
              </div>
              <div className="pi-ln pi-dim">
                <span>{p.place}</span>
                <span>{p.invoiceNo}</span>
              </div>
              {p.lines.length > 0 && (
                <>
                  <hr className="pi-rule" />
                  {p.lines.map((l) => (
                    <div key={l.label}>
                      <div className="pi-ln">
                        <span>{l.label}</span>
                        <span>{l.amount}</span>
                      </div>
                      {l.sub && <div className="pi-ln pi-dim">{l.sub}</div>}
                    </div>
                  ))}
                </>
              )}
              <hr className="pi-rule" />
              <div className="pi-big">
                <span>{p.totalLabel}</span>
                <b>{p.total}</b>
              </div>
              <div className="pi-ln pi-dim">
                <span>{p.totalNote}</span>
                <span className="pi-pill">{p.pill}</span>
              </div>
              {p.reward && (
                <>
                  <hr className="pi-rule" />
                  <div className="pi-card">
                    <div>
                      <strong>1 scratch card</strong>
                      <span className="pi-dim">{p.reward === "card" ? "Tear to collect" : "Unlocks when you pay at the restaurant"}</span>
                    </div>
                    <span className="pi-coin">₹</span>
                  </div>
                </>
              )}
              <hr className="pi-rule" />
              <div className="pi-qr">
                <span dangerouslySetInnerHTML={{ __html: p.qrSvg }} />
                <div>
                  <span className="pi-dim">Show at the door</span>
                  <b>{p.code}</b>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {torn && (
        <div className="pi-sheet">
          {p.reward === "card" && p.scratch ? (
            <>
              <p className="pi-k">
                Scratch card <b>+1</b>
              </p>
              <h2 className="pi-h">Scratch to see what you won</h2>
              {p.scratch}
            </>
          ) : p.reward === "waiting" ? (
            <div className="flex items-center gap-4">
              <Gift className="h-10 w-10 shrink-0 text-gold-500" />
              <div>
                <h2 className="pi-h !m-0">A scratch card is waiting</h2>
                <p className="text-sm text-muted">Pay the booking fee at the restaurant and it unlocks. Win up to a free table booking.</p>
              </div>
            </div>
          ) : (
            <>
              <h2 className="pi-h !m-0">Your table is booked</h2>
              <p className="text-sm text-muted">{p.emailed ? "The invoice is in your email too. " : ""}Show the code at the door.</p>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        disabled={printing}
        onClick={() => (stage === "tear" ? tear(1) : close())}
        className={`pi-bar ${printing ? "" : stage === "tear" ? "pi-bar-tear" : "pi-bar-done"}`}
      >
        {printing && <span className="pi-fill" style={{ width: `${progress * 100}%` }} />}
        <span className="relative">{printing ? "Printing your invoice" : stage === "tear" ? "Tear off" : "Done"}</span>
      </button>
    </div>
  );
}
