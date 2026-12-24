/**
 * The film's storyboard.
 *
 * Pure functions of time and nothing else: no canvas, no clock, no page. Ask
 * for a moment and get back where the camera is, how much of the photograph
 * has arrived and which words are standing up — always the same answer for the
 * same question, which is what lets one configuration only ever make one film.
 *
 *    0.0  among the words, already moving
 *    0.6  the camera draws back; more of them keep waking
 *    4.2  they begin to turn into the photograph
 *    8.6  the picture is whole; the camera leans in
 *    9.3  a few words rise out of it, one after another, and go back
 *   12.6  the picture is set down as a print, with its title
 *   15.7  and the last card
 *
 * The brand is the last thing in it and appears nowhere else.
 */

import { makeRng } from "@/lib/typography-engine/rng";
import type { Frame } from "@/lib/typography-engine/timeline";

export const FILM_SECONDS = 18;
export const FILM_FPS = 30;
export const FILM_FRAMES = FILM_SECONDS * FILM_FPS;

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

export function ramp(t: number, a: number, b: number): number {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}
/** No acceleration at either end. A camera on a good head moves like this. */
export function glide(t: number, a: number, b: number): number {
  const x = clamp((t - a) / (b - a));
  return x * x * x * (x * (6 * x - 15) + 10);
}

/** How far the camera leans in. Small on purpose: a face is never cut into. */
export const LEAN = 1.13;

export interface Shot {
  /** What the portrait engine should draw. */
  frame: Frame;
  /** 0 the mosaic fills the frame, 1 it is a print on a table. */
  print: number;
  title: number;
  card: number;
  /** How dark the picture goes behind the words that are standing up. */
  hush: number;
}

export interface ShotInput {
  t: number;
  start: { zoom: number; y: number };
  /** Where the eye should be drawn, in the picture's own coordinates. */
  focus: [number, number];
  /** Width of the picture; its height is 1. */
  worldW: number;
}

export function shotAt({ t, start, focus, worldW }: ShotInput): Shot {
  const back = glide(t, 0.2, 8.4);
  const lean = glide(t, 8.2, 11.6) * (1 - glide(t, 11.9, 14.2));
  const zoom = Math.exp(Math.log(start.zoom * 0.82) * (1 - back)) * (1 + (LEAN - 1) * lean);

  // It leans towards the focus, and only as far as it can without showing
  // what is past the edge of the picture.
  const room = (1 - 1 / zoom) * 0.5;
  const x = clamp(focus[0], -room * worldW, room * worldW) * lean;
  const y = clamp(focus[1], -room, room) * lean;
  // Drifting sideways through the words before it ever draws back.
  const drift = (1 - back) * (t - 1.9) * 0.0016;

  return {
    frame: {
      zoom,
      x: x + drift,
      y: y + start.y * (1 - back),
      // Not from nothing. The first frame is often the only one anybody sees,
      // as the still in a message thread, so there are words in it.
      reveal: 0.3 + 0.7 * ramp(t, 0, 4.4),
      photo: ramp(t, 4.2, 8.8),
      typed: 99,
      caret: 0,
      spot: 0,
      spotX: 0,
      spotY: 0,
      line1: 0,
      line2: 0,
      settled: false,
    },
    print: glide(t, 12.5, 14.3),
    title: ramp(t, 13.7, 14.7),
    card: ramp(t, 15.6, 16.6),
    hush: ramp(t, 9.2, 10) * (1 - ramp(t, 12, 12.7)),
  };
}

// --- the words that stand up ---------------------------------------------------

/** A word where it lives in the mosaic. */
export interface Seat {
  word: number;
  /** Centre and half-width, in the picture's coordinates. */
  x: number;
  y: number;
  half: number;
}

export interface Accent extends Seat {
  /** Times its natural size when it is at its largest. */
  grow: number;
  /** When it starts to rise. */
  at: number;
  /** Which of the palette's colours it takes. */
  tone: number;
}

export const ACCENT_LIFE = 1.75;
const ACCENT_FROM = 9.3;
const ACCENT_STEP = 0.24;

/** 0 lying in the mosaic, 1 standing. Up quickly, down gently. */
export function accentAt(accent: Accent, t: number): number {
  const s = t - accent.at;
  if (s <= 0 || s >= ACCENT_LIFE) return 0;
  return glide(s, 0, 0.62) * (1 - glide(s, 1.02, ACCENT_LIFE));
}

/**
 * Choose which words rise.
 *
 * They have to be readable, so they grow a long way, and so where they stand
 * matters: over the quiet, dark parts of the photograph, away from the places
 * the eye goes first. `quiet` says how free a patch is, 0 to 1. Every candidate is scored, and each
 * one taken pushes the rest away from it.
 */
export function chooseAccents(
  seats: Seat[],
  worldW: number,
  /** Where the camera will be leaning while they are up. */
  focus: [number, number],
  quiet: (x: number, y: number, halfW: number, halfH: number) => number,
  count = 8,
): Accent[] {
  const rng = makeRng(0x10f5e2);
  /** Height of a line of type once it is standing, in the picture's units. */
  const HALF_H = 0.027;
  // What is certain to be in shot from the first of them to the last: the
  // camera is leaning in, breathing, and somewhere between centre and focus.
  const tight = LEAN * 1.03;
  const lean = shotAt({ t: 11.6, start: { zoom: 1, y: 0 }, focus, worldW }).frame;
  const right = Math.min(0, lean.x) + worldW / 2 / tight - 0.03;
  const left = Math.max(0, lean.x) - worldW / 2 / tight + 0.03;
  const top = Math.min(0, lean.y) + 0.5 / tight - 0.03 - HALF_H;
  const bottom = Math.max(0, lean.y) - 0.5 / tight + 0.03 + HALF_H;
  const pool: (Accent & { score: number; halfW: number })[] = [];
  for (let i = 0; i < 1400 && seats.length; i++) {
    const seat = seats[Math.floor(rng() * seats.length)];
    const widest = worldW * 0.21;
    const grow = Math.min(13, widest / seat.half);
    const halfW = seat.half * grow;
    // Too long to grow to a readable size, or it would run out of the picture.
    if (grow < 7.5 || seat.x + halfW > right || seat.x - halfW < left) continue;
    if (seat.y > top || seat.y < bottom) continue;
    pool.push({
      ...seat,
      grow,
      halfW,
      at: 0,
      tone: 0,
      score: quiet(seat.x, seat.y, halfW, HALF_H) + rng() * 0.08,
    });
  }

  const taken: typeof pool = [];
  while (taken.length < count) {
    let best: (typeof pool)[number] | null = null;
    let bestScore = 0.3;
    for (const c of pool) {
      if (taken.some((k) => k.word === c.word)) continue;
      const clash = taken.some(
        (k) => Math.abs(k.x - c.x) < k.halfW + c.halfW + 0.02 && Math.abs(k.y - c.y) < HALF_H * 3.4,
      );
      if (clash) continue;
      const near = Math.min(1, ...taken.map((k) => Math.hypot(k.x - c.x, k.y - c.y)));
      const score = c.score + Math.min(0.35, near) * 0.6;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) break;
    taken.push(best);
  }

  return taken.map(({ word, x, y, half, grow }, i) => ({
    word, x, y, half, grow,
    at: ACCENT_FROM + i * ACCENT_STEP,
    tone: i,
  }));
}
