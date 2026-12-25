/**
 * The part of a song that goes in a gift: a minute at the most, from anywhere
 * in it. Kept in tenths of a second, which is as finely as anybody can point,
 * and one of those is the shortest there is. Only nothing at all is too little.
 */
export const CLIP = { least: 0.1, usual: 30, most: 60 } as const;

export interface Clip { start: number; length: number }

const tenth = (s: number) => Math.round(s * 10) / 10;
/** Down, so that a part never reaches past the end of its song. A song opened again may have lost a sample or two. */
const whole = (s: number) => Math.floor(s * 10 + 0.02) / 10;
const between = (v: number, least: number, most: number) => Math.max(least, Math.min(most, v));

/** Where everybody begins, and what Reset goes back to. */
export const usualClip = (seconds: number): Clip => ({ start: 0, length: Math.min(CLIP.usual, whole(seconds)) });

/** The part after one end of it, or all of it, has been taken to `to`. */
export function moved({ start, length }: Clip, what: "start" | "end" | "all", to: number, seconds: number): Clip {
  const last = whole(seconds), end = start + length;
  if (what === "all") return { start: tenth(between(to, 0, last - length)), length };
  if (what === "end") return { start, length: tenth(between(to, start + CLIP.least, Math.min(last, start + CLIP.most)) - start) };
  const from = tenth(between(to, Math.max(0, end - CLIP.most), end - CLIP.least));
  return { start: from, length: tenth(end - from) };
}

/** A part as somebody else gives it. Null unless it is one that could be chosen here. */
export function readClip(start: unknown, length: unknown, seconds: number): Clip | null {
  if (typeof start !== "number" || typeof length !== "number" || !Number.isFinite(start) || !Number.isFinite(length)) return null;
  const clip = { start: tenth(start), length: tenth(length) };
  const fits = clip.start >= 0 && clip.length >= CLIP.least && clip.length <= CLIP.most && clip.start + clip.length <= seconds + 0.05;
  return fits ? clip : null;
}

/** 1:12.5 */
export const exactly = (s: number) => {
  const t = Math.round(s * 10);
  return `${Math.floor(t / 600)}:${String(Math.floor((t % 600) / 10)).padStart(2, "0")}.${t % 10}`;
};

/* --- how loud it is all the way along ------------------------------------------ */

/** So many bars to a song, and one letter to a bar: sixty-four heights are plenty to look at. */
const BARS = 600;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function heightsOf(sides: readonly Float32Array[]): string {
  const n = sides[0]?.length ?? 0;
  const tall = new Float32Array(BARS);
  // One sample in eight is enough to see by, and a long song has many millions.
  for (const side of sides) for (let i = 0; i < n; i += 8) {
    const bar = Math.floor((i / n) * BARS), v = Math.abs(side[i]);
    if (v > tall[bar]) tall[bar] = v;
  }
  const top = Math.max(...tall) || 1;
  return Array.from(tall, (v) => LETTERS[Math.round((v / top) * 63)]).join("");
}

export const isHeights = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{600}$/.test(v);
/** From 0 to 1, in as many bars as there is room for. */
export function readHeights(said: string, bars = BARS): number[] {
  const all = Array.from(said, (c) => Math.max(0, LETTERS.indexOf(c)) / 63);
  return Array.from({ length: bars }, (_, i) => Math.max(0, ...all.slice(Math.floor((i * all.length) / bars), Math.ceil(((i + 1) * all.length) / bars))));
}
