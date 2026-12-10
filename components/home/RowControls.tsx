"use client";

// Phones and tablets (below 1024px): the controls under the home page's collections row. One dot
// per card, a "2 / 6" count and Previous / Next buttons, so it is plain that more collections
// follow the one in view. The row itself stays a native swipe row with scroll snap (it works
// without JavaScript); these buttons only start scrolls. Pattern from Chrome's carousel guide
// (https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/carousel): the
// active dot follows the row while it moves (one update per frame, and only when it changes),
// a pressed dot or button takes effect at once, and the new position is announced after the
// scroll settles. Every tap target is at least 44 px, and on phones the controls keep clear of
// the floating contact button at the bottom right. Desktop never shows them (lg:hidden).
import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon } from "../icons";

type State = { active: number; scrolls: boolean };

export function RowControls({ targetId, label, names }: { targetId: string; label: string; names: string[] }) {
  const count = names.length;
  const [state, setState] = useState<State>({ active: 0, scrolls: true });
  const [status, setStatus] = useState("");
  const api = useRef<{ go: (index: number) => void } | null>(null);
  const pressed = useRef<"prev" | "next" | null>(null);
  const prevButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = document.getElementById(targetId);
    if (!row) return;
    // Where each card sits when it is snapped to the row's start, measured once and again on
    // resize, so a scroll only reads scrollLeft (no layout read per frame).
    let stops: number[] = [];
    let max = 0;
    // A card picked with a dot or a button: shown as active from the press until the scroll
    // settles, then kept while the row rests where that card took it. (Near the end several
    // cards share the last position, so the nearest card alone can't tell which one was meant.)
    let pending: number | null = null;
    let chosen: { index: number; x: number } | null = null;
    let settled = -1;
    let frame = 0;
    let debounce = 0;

    const nearest = (x: number) => {
      if (x >= max - 2) return stops.length - 1;
      let best = 0;
      for (let i = 1; i < stops.length; i++) if (Math.abs(stops[i] - x) < Math.abs(stops[best] - x)) best = i;
      return best;
    };
    const current = () => {
      const x = row.scrollLeft;
      if (pending !== null) return pending;
      if (chosen && Math.abs(chosen.x - x) < 2) return chosen.index;
      chosen = null;
      return nearest(x);
    };
    const update = () => {
      frame = 0;
      const next = { active: current(), scrolls: max > 4 };
      setState((s) => (s.active === next.active && s.scrolls === next.scrolls ? s : next));
    };
    const measure = () => {
      const pad = parseFloat(getComputedStyle(row).scrollPaddingLeft) || 0;
      const left = row.getBoundingClientRect().left - row.scrollLeft + pad;
      max = row.scrollWidth - row.clientWidth;
      stops = [...row.children].map((card) => Math.min(Math.max(card.getBoundingClientRect().left - left, 0), max));
      update();
    };
    const settle = () => {
      if (pending !== null) chosen = { index: pending, x: row.scrollLeft };
      pending = null;
      update();
      const index = current();
      // Announced only when the settled card changes, and not on page load.
      if (settled !== -1 && index !== settled) setStatus(`${index + 1} of ${count}: ${names[index] ?? ""}`);
      settled = index;
    };
    // Browsers without the scrollend event (older Safari): settle 150 ms after the last scroll.
    const hasScrollEnd = "onscrollend" in window;
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
      if (!hasScrollEnd) {
        clearTimeout(debounce);
        debounce = window.setTimeout(settle, 150);
      }
    };

    api.current = {
      go(index) {
        const target = Math.max(0, Math.min(index, stops.length - 1));
        const x = stops[target] ?? 0;
        if (Math.abs(x - row.scrollLeft) < 2) {
          // That card is already in view (the last ones near the end): no scroll, just mark it.
          pending = target;
          settle();
          return;
        }
        pending = target;
        update();
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        row.scrollTo({ left: x, behavior: calm ? "instant" : "smooth" });
      },
    };

    // A sideways swipe on the controls under the row moves the row with the finger, then snaps
    // to the next or previous card (or back, for a short swipe). Up/down swipes still scroll the
    // page (touch-action: pan-y on the controls). A tap after a swipe is not taken as a press.
    const area = box.current;
    let drag: { x: number; y: number; left: number; from: number; moving: boolean; id: number } | null = null;
    let swallowClick = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || !e.isPrimary) return;
      drag = { x: e.clientX, y: e.clientY, left: row.scrollLeft, from: current(), moving: false, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moving) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          drag = null; // a page scroll
          return;
        }
        if (Math.abs(dx) < 8) return;
        drag.moving = true;
        area?.setPointerCapture(e.pointerId);
        row.style.scrollSnapType = "none";
        row.style.scrollBehavior = "auto";
      }
      row.scrollLeft = drag.left - dx;
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { moving, x, from } = drag;
      drag = null;
      if (!moving) return;
      swallowClick = true;
      window.setTimeout(() => (swallowClick = false), 350);
      const dx = e.clientX - x;
      const target = Math.abs(dx) > 40 ? from + (dx < 0 ? 1 : -1) : nearest(row.scrollLeft);
      row.style.scrollBehavior = "";
      api.current?.go(target);
      // Snap back on once the scroll to the card has started, so it doesn't jump.
      window.setTimeout(() => (row.style.scrollSnapType = ""), 450);
    };
    const onCancel = () => {
      if (drag?.moving) {
        row.style.scrollBehavior = "";
        api.current?.go(nearest(row.scrollLeft));
        window.setTimeout(() => (row.style.scrollSnapType = ""), 450);
      }
      drag = null;
    };
    const onClickCapture = (e: MouseEvent) => {
      if (swallowClick) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    area?.addEventListener("pointerdown", onDown);
    area?.addEventListener("pointermove", onMove);
    area?.addEventListener("pointerup", onUp);
    area?.addEventListener("pointercancel", onCancel);
    area?.addEventListener("click", onClickCapture, true);

    measure();
    settled = current();
    row.addEventListener("scroll", onScroll, { passive: true });
    row.addEventListener("scrollend", settle);
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => {
      row.removeEventListener("scroll", onScroll);
      row.removeEventListener("scrollend", settle);
      observer.disconnect();
      area?.removeEventListener("pointerdown", onDown);
      area?.removeEventListener("pointermove", onMove);
      area?.removeEventListener("pointerup", onUp);
      area?.removeEventListener("pointercancel", onCancel);
      area?.removeEventListener("click", onClickCapture, true);
      row.style.scrollSnapType = "";
      row.style.scrollBehavior = "";
      cancelAnimationFrame(frame);
      window.clearTimeout(debounce);
      api.current = null;
    };
  }, [targetId, count, names]);

  const { active } = state;
  const atStart = active <= 0;
  const atEnd = active >= count - 1;

  // A button that turns off while it has focus hands focus to the other one, so the keyboard
  // never drops back to the top of the page.
  useEffect(() => {
    const lost = (button: HTMLButtonElement | null) => document.activeElement === button || document.activeElement === document.body;
    if (atStart && pressed.current === "prev" && lost(prevButton.current)) nextButton.current?.focus();
    if (atEnd && pressed.current === "next" && lost(nextButton.current)) prevButton.current?.focus();
    pressed.current = null;
  }, [active, atStart, atEnd]);

  if (!state.scrolls || count < 2) return null;

  const arrow =
    "row-arrow inline-flex h-12 w-12 touch-manipulation items-center justify-center rounded-full border border-ink/15 bg-white text-ink transition-[opacity,background-color,color,border-color] duration-300 hover:border-ink hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-30";
  return (
    // Phones: the dots on one line (each dot's tap area narrows on small screens so six fit),
    // then Previous, the count and Next, kept left of the floating contact button. Tablets: one
    // centred line. The whole area also takes sideways swipes (see above).
    <div ref={box} className="mt-1 flex touch-pan-y flex-wrap items-center select-none sm:mt-2 sm:justify-center sm:gap-3 lg:hidden" role="group" aria-label={label}>
      <div className="-ml-3 flex basis-full flex-nowrap sm:ml-0 sm:basis-auto">
        {names.map((name, i) => (
          <button
            key={i}
            type="button"
            className="group inline-flex h-11 w-11 min-w-0 shrink items-center justify-center"
            aria-label={`Show ${name}`}
            aria-current={i === active ? "true" : undefined}
            onClick={() => api.current?.go(i)}
          >
            {/* The active dot is red and wider, so it doesn't rely on colour alone. */}
            <span
              aria-hidden="true"
              className={`block h-2.5 rounded-full transition-colors duration-300 ${i === active ? "w-6 bg-terracotta" : "w-2.5 bg-ink/50 group-hover:bg-ink"}`}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex items-center gap-3 pr-[3.75rem] sm:mt-0 sm:pr-0">
        <button
          ref={prevButton}
          type="button"
          className={arrow}
          onClick={() => {
            pressed.current = "prev";
            api.current?.go(active - 1);
          }}
          disabled={atStart}
          aria-label="Previous"
        >
          <ArrowRightIcon className="h-4 w-4 rotate-180" />
        </button>
        <span aria-hidden="true" className="min-w-[3.25rem] text-center text-[0.9rem] font-medium text-ink-soft tabular-nums">
          {active + 1} / {count}
        </span>
        <button
          ref={nextButton}
          type="button"
          className={arrow}
          onClick={() => {
            pressed.current = "next";
            api.current?.go(active + 1);
          }}
          disabled={atEnd}
          aria-label="Next"
        >
          <ArrowRightIcon className="h-4 w-4" />
        </button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
