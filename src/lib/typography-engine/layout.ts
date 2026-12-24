/**
 * Where every word sits.
 *
 * The portrait lives in its own coordinate system — y always runs from -0.5 to
 * +0.5 and x spans the chosen framing's aspect, so a 4:5 picture is 0.8 wide
 * and a 4:3 one is 1.33 wide — and the camera looks at a window onto it. Working
 * in world units rather than pixels means the layout is computed once and stays
 * valid at any zoom, on any screen, which is what makes the magnifier and the
 * opening camera move possible at all.
 *
 * Rows are filled left and right from a random starting offset until they run
 * past the camera's reach, so no row ever begins or ends on a tidy edge. Words
 * are taken from a shuffled bag that is refilled when empty: that way every
 * language appears once before any language appears twice, and the mix stays
 * even across the whole picture.
 */

import type { GlyphAtlas } from "./atlas";
import { TYPE_UNIT, WORD_GAP } from "./atlas";
import { makeRng } from "./rng";

/** Height of one row of words. 1 / 250 — the portrait is 250 rows tall. */
export const ROW_PITCH = 0.004;
/** Floats per word instance: centre+size, atlas rect, three randoms + a flag. */
export const STRIDE = 12;

/** Fixed, so the arrangement never changes when the style or title does. */
const LAYOUT_SEED = 0x5eed10;

export interface PlacedWord {
  x0: number;
  x1: number;
  /** Index into the atlas word list. */
  word: number;
}

export interface Layout {
  /** Instance attributes, ready for the GPU. */
  data: Float32Array;
  /** Number of word instances. */
  count: number;
  /** How many of them fall inside the portrait proper. */
  inside: number;
  /** Words of each row, left to right, for hit-testing under the finger. */
  rows: PlacedWord[][];
  /** World y of the top-most row's centre. */
  top: number;
  pitch: number;
  /** Camera framing for the opening shot: filling the view with the first word. */
  start: { zoom: number; y: number };
}

/**
 * Lay the words out.
 *
 * `reachX` / `reachY` are how far beyond the portrait the camera can see, in
 * world units, so that a wide desktop stage is filled with words rather than
 * with background. `worldW` is the framing's width; it decides only which words
 * count as inside the picture, since the rows run past the edge either way.
 */
export function layoutWords(
  atlas: GlyphAtlas,
  reachX: number,
  reachY: number,
  worldW: number,
): Layout {
  const rng = makeRng(LAYOUT_SEED);
  const scale = ROW_PITCH / TYPE_UNIT; // atlas pixels → world units
  const quadH = (atlas.words.length ? 128 : 0) * scale; // atlas cell height
  const gap = WORD_GAP * ROW_PITCH;

  const extra = Math.ceil(Math.max(0, reachY - 0.5) / ROW_PITCH);
  const rowCount = 250 + 2 * extra;
  const top = 0.5 + extra * ROW_PITCH;
  const openerRow = extra + 125;

  // Shuffled bag, refilled on exhaustion.
  let bag: number[] = [];
  const nextWord = () => {
    if (!bag.length) {
      bag = atlas.words.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop()!;
  };

  const data: number[] = [];
  const rows: PlacedWord[][] = [];
  let inside = 0;

  /** Place one word with its left edge at `left`; returns its advance. */
  const place = (
    row: PlacedWord[],
    index: number,
    left: number,
    y: number,
    opener = false,
  ) => {
    const word = atlas.words[index];
    const w = (word.w - 80) * scale; // drop the transparent padding
    const cx = left + w / 2;
    data.push(
      cx,
      y,
      word.w * scale,
      quadH,
      word.u[0],
      word.u[1],
      word.u[2],
      word.u[3],
      rng(),
      rng(),
      rng(),
      // The opener carries the x where its last character ends, so the
      // typewriter knows where to put the caret. Every other word gets 0.
      opener ? atlas.edges[atlas.edges.length - 1] : 0,
    );
    if (Math.abs(cx) < worldW / 2 && Math.abs(y) < 0.5) inside++;
    row.push({ x0: left, x1: left + w, word: index });
    return w;
  };

  const openerW = (atlas.words[0].w - 80) * scale;

  for (let r = 0; r < rowCount; r++) {
    const y = top - (r + 0.5) * ROW_PITCH;
    const row: PlacedWord[] = [];
    const isOpenerRow = r === openerRow;

    // The opening word sits dead centre on its row; every other row starts at a
    // small random offset so the left edge of the picture is never a straight line.
    let right: number;
    let left: number;
    if (isOpenerRow) {
      place(row, 0, -openerW / 2, y, true);
      right = openerW / 2 + gap;
      left = -openerW / 2 - gap;
    } else {
      right = rng() * 0.04;
      left = right - gap;
    }

    for (let x = right; x < reachX; ) x += place(row, nextWord(), x, y) + gap;
    for (let x = left; x > -reachX; ) {
      const index = nextWord();
      x -= (atlas.words[index].w - 80) * scale;
      place(row, index, x, y);
      x -= gap;
    }

    row.sort((a, b) => a.x0 - b.x0);
    rows.push(row);
  }

  return {
    data: new Float32Array(data),
    count: data.length / STRIDE,
    inside,
    rows,
    top,
    pitch: ROW_PITCH,
    start: {
      // Zoom so the opening word spans 60% of the view.
      zoom: 0.6 / openerW,
      y: top - (openerRow + 0.5) * ROW_PITCH,
    },
  };
}

/** The word nearest a point, for the magnifier chip. */
export function wordAt(layout: Layout, atlas: GlyphAtlas, x: number, y: number) {
  const index = Math.floor((layout.top - y) / layout.pitch);
  const row = layout.rows[index];
  if (!row || !row.length) return null;
  let best = row[0];
  let bestD = Infinity;
  for (const w of row) {
    const d = Math.abs((w.x0 + w.x1) / 2 - x);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return atlas.words[best.word];
}
