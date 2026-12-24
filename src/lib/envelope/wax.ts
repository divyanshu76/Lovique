/**
 * Sealing wax, made rather than drawn.
 *
 * Wax is a solid with a shape: a puddle that spread unevenly, was pushed down
 * by a stamp, and rose in a thick rolled lip around it. No arrangement of flat
 * gradients says that convincingly, because the thing that makes wax look like
 * wax is that the light agrees with itself all over it. So this builds the
 * shape — how high the wax stands at every point — and then lights that.
 *
 * Pure arithmetic over typed arrays. It takes a few milliseconds and the
 * result is kept, so an envelope that is redrawn does not press a new seal.
 */

export type Rgb = [number, number, number];

export interface WaxPress {
  /** Side of the square, in pixels. */
  size: number;
  /** RGBA of the whole seal. */
  whole: Uint8ClampedArray;
  /** The same seal in pieces. Laid over one another they are the whole. */
  shards: Uint8ClampedArray[];
  /** Which way each piece will be thrown, from the middle, in radians. */
  bearings: number[];
}

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

/** Three passes of a box are as good as a gaussian, and far quicker. */
function soften(src: Float32Array, n: number, r: number): Float32Array {
  let a = src;
  for (let pass = 0; pass < 3; pass++) {
    for (const across of [true, false]) {
      const b = new Float32Array(n * n);
      const step = across ? 1 : n;
      const jump = across ? n : 1;
      for (let line = 0; line < n; line++) {
        let sum = 0;
        const at = line * jump;
        for (let i = -r; i <= r; i++) sum += a[at + clamp(i, 0, n - 1) * step];
        for (let i = 0; i < n; i++) {
          b[at + i * step] = sum / (2 * r + 1);
          sum += a[at + Math.min(n - 1, i + r + 1) * step] - a[at + Math.max(0, i - r) * step];
        }
      }
      a = b;
    }
  }
  return a;
}

/** Where it gives. Unequal on purpose: evenly divided is cut, not broken. */
const CRACKS = [0.35, 1.5, 2.25, 3.7, 4.55, 5.6];

/**
 * @param emblem how much of the stamp's design covers each pixel, 0..1.
 */
export function pressWax(size: number, emblem: Float32Array, wax: { body: Rgb; deep: Rgb; lit: Rgb }): WaxPress {
  const n = size;
  const c = n / 2;
  const R = n * 0.425;

  /** How far the wax ran in each direction before it set. */
  const edge = (a: number) =>
    R *
    (1 +
      0.034 * Math.sin(a * 3 + 0.6) +
      0.026 * Math.sin(a * 5 + 2.2) +
      0.014 * Math.sin(a * 9 + 4.1) +
      // One place where a little too much was poured.
      0.085 * Math.exp(-(((a - 2.15) / 0.34) ** 2)) -
      0.04 * Math.exp(-(((a + 1.0) / 0.4) ** 2)));

  // --- how high it stands ---------------------------------------------------
  const raised = soften(emblem, n, Math.max(1, Math.round(n / 210)));
  let h = new Float32Array(n * n);
  const inside = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const rho = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const d = edge(a) - rho;
      const i = y * n + x;
      inside[i] = clamp(d + 0.5);
      if (d <= 0) continue;
      // The lip: a rounded roll, thicker where the wax had further to go.
      const lip = R * 0.17;
      const roll = d < lip ? Math.sqrt(1 - (1 - d / lip) ** 2) : 1;
      // The stamp was round and went in very slightly off level.
      const s = Math.hypot(dx - R * 0.015, dy + R * 0.02);
      const pressed = smooth(R * 0.775, R * 0.69, s);
      const floor = 0.5 + (dx * 0.045 + dy * 0.03) / R;
      const groove = Math.exp(-(((s - R * 0.63) / (R * 0.017)) ** 2)) * 0.09;
      const slump = 0.018 * Math.sin(dx * 0.05 + dy * 0.031) + 0.014 * Math.sin(dy * 0.083 - dx * 0.022);
      h[i] = roll * (1 - pressed) + pressed * (floor + raised[i] * 0.27 - groove) + slump;
    }
  h = soften(h, n, 1) as Float32Array<ArrayBuffer>;

  // --- how the light falls on it ----------------------------------------------
  const L = [-0.44, -0.6, 0.67];
  const half = [-0.24, -0.33, 0.913];
  const relief = n * 0.105;
  const whole = new Uint8ClampedArray(n * n * 4);
  const at = (x: number, y: number) => h[clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (inside[i] <= 0) continue;
      let nx = -((at(x + 1, y) - at(x - 1, y)) / 2) * relief;
      let ny = -((at(x, y + 1) - at(x, y - 1)) / 2) * relief;
      const m = Math.hypot(nx, ny, 1);
      nx /= m;
      ny /= m;
      const nz = 1 / m;
      const diffuse = nx * L[0] + ny * L[1] + nz * L[2];
      const lit = clamp(diffuse * 0.62 + 0.42);
      const spec = Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]);
      // A tight highlight for the glaze, a wide one for the softness under it.
      const shine = 0.5 * spec ** 90 * smooth(0.02, 0.2, 1 - nz) + 0.16 * spec ** 14 * smooth(0, 0.12, 1 - nz);
      // Light gets into wax and comes out again, so its thin places glow a
      // little and its hollows are never black.
      const glow = 0.1 * (1 - smooth(0.2, 0.75, h[i]));
      for (let q = 0; q < 3; q++) {
        const base =
          lit < 0.72
            ? wax.deep[q] * 0.72 + (wax.body[q] - wax.deep[q] * 0.72) * (lit / 0.72)
            : wax.body[q] + (wax.lit[q] - wax.body[q]) * ((lit - 0.72) / 0.28);
        whole[i * 4 + q] = base * (1 + glow) + (255 - base) * shine;
      }
      whole[i * 4 + 3] = inside[i] * 255;
    }

  // --- and how it breaks -------------------------------------------------------
  const shards = CRACKS.map(() => new Uint8ClampedArray(n * n * 4));
  const ox = c + R * 0.08;
  const oy = c - R * 0.05;
  const count = CRACKS.length;
  const jag = (k: number, rho: number) =>
    0.13 * Math.sin(rho * 0.11 + k * 1.9) + 0.07 * Math.sin(rho * 0.31 + k * 4.3) + 0.03 * Math.sin(rho * 0.83 + k);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      if (!whole[i + 3]) continue;
      const dx = x + 0.5 - ox;
      const dy = y + 0.5 - oy;
      const rho = Math.hypot(dx, dy) + 0.01;
      const a = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
      let piece = count - 1;
      let gap = Infinity;
      let side = 1;
      for (let k = 0; k < count; k++) {
        const away = a - (CRACKS[k] + jag(k, rho));
        if (away >= 0) piece = k;
        const near = Math.abs(((away + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * rho;
        if (near < gap) {
          gap = near;
          side = ((away + Math.PI * 3) % (Math.PI * 2)) - Math.PI >= 0 ? 1 : -1;
        }
      }
      // The broken face: raw wax, pale on the side that looks at the light.
      const raw = gap < 2.2 ? (side > 0 ? 1.16 : 0.74) : 1;
      const out = shards[piece];
      for (let q = 0; q < 3; q++) out[i + q] = whole[i + q] * raw;
      out[i + 3] = whole[i + 3];
    }

  return {
    size: n,
    whole,
    shards,
    bearings: CRACKS.map((a, k) => {
      const next = k + 1 < count ? CRACKS[k + 1] : CRACKS[0] + Math.PI * 2;
      return (a + next) / 2;
    }),
  };
}
