/**
 * One heartbeat for everything that moves.
 *
 * The page used to run three animation loops side by side — the portrait, the
 * petals and the butterflies — each asking for its own frame and none of them
 * knowing about the others. Under load that is the worst arrangement there
 * is: the scenery competes with the picture on equal terms. Here they share
 * one frame, in order, the picture first; and when the picture is struggling
 * the scenery is what gives way.
 */

type Beat = (now: number, dt: number) => void;

interface Listener {
  beat: Beat;
  /** Lower runs first. The portrait is 0. */
  order: number;
  /** Least time between beats, in milliseconds. */
  gap: () => number;
  last: number;
}

const listeners: Listener[] = [];
let raf = 0;

/** How hard the picture is having to work. Written by the portrait alone. */
export type Strain = "easy" | "strained" | "overloaded";
let strain: Strain = "easy";
export const setStrain = (s: Strain) => {
  strain = s;
};

/** Raised while something else needs the whole machine, such as filming. */
let quiet = 0;
export function hushScenery(): () => void {
  quiet++;
  let released = false;
  return () => {
    if (!released) quiet--;
    released = true;
  };
}

let scrolledAt = -Infinity;
let watching = false;
const onScroll = () => {
  scrolledAt = performance.now();
};
/** True while the page is moving, and for a breath afterwards. */
export const isScrolling = (now = performance.now()) => now - scrolledAt < 160;

/** Milliseconds the scenery should leave between frames just now. */
export function sceneryGap(phone: boolean): number {
  if (quiet > 0 || strain === "overloaded") return Infinity;
  if (strain === "strained") return isScrolling() ? Infinity : 48;
  if (isScrolling()) return phone ? 48 : 31;
  return phone ? 31 : 15;
}

function frame(now: number) {
  raf = listeners.length ? requestAnimationFrame(frame) : 0;
  // Copied, because a beat is allowed to unsubscribe itself.
  for (const l of listeners.slice()) {
    const since = now - l.last;
    // A millisecond and a half of slack, so a display that is a hair early
    // does not cost a whole frame.
    if (since < l.gap() - 1.5) continue;
    l.last = now;
    l.beat(now, since);
  }
}

export function onPulse(beat: Beat, order: number, gap: () => number): () => void {
  const entry: Listener = { beat, order, gap, last: performance.now() };
  listeners.push(entry);
  listeners.sort((a, b) => a.order - b.order);
  if (!watching) {
    watching = true;
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
  }
  if (!raf) raf = requestAnimationFrame(frame);
  return () => {
    const i = listeners.indexOf(entry);
    if (i >= 0) listeners.splice(i, 1);
    if (!listeners.length) {
      cancelAnimationFrame(raf);
      raf = 0;
      watching = false;
      window.removeEventListener("scroll", onScroll, { capture: true });
    }
  };
}
