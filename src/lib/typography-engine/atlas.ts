/**
 * The glyph atlas.
 *
 * Every phrase is rasterised *once, as a whole word*, into one big alpha texture.
 * Drawing whole words rather than individual glyphs is what lets the portrait
 * carry Devanagari, Arabic, Tamil and the rest: the browser's own text engine
 * does the shaping (ligatures, reordering, joining) while it paints into the
 * atlas, and the GPU afterwards only ever moves finished pictures of words
 * around. A per-glyph atlas would have to re-implement shaping, and would get
 * it wrong.
 *
 * Two textures come out of this:
 *   - `sharp`, the word at full size, used for the letterforms themselves;
 *   - `glow`, the same words at quarter size blurred twice, used for the soft
 *     halo that makes small text read as light rather than as dirt.
 *
 * Both are single-channel (alpha only). Colour is decided per word, on the GPU,
 * from the photograph.
 */

import { LANGUAGES, type Language, type ScriptId } from "../language-library/languages";
import { SCRIPT_FONT } from "../language-library/font-manifest";
import { preloadPortraitFonts } from "../language-library/font-support";
import { pacer } from "../render/yield";
import baked from "./atlas-words.json" with { type: "json" };

/** Atlas geometry. Chosen so ~200 phrases fit with room to spare. */
export const ATLAS_W = 2048;
export const ATLAS_H = 4096;
/** Each word gets a 128px-tall strip; the baseline sits 65% of the way down. */
const CELL = 128;
const BASELINE = CELL * 0.65;
/** The size words are rasterised at. Big enough to stay sharp when magnified. */
const FONT_PX = 74;
/**
 * The reference height of the type, in atlas pixels. One row of the portrait is
 * exactly this tall, so rows are set solid — ascenders and descenders of
 * neighbouring rows interleave, which is what makes the mosaic read as a
 * continuous tone rather than as stripes.
 */
export const TYPE_UNIT = FONT_PX * 0.98;
/** Space between words, as a fraction of TYPE_UNIT. */
export const WORD_GAP = 0.32 * FONT_PX / TYPE_UNIT;
/** Transparent margin around each word so the blurred halo cannot bleed. */
const PAD = 80;
/** No single word may be wider than this; longer ones are condensed to fit. */
const MAX_WORD_PX = ATLAS_W - PAD * 2 - 24;

/** Quarter-size companion texture for the halo. */
const GLOW_W = ATLAS_W / 4;
const GLOW_H = ATLAS_H / 4;

export interface AtlasWord {
  /** Language name, shown in the magnifier chip. */
  lang: string;
  text: string;
  script: ScriptId;
  /** Atlas rect, normalised: [u0, v0, u1, v1]. */
  u: [number, number, number, number];
  /** Advance in atlas pixels, including PAD. */
  w: number;
}

export interface GlyphAtlas {
  /** Coverage, one channel. A picture when fetched, bytes when made here. */
  sharp: Blob | Uint8Array;
  glow: Blob | Uint8Array;
  w: number;
  h: number;
  gw: number;
  gh: number;
  words: AtlasWord[];
  /**
   * Normalised x of each cut point inside the first word, so the opening
   * typewriter can reveal it one character at a time.
   */
  edges: number[];
  /** Languages whose script had no usable font on this device. */
  dropped: string[];
  /** Languages that made it in. */
  kept: number;
}

/**
 * Pull the alpha channel out of a canvas as a single-channel array.
 *
 * In bands. Read whole, the sharp atlas is thirty-two megabytes in one call,
 * which on a phone is a third of a second in which nothing else can happen.
 */
async function alphaOf(
  canvas: HTMLCanvasElement,
  rest: () => Promise<void>,
): Promise<Uint8Array> {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext("2d")!;
  const out = new Uint8Array(w * h);
  const BAND = 128;
  for (let y = 0; y < h; y += BAND) {
    const rows = Math.min(BAND, h - y);
    const data = ctx.getImageData(0, y, w, rows).data;
    const at = y * w;
    for (let i = 0; i < w * rows; i++) out[at + i] = data[i * 4 + 3];
    await rest();
  }
  return out;
}

