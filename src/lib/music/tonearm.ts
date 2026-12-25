/**
 * Where the arm has to be for its needle to be on the groove.
 *
 * Worked out and not drawn by eye. The pivot, the middle of the record and the
 * needle make a triangle whose three sides are known, so the angle between two
 * of them follows, and the needle is on the record at every width and at every
 * second of the song.
 */
export const DECK = {
  width: 400,
  height: 300,
  disc: { x: 150, y: 150, r: 130 },
  label: 45,
  pivot: { x: 340, y: 60 },
  /** From the pivot to the point of the needle. */
  reach: 218,
  /** The first groove and the last. */
  outer: 122,
  inner: 56,
} as const;

const { disc, pivot, reach, outer, inner } = DECK;
const apart = Math.hypot(pivot.x - disc.x, pivot.y - disc.y);
const toMiddle = Math.atan2(disc.y - pivot.y, disc.x - pivot.x);
const deg = (rad: number) => (rad * 180) / Math.PI;

/** The arm's angle, in degrees clockwise from pointing right, for this groove. */
export function angleAt(radius: number): number {
  return deg(toMiddle - Math.acos((reach ** 2 + apart ** 2 - radius ** 2) / (2 * reach * apart)));
}
/** Off the record and beside it, along the edge of the deck. */
export const AT_REST = 93;
/** `part` is how much of the song has gone, from 0 to 1. */
export const armAngle = (part: number) => angleAt(outer + (inner - outer) * Math.min(1, Math.max(0, part)));

export function needleAt(angle: number): { x: number; y: number } {
  const a = (angle * Math.PI) / 180;
  return { x: pivot.x + reach * Math.cos(a), y: pivot.y + reach * Math.sin(a) };
}
