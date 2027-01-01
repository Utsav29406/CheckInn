"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";

/**
 * Phones: drag the circle to the end to book (or tap it). It submits the form it's in, after the browser's own check
 * that the details are filled in; if that fails, or the booking comes back with an error, the circle slides back.
 */
export function SlideToBook({ label, disabled, busy }: { label: string; disabled: boolean; busy: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLButtonElement>(null);
  const [x, setX] = useState(0);
  const [snap, setSnap] = useState(true);
  const [done, setDone] = useState(false);
  const drag = useRef<{ start: number; max: number } | null>(null);
  const wasBusy = useRef(false);
  const submitTimer = useRef<number | null>(null);
  const resetTimer = useRef<number | null>(null);
  // Set by a real drag, so the click that follows it doesn't also count as a tap.
  const dragged = useRef(false);

  const max = () => (track.current && knob.current ? track.current.clientWidth - knob.current.offsetWidth - 10 : 0);
  const back = () => {
    setSnap(true);
    setX(0);
    setDone(false);
  };

  useEffect(() => {
    return () => {
      if (submitTimer.current !== null) clearTimeout(submitTimer.current);
      if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    };
  }, []);

  // The booking came back (an error, a full slot, or a payment window that was closed): slide back.
  useEffect(() => {
    if (busy && resetTimer.current !== null) {
      clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
    if (wasBusy.current && !busy) back();
    wasBusy.current = busy;
  }, [busy]);

  const submit = () => {
    const form = track.current?.closest("form");
    if (!form) return back();
    if (!form.checkValidity()) {
      form.reportValidity();
      return back();
    }
    setSnap(true);
    setX(max());
    setDone(true);
    navigator.vibrate?.(10);
    // Let the tick show for a moment before the page moves on.
    if (submitTimer.current !== null) clearTimeout(submitTimer.current);
    submitTimer.current = window.setTimeout(() => {
      submitTimer.current = null;
      if (!form.checkValidity()) {
        form.reportValidity();
        return back();
      }
      form.requestSubmit();
      // Safety net: if submission was blocked before flipping busy, unlock the slider.
      if (resetTimer.current !== null) clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => {
        resetTimer.current = null;
        if (!wasBusy.current) back();
      }, 1500);
    }, 180);
  };

  const locked = disabled || busy || done;

  return (
    <div
      ref={track}
      className="stb"
      aria-disabled={disabled}
      onClick={(e) => {
        if (e.target === track.current && !locked) submit();
      }}
    >
      <span className="pointer-events-none relative z-[1] transition-opacity" style={{ opacity: busy || done ? 1 : Math.max(0, 1 - (x / (max() || 1)) * 1.4) }}>
        {busy ? (
          <span className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Booking…
          </span>
        ) : (
          label
        )}
      </span>
      {!busy && (
        <button
          ref={knob}
          type="button"
          aria-label={label}
          disabled={locked}
          className={`stb-knob ${snap ? "stb-snap" : ""}`}
          style={{ transform: `translateX(${x}px)` }}
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            submit();
          }}
          onPointerDown={(e) => {
            if (locked) return;
            dragged.current = false;
            drag.current = { start: e.clientX, max: max() };
            e.currentTarget.setPointerCapture(e.pointerId);
            setSnap(false);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            setX(Math.max(0, Math.min(drag.current.max, e.clientX - drag.current.start)));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d) return;
            const moved = e.clientX - d.start;
            drag.current = null;
            // A plain tap is handled by onClick.
            if (Math.abs(moved) < 6) return;
            dragged.current = true;
            if (moved > d.max * 0.75) submit();
            else back();
          }}
          onPointerCancel={() => {
            drag.current = null;
            back();
          }}
        >
          {done ? <Check className="h-5 w-5" strokeWidth={2.6} /> : <ArrowRight className="h-5 w-5" strokeWidth={2.4} />}
        </button>
      )}
    </div>
  );
}
