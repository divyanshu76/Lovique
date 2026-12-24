/**
 * Getting the fonts into memory before anything is measured.
 *
 * The glyph atlas is rasterised once, at startup, and whatever the browser has
 * loaded at that moment is what the portrait is made of for the rest of the
 * session. If a web font is still in flight, `measureText` quietly answers with
 * the fallback's metrics and the word is drawn in the wrong face at the wrong
 * width — and because the atlas is never rebuilt, it stays wrong.
 *
 * So this is awaited before the renderer is constructed. It is not an
 * optimisation; it is a correctness requirement.
 */

import { ALL_SCRIPTS, LANGUAGES } from "./languages";
import { SCRIPT_FONT } from "./font-manifest";

/** The weight the atlas rasterises at. Nothing else needs preloading. */
const ATLAS_WEIGHT = 700;

export async function preloadPortraitFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;

  const jobs = ALL_SCRIPTS.map((script) => {
    // Ask for exactly the characters this script's phrases use, so a browser
    // that supports unicode-range subsetting fetches only what we need.
    const text = LANGUAGES.filter((l) => l.script === script)
      .flatMap((l) => l.phrases)
      .join("");
    return document.fonts
      .load(`${ATLAS_WEIGHT} 16px ${SCRIPT_FONT[script]}`, text)
      .catch(() => undefined);
  });

  await Promise.all(jobs);
  // `load` resolves per face; `ready` waits for the document's whole font set,
  // which also covers the interface faces the captions are set in.
  await document.fonts.ready;
}
