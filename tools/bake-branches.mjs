/**
 * Paints the corner branches once, here, so that no phone has to.
 *
 *   node tools/bake-branches.mjs
 *
 * They used to be drawn as live SVG: about three thousand shapes, each with
 * its own gradient, repainted whenever anything near them moved. On a
 * mid-range phone that single decoration cost more than the portrait. The
 * growth is seeded and never changes, so the finished picture is as good as
 * the recipe, and a picture is something the compositor can sway for nothing.
 *
 * Each corner is two images, so the near blossom can still trail the limb.
 */
import { mkdirSync, statSync } from "node:fs";
import sharp from "sharp";
import { growBranch } from "./branch-growth.ts";

/** Pale, mid and deeper blush. Real cherry is barely pink at the rim. */
const TONES = [
  { petal: "#fdf0ea", edge: "#f3c3b2", throat: "#eeb0b8" },
  { petal: "#fde8d3", edge: "#eeb6ba", throat: "#e49aa6" },
  { petal: "#fff6f0", edge: "#f6cdc2", throat: "#edaeb4" },
];
const SEEDS = { "top-left": 20260112, "top-right": 73311907, "bottom-right": 48802255 };
const WIDTH = 704;
const n = (v) => Number(v).toFixed(2);

/** A cherry petal is cleft at the tip: that is how you tell it from a plum. */
function petal(len) {
  const w = len * 0.46;
  const c = len * 0.13;
  return `M0 0 C${n(-w)} ${n(-len * 0.34)},${n(-w * 0.96)} ${n(-len * 0.8)},${n(-c)} ${n(-len * 0.9)} L0 ${n(-len * 0.72)} L${n(c)} ${n(-len * 0.9)} C${n(w * 0.96)} ${n(-len * 0.8)},${n(w)} ${n(-len * 0.34)},0 0 Z`;
}

function blossom(f) {
  const tone = TONES[f.tone];
  const len = f.r * (0.45 + 0.55 * f.open);
  let s = `<g transform="translate(${n(f.x)} ${n(f.y)}) rotate(${n((f.rot * 180) / Math.PI)})">`;
  for (let i = 0; i < 5; i++) {
    s += `<g transform="rotate(${i * 72}) translate(0 ${n(-f.r * 0.1)}) scale(${n(0.55 + 0.45 * f.open)} 1)"><path d="${petal(len)}" fill="url(#p${f.tone})"/>`;
    if (f.open > 0.6 && f.r > 4.6) {
      s += `<g stroke="${tone.throat}" stroke-width="${n(len * 0.022)}" opacity="0.3" fill="none"><path d="M0 ${n(-len * 0.08)} L0 ${n(-len * 0.72)}"/>`;
      for (const k of [-1, 1]) {
        s += `<path d="M0 ${n(-len * 0.1)} Q${n(k * len * 0.2)} ${n(-len * 0.42)} ${n(k * len * 0.24)} ${n(-len * 0.66)}"/>`;
      }
      s += "</g>";
    }
    s += "</g>";
  }
  if (f.open > 0.6) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + f.rot;
      const x = n(Math.cos(a) * f.r * 0.42);
      const y = n(Math.sin(a) * f.r * 0.42);
      s += `<line x2="${x}" y2="${y}" stroke="#e8c79a" stroke-width="${n(Math.max(0.3, f.r * 0.07))}" opacity="0.85"/><circle cx="${x}" cy="${y}" r="${n(Math.max(0.35, f.r * 0.1))}" fill="#c98f63" opacity="0.8"/>`;
    }
    s += `<circle r="${n(f.r * 0.14)}" fill="${tone.throat}" opacity="0.75"/>`;
  } else {
    s += `<circle r="${n(f.r * 0.3)}" fill="#9a8b6e" opacity="0.6"/>`;
  }
  return s + "</g>";
}

const flowers = (list, w, o) =>
  list
    .map((f) => `<path d="${f.stalk}" stroke="#8a7a6d" stroke-width="${w}" opacity="${o}" fill="none"/>${blossom(f)}`)
    .join("");

const wrap = (inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${WIDTH * 0.75}" viewBox="-14 -34 200 150" fill="none"><defs>${TONES.map(
    (t, i) =>
      `<radialGradient id="p${i}" cx="50%" cy="100%" r="118%"><stop offset="0%" stop-color="${t.throat}"/><stop offset="34%" stop-color="${t.petal}"/><stop offset="100%" stop-color="${t.edge}"/></radialGradient>`,
  ).join("")}<linearGradient id="bark" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0%" stop-color="#9c8b7b"/><stop offset="48%" stop-color="#7d6d60"/><stop offset="100%" stop-color="#5d5047"/></linearGradient></defs>${inner}</svg>`;

mkdirSync("public/branch", { recursive: true });
for (const [corner, seed] of Object.entries(SEEDS)) {
  const g = growBranch(seed);
  const wood = g.limbs
    .map(
      (l) =>
        `<path d="${l.d}" fill="url(#bark)" opacity="${l.order === 0 ? 0.95 : 0.88}"/>` +
        (l.highlight ? `<path d="${l.highlight}" stroke="#b9a894" stroke-width="0.6" opacity="0.5" stroke-linecap="round"/>` : ""),
    )
    .join("");
  const far = `<g opacity="0.62">${flowers(g.flowers.filter((f) => !f.front), 0.7, 0.5)}</g>${wood}`;
  const near = flowers(g.flowers.filter((f) => f.front), 0.8, 0.62);
  for (const [name, inner] of [["far", far], ["near", near]]) {
    const out = `public/branch/${corner}-${name}.webp`;
    await sharp(Buffer.from(wrap(inner))).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toFile(out);
    console.log(out, (statSync(out).size / 1024).toFixed(0) + " KB");
  }
}
