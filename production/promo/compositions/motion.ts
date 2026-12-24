import { Easing, interpolate } from "remotion";

export const glide = Easing.bezier(0.6, 0, 0.18, 1);
export const settle = Easing.bezier(0.16, 1, 0.3, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** From 0 to 1 between two frames. */
export const ramp = (f: number, a: number, b: number, easing = glide) => interpolate(f, [a, b], [0, 1], { ...clamp, easing });
/** In over `a`..`b`, out again over `c`..`d`. */
export const between = (f: number, a: number, b: number, c: number, d: number) => Math.min(ramp(f, a, b), 1 - ramp(f, c, d));

export interface Pose {
  /** Frame it is reached on. Two poses with the same place hold still, but for the breathing. */
  f: number;
  x: number;
  y: number;
  /** Width on screen, frame included. */
  w: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

/** Where the camera has things at this moment, moving smoothly pose to pose. */
export function poseAt(keys: Pose[], f: number) {
  let i = 0;
  while (i < keys.length - 2 && f > keys[i + 1].f) i++;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const t = a === b ? 0 : ramp(f, a.f, b.f, Easing.bezier(0.5, 0, 0.2, 1));
  const mix = (k: "x" | "y" | "rx" | "ry" | "rz") => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  return {
    x: mix("x"),
    y: mix("y") + 5 * Math.sin(f / 41),
    w: a.w * (b.w / a.w) ** t,
    rx: mix("rx") + 0.7 * Math.sin(f / 53 + 1),
    ry: mix("ry") + 1.1 * Math.sin(f / 67),
    rz: mix("rz"),
  };
}
