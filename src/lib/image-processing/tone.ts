/**
 * Turning a photograph into something a wall of text can carry.
 *
 * Text is a terrible medium for a picture: it has almost no dynamic range, the
 * darks fill in and the lights blow out, and whatever the camera metered for is
 * usually wrong once brightness is being spent on stroke weight instead of
 * light. So the photograph is re-exposed here, before it ever reaches the GPU.
 *
 * The result is a single RGBA image: the colour channels keep the hue, and the
 * alpha channel carries our own tone map. The shader reads tone from alpha and
 * hue from rgb, and never sees the original exposure at all.
 */

export interface TonedPhoto {
  pixels: Uint8Array;
  width: number;
  height: number;
  /** A few interesting places, in world coordinates, for the camera to visit. */
  spots: [number, number][];
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (t: number) => t * t * (3 - 2 * t);

/**
 * Takes raw pixels rather than a canvas so that it can run anywhere — it is
 * the heaviest arithmetic in the product, a million pixels at a time, and it
 * belongs in a worker. See `prepare.ts` for who calls it and from where.
 *
 * @param px RGBA of the photograph, cropped to the framing's shape.
 * @param worldW the framing's width in world units, for placing the tour spots.
 */
export function toneImage(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  worldW: number,
): TonedPhoto {
  const n = w * h;

  // --- where the picture actually lives, ignoring specks -------------------
  const lum = new Float32Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const v = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
    lum[i] = v;
    hist[v | 0]++;
  }
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 254 && (acc += hist[lo]) < 0.015 * n; ) lo++;
  for (let acc = 0; hi > 1 && (acc += hist[hi]) < 0.01 * n; ) hi--;
  if (hi - lo < 50) {
    // A very flat photograph — a snowfield, a backlit silhouette. Give it a
    // window rather than stretching noise across the whole range.
    lo = Math.max(0, lo - 25);
    hi = Math.min(255, lo + 100);
  }

  // --- auto-exposure --------------------------------------------------------
  // Choose the gamma that lands the average brightness on 0.4. This single step
  // is what makes a dark photograph and a bright one produce portraits of the
  // same weight; without it every picture needs hand-tuning.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += clamp((lum[i] - lo) / (hi - lo), 0, 1);
  mean = clamp(mean / n, 0.04, 0.96);
  const gamma = clamp(Math.log(0.4) / Math.log(mean), 0.6, 2.1);

  const out = new Uint8Array(n * 4);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    out[p] = px[p];
    out[p + 1] = px[p + 1];
    out[p + 2] = px[p + 2];

    let t = Math.pow(clamp((lum[i] - lo) / (hi - lo), 0, 1), gamma);
    // A touch of S-curve: enough to give the midtones some snap, not enough to
    // crush the shadows a face needs.
    t = t + (smoothstep(t) - t) * 0.25;

    const sx = (i % w) / w - 0.5;
    const sy = ((i / w) | 0) / h;
    // A vignette centred a little above the middle, where a face usually is.
    const radius = Math.hypot(1.12 * sx, sy - 0.47);
    t *= 1 - 0.55 * smoothstep(clamp((radius - 0.4) / 0.34, 0, 1));
    // And a fade at the frame's edge, so the portrait dissolves into the words
    // around it instead of ending on a cut line.
    const edge = Math.min(0.5 - Math.abs(sx), 0.5 - Math.abs(sy - 0.5));
    t *= smoothstep(clamp(edge / 0.075, 0, 1));

    out[p + 3] = 255 * t;
  }

  return { pixels: out, width: w, height: h, spots: pickSpots(out, w, h, worldW) };
}

/**
 * Three places worth looking at.
 *
 * We score a coarse grid by local brightness times local contrast: bright,
 * busy neighbourhoods are eyes, mouths and jewellery, while flat bright
 * neighbourhoods are foreheads and walls. The three winners are kept apart so
 * the camera tours the picture instead of circling one spot.
 */
function pickSpots(
  rgba: Uint8Array,
  w: number,
  h: number,
  worldW: number,
): [number, number][] {
  const step = Math.max(8, Math.round(w / 40));
  const found: { x: number; y: number; score: number }[] = [];

  for (let y = step * 4; y < h - step * 4; y += step) {
    for (let x = step * 4; x < w - step * 4; x += step) {
      let sum = 0;
      let min = 255;
      let max = 0;
      for (let k = 0; k < 25; k++) {
        const yy = y + ((k / 5) | 0) * (step >> 2) - step / 2;
        const xx = x + (k % 5) * (step >> 2) - step / 2;
        const a = rgba[((yy | 0) * w + (xx | 0)) * 4 + 3];
        sum += a;
        if (a < min) min = a;
        if (a > max) max = a;
      }
      found.push({ x, y, score: (sum / 25) * (max - min) });
    }
  }

  found.sort((a, b) => b.score - a.score);
  const chosen: { x: number; y: number }[] = [];
  const apart = w * 0.22;
  for (const cand of found) {
    if (chosen.every((c) => Math.hypot(c.x - cand.x, c.y - cand.y) > apart)) {
      chosen.push(cand);
      if (chosen.length === 3) break;
    }
  }
  while (chosen.length < 3) chosen.push({ x: w / 2, y: h * 0.42 });

  // Pixel coordinates → world coordinates.
  return chosen.map(
    (c) => [(c.x / w - 0.5) * worldW, 0.5 - c.y / h] as [number, number],
  );
}
