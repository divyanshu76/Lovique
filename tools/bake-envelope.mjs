/**
 * Makes the paper.
 *
 *   node tools/bake-envelope.mjs
 *
 * Every panel of the envelope is modelled as a sheet with a height: fibres
 * pressed into its surface, an edge with a thickness, a roll where it is
 * folded, and the faint ridge of whatever is lying underneath. That height is
 * lit from one side, up and to the left, like everything else in LOVIQUE. The
 * result is a photograph of paper that was never made, and because it is made
 * here a phone only ever has to show it.
 *
 * One set per paper tone, so that a shadow on cream stock is a warm shadow and
 * not a grey one laid over the top.
 */
import { mkdirSync, statSync } from "node:fs";
import sharp from "sharp";

const W = 1040;
const H = 764;
const FLAP = Math.round(H * 0.605);
const OUT = "public/envelope";

const TONES = {
  ivory: { paper: [250, 243, 230], liner: [240, 201, 186], print: [250, 226, 214] },
  cream: { paper: [251, 232, 210], liner: [199, 213, 190], print: [222, 231, 214] },
  blush: { paper: [249, 226, 220], liner: [168, 208, 217], print: [200, 227, 232] },
};

// --- noise -------------------------------------------------------------------
let seed = 0x51f15e;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => {
  const x = clamp((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

/** Separable gaussian that wraps, so the grain it makes can be tiled. */
function blur(src, w, h, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b);
  const pass = (s, horizontal) => {
    const d = new Float32Array(s.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) {
          const xx = horizontal ? (x + i + w * 8) % w : x;
          const yy = horizontal ? y : (y + i + h * 8) % h;
          v += s[yy * w + xx] * k[i + r];
        }
        d[y * w + x] = v / sum;
      }
    return d;
  };
  return pass(pass(src, true), false);
}
function unit(a) {
  let m = 0;
  for (const v of a) m += v;
  m /= a.length;
  let s = 0;
  for (const v of a) s += (v - m) ** 2;
  s = Math.sqrt(s / a.length) || 1;
  return a.map((v) => (v - m) / s);
}

/** A tile of cotton stock: tooth, cloud, and long fibres lying every way. */
function makeGrain(n) {
  const white = () => Float32Array.from({ length: n * n }, () => rnd() - 0.5);
  const tooth = unit(blur(white(), n, n, 1.1));
  const felt = unit(blur(white(), n, n, 3.4));
  const cloud = unit(blur(white(), n, n, 22));
  const lines = new Float32Array(n * n);
  for (let f = 0; f < (n * n) / 210; f++) {
    let x = rnd() * n;
    let y = rnd() * n;
    let a = rnd() * Math.PI * 2;
    const len = 10 + rnd() * 46;
    const bend = (rnd() - 0.5) * 0.09;
    const up = rnd() < 0.72 ? 1 : -0.7;
    for (let i = 0; i < len; i++) {
      const fade = Math.sin((i / len) * Math.PI);
      lines[((Math.floor(y) + n * 4) % n) * n + ((Math.floor(x) + n * 4) % n)] += up * fade;
      x += Math.cos(a);
      y += Math.sin(a);
      a += bend;
    }
  }
  const fibre = unit(blur(lines, n, n, 0.75));
  const height = tooth.map((v, i) => v * 0.42 + felt[i] * 0.62 + fibre[i] * 0.5);
  return { n, height, cloud, fibre };
}
const grain = makeGrain(512);
const tile = (a, x, y) => a[(((y % 512) + 512) % 512) * 512 + (((x % 512) + 512) % 512)];

// Hand-cut paper is straight to the eye and not to a ruler.
const wander = (s, p) => Math.sin(s * 0.013 + p) * 0.55 + Math.sin(s * 0.041 + p * 2.3) * 0.32 + Math.sin(s * 0.13 + p * 5.1) * 0.16;

// --- shapes, as distance fields: negative inside ----------------------------
function polygon(pts, r) {
  return (x, y) => {
    let d = Infinity;
    let sign = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[j];
      const ex = bx - ax;
      const ey = by - ay;
      const wx = x - ax;
      const wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
      d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
      const c1 = y >= ay;
      const c2 = y < by;
      const c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) sign = -sign;
    }
    return sign * Math.sqrt(d) - r;
  };
}
const box = (x0, y0, x1, y1, r) => (x, y) => {
  const qx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
  const qy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const field = (w, h, f) => {
  const a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = f(x + 0.5, y + 0.5);
  return a;
};

const body = box(1.5, 1.5, W - 1.5, H - 1.5, 13);
const tipR = 26;
const leftFlap = polygon([[-80, -46], [W * 0.525 - tipR * 1.5, H * 0.535], [-80, H + 118]], tipR);
const rightFlap = polygon([[W + 80, -46], [W * 0.475 + tipR * 1.5, H * 0.535], [W + 80, H + 118]], tipR);
const bottomFlap = polygon([[-96, H + 64], [W / 2, H * 0.415 + tipR * 1.25], [W + 96, H + 64]], tipR);
/** Drawn closed: its base along the top fold, its tip hanging down. */
const topFlap = polygon([[-34, -46], [W / 2, FLAP - tipR * 1.3], [W + 34, -46]], tipR);

const rough = (f, p) => (x, y) => f(x, y) + wander(x + y * 0.7, p) * 0.9;
const both = (f, g) => (x, y) => Math.max(f(x, y), g(x, y));

// --- light -------------------------------------------------------------------
const L = (() => {
  const v = [-0.46, -0.62, 0.72];
  const m = Math.hypot(...v);
  return v.map((c) => c / m);
})();

/**
 * One sheet, lit.
 * `d` is the distance to its cut edge, `env` to the outside of the envelope.
 */
function sheet({ w, h, d, fold, under, seedX = 0, relief = 1, colour }) {
  const rgb = new Float32Array(w * h * 3);
  const at = (a, x, y) => a[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i] > 2) continue;
      let nx = -(tile(grain.height, x + 1 + seedX, y) - tile(grain.height, x - 1 + seedX, y)) * 0.021 * relief;
      let ny = -(tile(grain.height, x + seedX, y + 1) - tile(grain.height, x + seedX, y - 1)) * 0.021 * relief;

      // The cut edge: a millimetre of paper, turned over just enough to shine.
      const e = d[i];
      if (e > -4.5) {
        const k = 0.44 * (1 - clamp(-e / 4.5)) ** 1.4;
        nx += (at(d, x + 1, y) - at(d, x - 1, y)) * 0.5 * k;
        ny += (at(d, x, y + 1) - at(d, x, y - 1)) * 0.5 * k;
      }
      // The folded edge: rounder, and wider, because paper resists a crease.
      if (fold) {
        const f = fold[i];
        if (f > -26) {
          const k = 0.25 * (1 - clamp(-f / 26)) ** 2.2;
          nx += (at(fold, x + 1, y) - at(fold, x - 1, y)) * 0.5 * k;
          ny += (at(fold, x, y + 1) - at(fold, x, y - 1)) * 0.5 * k;
        }
      }
      // Whatever lies beneath, showing through as the ghost of a ridge.
      if (under) {
        nx -= (at(under, x + 2, y) - at(under, x - 2, y)) * 0.3;
        ny -= (at(under, x, y + 2) - at(under, x, y - 2)) * 0.3;
      }
      // And no sheet in an envelope with something in it lies quite flat.
      nx += (x / w - 0.5) * 0.085;
      ny += (y / h - 0.5) * 0.1;

      const m = Math.hypot(nx, ny, 1);
      // Never darker than an edge in open shade: this is paper, not a hole.
      const lit = Math.max(0.7, (nx * L[0] + ny * L[1] + L[2]) / m / L[2]);
      const c = colour(x, y, i);
      const cloud = 1 + tile(grain.cloud, x + seedX, y) * 0.007;
      const fleck = tile(grain.fibre, x + 131 + seedX, y + 77);
      const spot = fleck > 3.1 ? 0.972 : 1;
      for (let q = 0; q < 3; q++) rgb[i * 3 + q] = tint(c[q] * cloud * spot, lit, q);
    }
  return rgb;
}
/** Paper in shade goes warm before it goes dark. */
const tint = (c, lit, q) => (lit >= 1 ? c + (255 - c) * Math.min(1, (lit - 1) * 1.5) : c * lit ** [0.86, 1.04, 1.3][q]);
const darken = (rgb, i, k) => {
  if (k <= 0) return;
  for (let q = 0; q < 3; q++) rgb[i * 3 + q] = tint(rgb[i * 3 + q], 1 - k, q);
};
const cover = (d) => clamp(0.5 - d);

