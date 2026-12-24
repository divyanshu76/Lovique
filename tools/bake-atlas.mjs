/**
 * Rasterises the words once, for everybody.
 *
 *   node tools/bake-atlas.mjs            (needs Chrome; set CHROME to its path)
 *
 * The atlas is the same on every device — same phrases, same fonts, all of them
 * served from here — and building it was the slowest thing the page did, by a
 * long way, on the phones least able to afford it. So it is built here, by the
 * very same code (buildAtlas in atlas.ts) in a real browser, because only a
 * browser's text engine can shape Devanagari, Arabic and the rest. The page is
 * then sent two greyscale pictures and a list of where each word is.
 *
 * Run it again whenever a phrase, a font or the atlas geometry changes.
 * `npm test` says so if somebody forgets.
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const CHROME =
  process.env.CHROME ??
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);
if (!CHROME) throw new Error("Chrome was not found. Set CHROME to where it is.");

const PAGE = `<!doctype html><link rel="stylesheet" href="/fonts/fonts.css"><script type="module">
import { preloadPortraitFonts } from "/src/lib/language-library/font-support.ts";
import { buildAtlas } from "/src/lib/typography-engine/atlas.ts";
try {
  await preloadPortraitFonts();
  const { sharp, glow, ...rest } = await buildAtlas();
  await fetch("/out/sharp", { method: "POST", body: sharp });
  await fetch("/out/glow", { method: "POST", body: glow });
  await fetch("/out/done", { method: "POST", body: JSON.stringify(rest) });
} catch (err) {
  await fetch("/out/failed", { method: "POST", body: String(err && err.stack || err) });
}
</script>`;

const profile = mkdtempSync(path.join(tmpdir(), "bake-atlas-"));
const got = {};
let chrome;

const result = await new Promise((resolve, reject) => {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x").pathname;
    if (url.startsWith("/out/")) {
      const parts = [];
      req.on("data", (d) => parts.push(d));
      req.on("end", () => {
        res.end();
        const body = Buffer.concat(parts);
        const name = url.slice(5);
        if (name === "failed") reject(new Error(body.toString()));
        else if (name === "done") resolve(JSON.parse(body.toString()));
        else got[name] = body;
        if (name === "failed" || name === "done") {
          server.close();
          server.closeAllConnections();
        }
      });
      return;
    }
    if (url === "/") return res.setHeader("content-type", "text/html").end(PAGE);
    // The atlas module imports the very list being made. Any will do.
    if (url.endsWith(".json")) return res.setHeader("content-type", "application/json").end("{}");
    if (url.startsWith("/src/")) {
      const file = [url, `${url}.ts`].map((u) => `.${u}`).find((f) => existsSync(f) && statSync(f).isFile());
      if (!file) return res.writeHead(404).end();
      res.setHeader("content-type", "text/javascript");
      return res.end(stripTypeScriptTypes(readFileSync(file, "utf8")));
    }
    const file = `public${url}`;
    if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
    if (url.endsWith(".css")) res.setHeader("content-type", "text/css");
    res.end(readFileSync(file));
  });
  server.listen(0, "127.0.0.1", () => {
    chrome = spawn(CHROME, [
      "--headless=new",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      `http://127.0.0.1:${server.address().port}/`,
    ]);
    chrome.on("error", reject);
  });
  setTimeout(() => reject(new Error("The browser never finished.")), 60_000).unref();
}).finally(() => chrome?.kill());

if (result.dropped.length) throw new Error(`No glyphs for: ${result.dropped.join(", ")}`);

// Only as tall as the words need. An empty half of a texture still has to be
// decoded, uploaded and kept in a phone's memory.
const rows = Math.round(Math.max(...result.words.map((w) => w.u[3])) * result.h);
const shrink = result.h / rows;
for (const w of result.words) {
  w.u[1] *= shrink;
  w.u[3] *= shrink;
}

mkdirSync("public/atlas", { recursive: true });
const hash = createHash("sha256");
for (const [name, w, h] of [["sharp", result.w, rows], ["glow", result.gw, rows / 4]]) {
  const file = `public/atlas/${name}.webp`;
  await sharp(got[name].subarray(0, w * h), { raw: { width: w, height: h, channels: 1 } })
    .webp(name === "sharp" ? { quality: 82, effort: 6 } : { quality: 90, effort: 6 })
    .toFile(file);
  hash.update(readFileSync(file));
  console.log(file, `${w}x${h}`, `${Math.round(statSync(file).size / 1024)} KB`);
}
const round = (v) => +v.toFixed(7);
writeFileSync(
  "src/lib/typography-engine/atlas-words.json",
  JSON.stringify({
    // Changes with the pictures, so a browser never pairs old with new.
    v: hash.digest("hex").slice(0, 10),
    w: result.w, h: rows, gw: result.gw, gh: rows / 4, kept: result.kept,
    edges: result.edges.map(round),
    words: result.words.map((w) => [w.lang, w.text, w.script, w.u.map(round), w.w]),
  }).replaceAll('],["', '],\n["') + "\n",
);
console.log(`${result.words.length} phrases in ${result.kept} languages, ${rows} rows of pixels`);
// Chrome takes a moment to let go of its profile.
for (let i = 0; i < 20; i++) {
  try {
    rmSync(profile, { recursive: true, force: true });
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}
