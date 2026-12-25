/** The built site, a stand-in bucket behind it, a clock to turn, and Chrome. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { chromium } from "playwright-core";
import { SONGS, openBucket } from "../bucket.mjs";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (at) => readFileSync(path.join(ROOT, at));

const FOLDER = path.join(ROOT, "production/music/songs");
/** What is written down about each of the eleven, by its id. */
export const KNOWN = Object.fromEntries(readdirSync(FOLDER).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(path.join(FOLDER, f), "utf8"))]));
export const PLAY = ["host", "stream", "commercial"];
/** Ninety seconds of one tone that rises by 30 Hz a second from 300, so that how high it is says where in it one is. */
export const RAMP = read("tests/audio/ramp.mp3");
/** Loud and soft along the way, to have something to look at. */
export const HEIGHTS = Array.from({ length: 600 }, (_, i) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[Math.round(12 + 40 * Math.abs(Math.sin(i / 47)) * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.7))))]).join("");
/** As if leave had been given: that tone in place of the song, and an agreement with nobody. */
export function license(bucket, id, allows = PLAY, more = {}) {
  const from = { status: "licensed", holder: "Test", reference: "T", allows };
  const put = (name, bytes) => void bucket.songs.set(`songs/${id}/${name}`, { type: "x", bytes });
  put("audio.mp3", RAMP);
  put("song.json", Buffer.from(JSON.stringify({
    ...KNOWN[id], isrc: "ZZTST2600001",
    audio: { key: `songs/${id}/audio.mp3`, type: "audio/mpeg", seconds: 90, bytes: RAMP.length, sha256: createHash("sha256").update(RAMP).digest("hex"), heights: HEIGHTS },
    recording: from, composition: [from], synchronization: { status: allows.includes("sync") ? "licensed" : "not licensed" },
    territory: "world", from: "2020-01-01", until: "no end",
    upload: { status: "uploaded", on: "2020-01-01" }, verification: { status: "verified", by: "Test", on: "2020-01-01" },
    ...more,
  })));
}
const freePort = () =>
  new Promise((done) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });

/** Run `next build` first: this starts what was built. */
export async function openSite({ hosting = true } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "lovique-test-"));
  const clock = path.join(dir, "clock");
  const bucket = await openBucket();
  const port = await freePort();
  const r2 = hosting ? "test" : "";
  const server = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: ROOT,
    stdio: ["ignore", "ignore", process.env.TEST_LOUD ? "inherit" : "ignore"],
    env: {
      ...process.env,
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(ROOT, "tests/browser/clock.mjs"))}`,
      TEST_CLOCK: clock,
      R2_ACCOUNT_ID: r2, R2_ACCESS_KEY_ID: r2, R2_SECRET_ACCESS_KEY: r2, R2_BUCKET: r2,
      R2_ENDPOINT: bucket.url,
      // Said even when there are none, or Next would take them from .env.local.
      ...(hosting ? SONGS : Object.fromEntries(Object.keys(SONGS).map((k) => [k, ""]))),
      GIFT_COOKIE_SECRET: "test",
      GIFT_LIFETIME_MINUTES: "",
    },
  });
  const base = `http://localhost:${port}`;
  for (let i = 0; ; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    if (i > 150) throw new Error("the site did not start; has it been built?");
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    base,
    bucket,
    /** Move the server's clock this many minutes on from the real one. */
    later: (minutes) => writeFileSync(clock, String(Math.round(minutes * 60_000))),
    async close() {
      const gone = new Promise((r) => server.once("exit", r));
      server.kill();
      await gone;
      await bucket.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/**
 * @param {string[]} more switches of its own
 * @param {boolean} bars with scrollbars, which it is otherwise told not to have
 */
export const openChrome = (more = [], bars = false) =>
  chromium.launch({
    ...(bars ? { ignoreDefaultArgs: ["--hide-scrollbars"] } : {}),
    channel: "chrome",
    headless: true,
    args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(bars ? [] : ["--hide-scrollbars"]), ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []), ...more],
  });

export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const DESKTOP = { viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 };

/** A picture nobody else has: a face in one colour, with a band under it. */
export async function uniquePhoto(browser, seed = 0) {
  const page = await browser.newPage();
  const url = await page.evaluate((s) => {
    const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 1500 });
    const g = c.getContext("2d");
    const dot = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    g.fillStyle = "#0c0e1e"; g.fillRect(0, 0, 1200, 1500);
    dot(600, 650, 450, `hsl(${45 + s * 97} 90% 62%)`);
    dot(450, 570, 80, "#14141e"); dot(750, 570, 80, "#14141e");
    g.strokeStyle = "#a01e28"; g.lineWidth = 46; g.beginPath(); g.arc(600, 700, 230, 0.35, 2.8); g.stroke();
    g.fillStyle = `hsl(${200 + s * 61} 80% 58%)`; g.fillRect(100, 1220 + s * 70, 1000, 80);
    // Something to look at up close, so that the tour has places to go.
    for (let i = 0; i < 260; i++) { g.fillStyle = `hsl(${(i * 47) % 360} 70% ${30 + ((i * 13) % 50)}%)`; g.fillRect((i * 173) % 1200, 60 + ((i * 97) % 220), 18, 26); }
    return c.toDataURL("image/png");
  }, seed);
  await page.close();
  return { name: "mine.png", mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") };
}

/** From the front page to the wrapping table, with this photograph. */
export async function wrap(page, base, photo, { colour = false, framing, live } = {}) {
  await page.goto(base);
  await page.locator("input[type=file]").first().setInputFiles(photo);
  await page.getByRole("button", { name: "Use this photo" }).click();
  if (colour) await page.getByRole("button", { name: /^Full colour/ }).click();
  if (framing) await page.getByRole("button", { name: framing }).click();
  if (live) await live();
  await page.getByRole("button", { name: /Wrap it as a gift/ }).click();
  await page.getByLabel("Who it is for").fill("Mira");
  await page.getByLabel("Who it is from").fill("Dev");
}

/**
 * How alike two pictures are: 1 the same, 0 nothing to do with each other.
 *
 * Both are brought down to a size where one letter does not matter and what the
 * picture shows does, and then correlated. `part` is the piece to look at, as
 * fractions of the width and height.
 */
export async function likeness(page, a, b, part = [0, 0, 1, 1]) {
  return page.evaluate(
    async ([one, two, [x, y, w, h]]) => {
      const W = 96, H = 120;
      const read = async (data) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const c = new OffscreenCanvas(W, H);
        const g = c.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingQuality = "high";
        g.drawImage(img, x * img.width, y * img.height, w * img.width, h * img.height, 0, 0, W, H);
        const px = g.getImageData(0, 0, W, H).data;
        const v = new Float64Array(W * H * 3);
        for (let i = 0, k = 0; i < px.length; i++) if (i % 4 !== 3) v[k++] = px[i];
        const mean = v.reduce((s, n) => s + n, 0) / v.length;
        return v.map((n) => n - mean);
      };
      const [p, q] = [await read(one), await read(two)];
      let pq = 0, pp = 0, qq = 0;
      for (let i = 0; i < p.length; i++) { pq += p[i] * q[i]; pp += p[i] ** 2; qq += q[i] ** 2; }
      return pq / Math.sqrt(pp * qq || 1);
    },
    [a.toString("base64"), b.toString("base64"), part],
  );
}
