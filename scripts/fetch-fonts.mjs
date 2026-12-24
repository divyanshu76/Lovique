/**
 * Downloads the exact font subsets the project needs into public/fonts, and writes
 * public/fonts/fonts.css plus src/lib/language-library/font-manifest.ts.
 *
 * Two kinds of fetch happen here:
 *
 *  1. Portrait fonts. The typography engine only ever draws phrases that exist in
 *     languages.ts, so we ask Google Fonts for a subset containing exactly those
 *     characters (`&text=`). A whole CJK family is many megabytes; the handful of
 *     characters we actually use is a couple of kilobytes.
 *
 *  2. UI fonts. Those need full Latin coverage, so we take the normal css2 response
 *     and keep the latin / latin-ext subsets.
 *
 * Run once with `node scripts/fetch-fonts.mjs`. The downloaded files are committed
 * with the project, so the running app never talks to a font CDN.
 */

import { writeFile, mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FONT_DIR = path.join(ROOT, "public", "fonts");

// A modern desktop Chrome UA makes Google Fonts serve woff2.
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** script id -> Google family that can shape it. */
const SCRIPT_FAMILY = {
  latin: "Noto Serif",
  cyrillic: "Noto Serif",
  greek: "Noto Serif",
  devanagari: "Noto Serif Devanagari",
  bengali: "Noto Serif Bengali",
  gurmukhi: "Noto Serif Gurmukhi",
  gujarati: "Noto Serif Gujarati",
  oriya: "Noto Sans Oriya",
  tamil: "Noto Serif Tamil",
  telugu: "Noto Serif Telugu",
  kannada: "Noto Serif Kannada",
  malayalam: "Noto Serif Malayalam",
  sinhala: "Noto Serif Sinhala",
  arabic: "Noto Naskh Arabic",
  hebrew: "Noto Serif Hebrew",
  thai: "Noto Serif Thai",
  lao: "Noto Serif Lao",
  khmer: "Noto Serif Khmer",
  myanmar: "Noto Serif Myanmar",
  georgian: "Noto Serif Georgian",
  armenian: "Noto Serif Armenian",
  ethiopic: "Noto Serif Ethiopic",
  han: "Noto Serif SC",
  kana: "Noto Serif JP",
  hangul: "Noto Serif KR",
};

/** Families that must not be text-subset: the UI types arbitrary words. */
const UI_FONTS = [
  // The wordmark. A rounded geometric sans: soft-cornered without being
  // childish, which is the line a gifting brand has to walk. Its round O and Q
  // are the reason it was chosen over the other rounded faces.
  // The headings. A mincho — a Japanese serif — whose Latin was drawn to sit
  // beside Japanese type, which is exactly the register this page wants.
  { family: "Shippori Mincho", axis: "wght@400;500;600;700", slug: "mincho" },
  // Body copy.
  { family: "Nunito", axis: "wght@400;600;700;800", slug: "nunito" },
  // The italic serif the captions over the picture are set in. Georgia is the
  // intent; this is the fallback for machines that do not have it.
  { family: "Noto Serif", axis: "ital,wght@1,400", slug: "caption" },
];

async function getCss(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

async function download(url, dest) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buf);
  return buf.length;
}