/**
 * Does this font stack actually have glyphs for the phrase?
 *
 * Rendering a missing glyph gives you tofu — an identical empty box for every
 * unmapped codepoint. So we draw the phrase's first non-ASCII character, draw an
 * unmappable codepoint in the same cell, and compare the two alpha fields. If
 * they are nearly the same picture, the font has nothing and the language goes.
 * Comparing pictures rather than advance widths catches the case where tofu and
 * the real glyph happen to be the same width.
 */
function renders(ctx: CanvasRenderingContext2D, size: number): (text: string) => boolean {
  const draw = (s: string) => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillText(s, 8, size * 0.7);
    return ctx.getImageData(0, 0, size, size).data;
  };
  // U+10FFFE is permanently unassigned, so every font falls back to tofu for it.
  const tofu = draw("\u{10FFFE}");
  const tofuCopy = new Uint8ClampedArray(tofu);
  return (text: string) => {
    const probe = [...text].find((ch) => ch.trim() && ch.codePointAt(0)! > 0x24f);
    if (!probe) return true; // plain Latin: any serif has it
    const got = draw(probe);
    let ink = 0;
    let diff = 0;
    for (let i = 3; i < got.length; i += 4) {
      ink += got[i];
      diff += Math.abs(got[i] - tofuCopy[i]);
    }
    return ink > 0 && diff > 0.12 * ink;
  };
}

let pending: Promise<GlyphAtlas> | null = null;

/**
 * The atlas, had once per visit.
 *
 * Fetched, normally: it is the same on every device, so it is made ahead of
 * time (tools/bake-atlas.mjs) and arrives as two small pictures. Rasterising it
 * here took a mid-range phone several seconds, which is most of what loading
 * used to be. It still can be made here, and is if the pictures do not come.
 *
 * It is the promise that is kept, not the result, so that two callers who ask
 * at the same moment — the page and the film, say — share one.
 */
export function loadAtlas(): Promise<GlyphAtlas> {
  pending ??= fetchAtlas()
    .catch(async () => {
      await preloadPortraitFonts();
      return buildAtlas();
    })
    .catch((err) => {
      pending = null;
      throw err;
    });
  return pending;
}

async function fetchAtlas(): Promise<GlyphAtlas> {
  const [sharp, glow] = await Promise.all(
    ["sharp", "glow"].map(async (name) => {
      const res = await fetch(`/atlas/${name}.webp?v=${baked.v}`);
      if (!res.ok) throw new Error(`atlas: ${res.status}`);
      return res.blob();
    }),
  );
  return {
    // Kept as they came, a few hundred kilobytes, and opened only for as long
    // as it takes to hand them to the GPU. Unpacked they are forty megabytes.
    sharp,
    glow,
    w: baked.w,
    h: baked.h,
    gw: baked.gw,
    gh: baked.gh,
    kept: baked.kept,
    dropped: [],
    edges: baked.edges,
    words: (baked.words as unknown as [string, string, ScriptId, AtlasWord["u"], number][]).map(
      ([lang, text, script, u, w]) => ({ lang, text, script, u, w }),
    ),
  };
}

