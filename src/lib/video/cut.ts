/**
 * Which part of the performance the film keeps.
 *
 * Nothing here says what the picture does: that is `playback.ts`, and the film
 * plays it at the speed the page does. This only says where the film comes in,
 * how long it stays on the finished portrait, and the card after it.
 */
import { TIMELINE_END, TIMING } from "@/lib/typography-engine/timeline";

/** Just past the first letter. A film's first frame is what a chat shows of it. */
export const FILM_FROM = TIMING.typeStart + 0.2;
/** Time to look at the whole of it, once the camera has come home. */
export const FILM_HOLD = 3.6;
export const CARD_AT = TIMELINE_END + FILM_HOLD - FILM_FROM;
export const CARD_SECONDS = 2.6;

export const FILM_FPS = 30;
export const FILM_FRAMES = Math.round((CARD_AT + CARD_SECONDS) * FILM_FPS);
export const FILM_SECONDS = FILM_FRAMES / FILM_FPS;

export function ramp(t: number, a: number, b: number): number {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/** A second of the film, as a second of the performance and how far in the card is. */
export function cutAt(second: number): { t: number; card: number } {
  return { t: FILM_FROM + second, card: ramp(second, CARD_AT, CARD_AT + 0.8) };
}