/** Pull the language table out of the TypeScript source without compiling it. */
async function loadLanguages() {
  const src = await readFile(
    path.join(ROOT, "src", "lib", "language-library", "languages.ts"),
    "utf8",
  );
  const start = src.indexOf("export const LANGUAGES");
  // Skip past the `: Language[]` type annotation to the real array literal.
  const arrStart = src.indexOf("[", src.indexOf("=", start));
  // Walk to the matching close bracket, skipping bracket characters inside strings.
  let depth = 0;
  let quote = null;
  let end = -1;
  for (let i = arrStart; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const body = src.slice(arrStart, end + 1);
  // The literal is plain data; turn the bare keys into JSON-ish and evaluate it.
  const json = body
    .replace(/\/\/[^\n]*/g, "")
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(json.replace(/"([^"]*)"/g, (m) => m));
}

function uniqueChars(strings) {
  const set = new Set();
  for (const s of strings) for (const ch of s) if (ch !== " ") set.add(ch);
  return Array.from(set).join("");
}

async function main() {
  await mkdir(FONT_DIR, { recursive: true });

  const languages = await loadLanguages();

  // Group the characters that each script actually needs.
  const charsByScript = new Map();
  for (const lang of languages) {
    const prev = charsByScript.get(lang.script) ?? [];
    charsByScript.set(lang.script, prev.concat(lang.phrases));
  }

  const cssChunks = [];
  const manifest = [];
  let total = 0;

  for (const [script, phrases] of charsByScript) {
    const family = SCRIPT_FAMILY[script];
    if (!family) {
      console.warn(`! no family mapped for script ${script}`);
      continue;
    }
    // Latin also needs the punctuation and digits the UI may draw into the mosaic.
    const extra = script === "latin" ? "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,'!?-" : "";
    const text = uniqueChars(phrases) + extra;
    const famParam = family.replace(/ /g, "+");
    const url = `https://fonts.googleapis.com/css2?family=${famParam}:wght@400;600&text=${encodeURIComponent(text)}&display=swap`;

    let css;
    try {
      css = await getCss(url);
    } catch (err) {
      console.warn(`! ${script} (${family}): ${err.message}`);
      continue;
    }

    const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
    let i = 0;
    for (const face of faces) {
      const srcMatch = face.match(/url\((https:[^)]+)\)/);
      const weightMatch = face.match(/font-weight:\s*([^;]+);/);
      if (!srcMatch) continue;
      const weight = (weightMatch?.[1] ?? "400").trim();
      const file = `${script}-${weight}${i ? `-${i}` : ""}.woff2`;
      const bytes = await download(srcMatch[1], path.join(FONT_DIR, file));
      total += bytes;
      cssChunks.push(
        `@font-face{font-family:'GT ${script}';font-style:normal;font-weight:${weight};font-display:block;src:url('/fonts/${file}') format('woff2');}`,
      );
      console.log(`  ${script.padEnd(12)} ${family.padEnd(24)} w${weight} ${(bytes / 1024).toFixed(1)}kB`);
      i++;
    }
    manifest.push({ script, family, cssFamily: `GT ${script}` });
  }

  // --- UI faces, full Latin coverage ---------------------------------------
  for (const { family, axis, slug } of UI_FONTS) {
    const famParam = family.replace(/ /g, "+");
    const css = await getCss(
      `https://fonts.googleapis.com/css2?family=${famParam}:${axis}&display=swap`,
    );
    const blocks = [...css.matchAll(/\/\*\s*([a-z0-9-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)];
    let n = 0;
    for (const [, subset, face] of blocks) {
      if (subset !== "latin" && subset !== "latin-ext") continue;
      const srcMatch = face.match(/url\((https:[^)]+)\)/);
      if (!srcMatch) continue;
      const weight = (face.match(/font-weight:\s*([^;]+);/)?.[1] ?? "400").trim();
      const style = (face.match(/font-style:\s*([^;]+);/)?.[1] ?? "normal").trim();
      const range = face.match(/unicode-range:\s*([^;]+);/)?.[1]?.trim();
      const file = `${slug}-${subset}-${style}-${weight.replace(/\s+/g, "_")}-${n++}.woff2`;
      const bytes = await download(srcMatch[1], path.join(FONT_DIR, file));
      total += bytes;
      cssChunks.push(
        `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url('/fonts/${file}') format('woff2');${range ? `unicode-range:${range};` : ""}}`,
      );
      console.log(`  ${slug.padEnd(12)} ${subset.padEnd(24)} ${style} w${weight} ${(bytes / 1024).toFixed(1)}kB`);
    }
  }

  await writeFile(path.join(FONT_DIR, "fonts.css"), cssChunks.join("\n") + "\n", "utf8");

  const ts = `/* Generated by scripts/fetch-fonts.mjs — do not edit by hand. */
import type { ScriptId } from "./languages";

/** The self-hosted family that can shape each script, with system fallbacks. */
export const SCRIPT_FONT: Record<ScriptId, string> = {
${manifest
  .map(({ script, cssFamily }) => `  ${script}: ${JSON.stringify(`'${cssFamily}', ${systemFallback(script)}`)},`)
  .join("\n")}
};
`;
  await writeFile(
    path.join(ROOT, "src", "lib", "language-library", "font-manifest.ts"),
    ts,
    "utf8",
  );

  console.log(`\nTotal downloaded: ${(total / 1024).toFixed(0)} kB across ${cssChunks.length} files.`);
}

/** System families worth trying if the self-hosted subset somehow fails to load. */
function systemFallback(script) {
  const map = {
    latin: "Georgia, 'Times New Roman', serif",
    cyrillic: "Georgia, serif",
    greek: "Georgia, serif",
    devanagari: "'Nirmala UI', 'Noto Sans Devanagari', 'Kohinoor Devanagari', serif",
    bengali: "'Nirmala UI', 'Noto Sans Bengali', 'Kohinoor Bangla', serif",
    gurmukhi: "'Nirmala UI', 'Noto Sans Gurmukhi', 'Gurmukhi MN', serif",
    gujarati: "'Nirmala UI', 'Noto Sans Gujarati', 'Gujarati MT', serif",
    oriya: "'Nirmala UI', 'Noto Sans Oriya', 'Oriya MN', serif",
    tamil: "'Nirmala UI', 'Noto Sans Tamil', 'Tamil MN', serif",
    telugu: "'Nirmala UI', 'Noto Sans Telugu', 'Telugu MN', serif",
    kannada: "'Nirmala UI', 'Noto Sans Kannada', 'Kannada MN', serif",
    malayalam: "'Nirmala UI', 'Noto Sans Malayalam', 'Malayalam MN', serif",
    sinhala: "'Nirmala UI', 'Noto Sans Sinhala', 'Sinhala MN', serif",
    arabic: "'Segoe UI', 'Noto Naskh Arabic', 'Geeza Pro', serif",
    hebrew: "'Segoe UI', 'Noto Sans Hebrew', 'Arial Hebrew', serif",
    thai: "'Leelawadee UI', 'Noto Sans Thai', 'Thonburi', serif",
    lao: "'Leelawadee UI', 'Noto Sans Lao', serif",
    khmer: "'Leelawadee UI', 'Noto Sans Khmer', 'Khmer MN', serif",
    myanmar: "'Myanmar Text', 'Noto Sans Myanmar', serif",
    georgian: "'Segoe UI', 'Noto Sans Georgian', serif",
    armenian: "'Segoe UI', 'Noto Sans Armenian', serif",
    ethiopic: "'Ebrima', 'Noto Sans Ethiopic', serif",
    han: "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', serif",
    kana: "'Yu Gothic', 'Hiragino Sans', 'Noto Sans JP', serif",
    hangul: "'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', serif",
  };
  return map[script] ?? "serif";
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
