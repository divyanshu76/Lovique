/**
 * A small deterministic PRNG.
 *
 * Determinism matters here for a visible reason: the word layout must not change
 * when the user edits the title or flips between Warm ivory and Full colour. Both
 * of those re-run the renderer, and a non-seeded shuffle would make every word
 * jump to a new place — the preview would appear to flicker. With a fixed seed
 * derived from the photo and the canvas size, only the colours change.
 */

/** mulberry32 — fast, good enough distribution, 32-bit state. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash of a string, for turning an image fingerprint into a seed. */