async function save(name, w, h, rgb, alpha, quality = 84) {
  const px = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    // A breath of dither, or the long gradients band once compressed.
    const n = (rnd() - 0.5) * 1.2;
    for (let q = 0; q < 3; q++) px[i * 4 + q] = clamp(Math.round(rgb[i * 3 + q] + n), 0, 255);
    px[i * 4 + 3] = Math.round(clamp(alpha[i]) * 255);
  }
  const file = `${OUT}/${name}.webp`;
  await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality, alphaQuality: 92, effort: 6, smartSubsample: true })
    .toFile(file);
  console.log(file, (statSync(file).size / 1024).toFixed(0) + " KB");
}

// --- the lining: blossoms in a half-drop, pressed rather than printed ---------
async function lining(w, h, offsetY) {
  const petal = "M0 0C-5-4-5.500-11-1.500-13L0-11 1.500-13C5.500-11 5-4 0 0Z".replaceAll(".500", ".5");
  let g = "";
  const DX = 92;
  const DY = 66;
  for (let r = -1; r * DY < h + DY; r++)
    for (let c = -1; c * DX < w + DX; c++) {
      const x = c * DX + (r % 2 ? DX / 2 : 0) + 6;
      const y = r * DY + offsetY;
      const s = (r + c) % 3 === 0 ? 1.15 : 0.86;
      g += `<g transform="translate(${x} ${y}) rotate(${(r * 47 + c * 31) % 72}) scale(${s})">${[0, 1, 2, 3, 4]
        .map((k) => `<path d="${petal}" transform="rotate(${k * 72})"/>`)
        .join("")}</g>`;
      g += `<circle cx="${x + DX / 2}" cy="${y + 4}" r="1.9"/>`;
    }
  const { data } = await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/><g fill="#fff">${g}</g></svg>`),
  )
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const step = data.length / (w * h);
  return Float32Array.from({ length: w * h }, (_, i) => data[i * step] / 255);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

mkdirSync(OUT, { recursive: true });
const dBody = field(W, H, rough(body, 1.1));
const dLeft = field(W, H, both(rough(leftFlap, 2.7), rough(body, 1.1)));
const dRight = field(W, H, both(rough(rightFlap, 4.2), rough(body, 1.1)));
const dBottom = field(W, H, both(rough(bottomFlap, 6.4), rough(body, 1.1)));
// Square at the shoulders: this edge is a fold and runs on into the back.
const topShape = both(rough(topFlap, 8.8), box(1.5, -60, W - 1.5, H, 0));
const dTop = field(W, FLAP, topShape);
const dTopAll = field(W, H, topShape);
const soft = (d, r) => Float32Array.from(d, (v) => smooth(r, -r, v));

const linerBack = await lining(W, H, 20);
const linerFlap = await lining(W, FLAP, 34);

for (const [tone, c] of Object.entries(TONES)) {
  // 1. Inside: the back panel, seen through the mouth. Lined, and in shade.
  {
    const rgb = sheet({
      w: W, h: H, d: dBody, fold: dBody, under: null, seedX: 40, relief: 0.8,
      colour: (_x, _y, i) => (dBody[i] < -15 ? mix(c.liner, c.print, linerBack[i] * 0.9) : c.paper),
    });
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        // The deeper into the pocket, the less light gets there.
        darken(rgb, i, 0.07 + 0.36 * smooth(0, H * 0.5, y) + 0.12 * smooth(-60, -8, dBody[i]));
      }
    await save(`${tone}-inside`, W, H, rgb, Float32Array.from(dBody, cover), 78);
  }

  // 2. The pocket: two sides folded in, and the bottom folded up over both.
  {
    const parts = [
      [dLeft, 0, null],
      [dRight, 210, soft(dLeft, 7)],
      [dBottom, 330, Float32Array.from(dLeft, (v, i) => Math.max(smooth(7, -7, v), smooth(7, -7, dRight[i])))],
    ];
    const rgb = new Float32Array(W * H * 3);
    const alpha = new Float32Array(W * H);
    for (const [d, seedX, under] of parts) {
      const lit = sheet({ w: W, h: H, d, fold: dBody, under, seedX, colour: () => c.paper });
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          // What this sheet throws onto whatever is already there.
          const s = d[clamp(y - 7, 0, H - 1) * W + clamp(x - 5, 0, W - 1)];
          const cast = 0.3 * smooth(17, -5, s) + 0.24 * smooth(5, -1, d[i]);
          const a = cover(d[i]);
          const inEnvelope = cover(dBody[i]);
          if (a < 1 && inEnvelope > 0) {
            if (alpha[i] > 0.99) darken(rgb, i, cast * (d === dBottom ? 0.8 : 1));
            else {
              // Nothing there yet but the letter and the lining: leave a
              // shadow with nothing in it, for them to be under.
              const k = cast * inEnvelope;
              const was = alpha[i];
              const now = was + k * (1 - was);
              for (let q = 0; q < 3; q++)
                rgb[i * 3 + q] = now > 0 ? (rgb[i * 3 + q] * was + [84, 56, 40][q] * k * (1 - was)) / now : 0;
              alpha[i] = now;
            }
          }
          if (a > 0) {
            const was = alpha[i];
            const now = a + was * (1 - a);
            for (let q = 0; q < 3; q++) rgb[i * 3 + q] = (lit[i * 3 + q] * a + rgb[i * 3 + q] * was * (1 - a)) / now;
            alpha[i] = now;
          }
        }
    }
    await save(`${tone}-pocket`, W, H, rgb, alpha);
  }

  // 3. The flap from outside, closed, the pocket's edges ghosting through it.
  {
    const under = new Float32Array(W * FLAP);
    for (let i = 0; i < under.length; i++)
      under[i] = Math.max(smooth(9, -9, dLeft[i]), smooth(9, -9, dRight[i])) * 0.8 + smooth(9, -9, dBottom[i]) * 0.8;
    const top = field(W, FLAP, (_x, y) => -y);
    const rgb = sheet({ w: W, h: FLAP, d: dTop, fold: top, under, seedX: 90, colour: () => c.paper });
    await save(`${tone}-flap`, W, FLAP, rgb, Float32Array.from(dTop, cover));
  }

  // 4. The flap from inside, standing open: tip up, lining set within a margin.
  {
    const d = new Float32Array(W * FLAP);
    for (let y = 0; y < FLAP; y++) for (let x = 0; x < W; x++) d[y * W + x] = dTop[(FLAP - 1 - y) * W + x];
    const line = Float32Array.from(d, (v) => v + 25);
    const base = field(W, FLAP, (_x, y) => y - FLAP);
    const rgb = sheet({
      w: W, h: FLAP, d, fold: base, seedX: 160, relief: 0.85,
      under: soft(line, 2.5).map((v) => v * 0.5),
      colour: (_x, _y, i) => mix(c.paper, mix(c.liner, c.print, linerFlap[i] * 0.9), cover(line[i])),
    });
    for (let y = 0; y < FLAP; y++)
      for (let x = 0; x < W; x++) darken(rgb, y * W + x, 0.03 + 0.17 * smooth(FLAP - 90, FLAP, y));
    await save(`${tone}-lining`, W, FLAP, rgb, Float32Array.from(d, cover), 80);
  }
}

// 5. The shadow the closed flap throws on the pocket. Its own image, because
// it has to stay on the paper while the flap that made it leaves.
{
  const PAD = 60;
  const h = FLAP + PAD;
  const a = new Float32Array(W * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < W; x++) {
      const far = dTopAll[clamp(y - 13, 0, H - 1) * W + clamp(x - 8, 0, W - 1)];
      const near = dTopAll[clamp(y - 3, 0, H - 1) * W + clamp(x - 2, 0, W - 1)];
      a[y * W + x] = (0.27 * smooth(30, -14, far) + 0.27 * smooth(6, -2, near)) * cover(dBody[clamp(y, 0, H - 1) * W + x]);
    }
  const rgb = new Float32Array(W * h * 3).map((_, i) => [96, 64, 46][i % 3]);
  await save("cast", W, h, rgb, a, 70);
}

// 6. Letter paper, as a tile: whiter and smoother than the envelope.
{
  const n = 512;
  const rgb = new Float32Array(n * n * 3);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const nx = -(tile(grain.height, x + 1, y) - tile(grain.height, x - 1, y)) * 0.019;
      const ny = -(tile(grain.height, x, y + 1) - tile(grain.height, x, y - 1)) * 0.019;
      const lit = (nx * L[0] + ny * L[1] + L[2]) / Math.hypot(nx, ny, 1) / L[2];
      for (let q = 0; q < 3; q++) rgb[(y * n + x) * 3 + q] = tint([253, 249, 240][q] * (1 + tile(grain.cloud, x, y) * 0.004), lit, q);
    }
  await save("letter", n, n, rgb, new Float32Array(n * n).fill(1), 76);
}