/** A mask as something that can be drawn or uploaded. Close it afterwards. */
export function openMask(mask: Blob): Promise<ImageBitmap> {
  return createImageBitmap(mask, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

/**
 * Make it from nothing, in slices of a few milliseconds so that the page stays
 * answerable. This is what tools/bake-atlas.mjs runs.
 */
export async function buildAtlas(): Promise<GlyphAtlas & { sharp: Uint8Array; glow: Uint8Array }> {
  const rest = pacer();

  // --- which languages can this device actually show? ------------------------
  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = probeCanvas.height = 64;
  const probe = probeCanvas.getContext("2d", { willReadFrequently: true })!;
  const dropped: string[] = [];
  const usable: Language[] = [];
  for (const lang of LANGUAGES) {
    probe.font = `700 32px ${SCRIPT_FONT[lang.script]}`;
    if (renders(probe, 64)(lang.phrases[0])) usable.push(lang);
    else dropped.push(lang.name);
    await rest();
  }

  // Every language's primary phrase first, then second phrases, and so on, so
  // that if the atlas fills up it is extra variety we lose, never a language.
  const queue: { lang: Language; text: string }[] = [];
  const deepest = Math.max(...usable.map((l) => l.phrases.length));
  for (let rank = 0; rank < deepest; rank++) {
    for (const lang of usable) {
      if (lang.phrases[rank]) queue.push({ lang, text: lang.phrases[rank] });
    }
  }

  // --- rasterise -------------------------------------------------------------
  const sharpCanvas = document.createElement("canvas");
  sharpCanvas.width = ATLAS_W;
  sharpCanvas.height = ATLAS_H;
  const sharp = sharpCanvas.getContext("2d", { willReadFrequently: true })!;
  sharp.textBaseline = "alphabetic";
  sharp.fillStyle = "#fff";

  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = GLOW_W;
  glowCanvas.height = GLOW_H;
  const glow = glowCanvas.getContext("2d", { willReadFrequently: true })!;
  glow.textBaseline = "alphabetic";
  glow.fillStyle = "#fff";
  // Draw far off-canvas and let the shadow land where we want it: that is how
  // you get a blurred copy without a second compositing pass.
  glow.shadowColor = "#fff";
  glow.shadowOffsetX = 4000;

  const words: AtlasWord[] = [];
  let x = 0;
  let y = 0;

  for (const { lang, text } of queue) {
    const font = `700 ${FONT_PX}px ${SCRIPT_FONT[lang.script]}`;
    sharp.font = font;
    const raw = sharp.measureText(text).width;
    if (raw <= 0) continue;
    // Long phrases are condensed rather than cropped, so nothing is ever cut.
    const squeeze = Math.min(1, MAX_WORD_PX / raw);
    const advance = Math.ceil(raw * squeeze + PAD);

    if (x + advance > ATLAS_W) {
      x = 0;
      y += CELL;
    }
    if (y + CELL > ATLAS_H) break; // atlas full

    const baseline = y + BASELINE;
    sharp.save();
    sharp.translate(x + PAD / 2, baseline);
    sharp.scale(squeeze, squeeze);
    sharp.fillText(text, 0, 0);
    sharp.restore();

    glow.font = `700 ${FONT_PX / 4}px ${SCRIPT_FONT[lang.script]}`;
    for (const blur of [5, 14]) {
      glow.save();
      glow.shadowBlur = blur;
      glow.translate((x + PAD / 2) / 4 - 4000, baseline / 4);
      glow.scale(squeeze, squeeze);
      glow.fillText(text, 0, 0);
      glow.restore();
    }

    words.push({
      lang: lang.name,
      text,
      script: lang.script,
      u: [x / ATLAS_W, y / ATLAS_H, (x + advance) / ATLAS_W, (y + CELL) / ATLAS_H],
      w: advance,
    });
    x += advance;
    await rest();
  }

  // Cut points inside the opening word, for the typewriter.
  const opener = words[0];
  sharp.font = `700 ${FONT_PX}px ${SCRIPT_FONT[LANGUAGES[0].script]}`;
  const full = sharp.measureText(opener.text).width;
  const chars = [...opener.text];
  const edges = chars.map((_, i) =>
    (PAD / 2 + sharp.measureText(chars.slice(0, i).join("")).width) / (PAD + full),
  );
  edges.push((PAD / 2 + full) / (PAD + full));

  const sharpMask = await alphaOf(sharpCanvas, rest);
  const glowMask = await alphaOf(glowCanvas, rest);
  // Thirty-odd megabytes of canvas nobody will look at again. Safari keeps
  // hold of it until the canvas is made small.
  sharpCanvas.width = sharpCanvas.height = 1;
  glowCanvas.width = glowCanvas.height = 1;

  return {
    sharp: sharpMask,
    glow: glowMask,
    w: ATLAS_W,
    h: ATLAS_H,
    gw: GLOW_W,
    gh: GLOW_H,
    words,
    edges,
    dropped,
    kept: usable.length,
  };
}

/** How many characters the opening word has — the typewriter needs the count. */
export function openerLength(atlas: GlyphAtlas): number {
  return atlas.edges.length - 1;
}
