/**
 * The song under the film: that it is there, is that song, begins with the
 * picture, comes and goes softly and is nowhere too loud.
 *
 * Part of `npm run test:film`. Needs ffmpeg and ffprobe.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { DESKTOP, ROOT, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";

const run = promisify(execFile);
const LOOK = process.env.TEST_LOOK;
const big = { maxBuffer: 1 << 28, encoding: "buffer" };
const SECONDS = 36.5, RATE = 8000;

let site, chrome, dir;
before(async () => {
  dir = LOOK ?? mkdtempSync(path.join(tmpdir(), "lovique-song-"));
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
});
after(async () => {
  await chrome?.close();
  await site?.close();
  if (!LOOK && dir) rmSync(dir, { recursive: true, force: true });
});

/** Both sides, one after the other in turn. To make one of two, ffmpeg adds them up, and that is louder than either. */
const both = async (file, rate = RATE) => {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "2", "-ar", String(rate), "-f", "f32le", "-"], big);
  return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~3)));
};
const samples = async (file) => {
  const x = await both(file);
  return Float32Array.from({ length: x.length >> 1 }, (_, i) => (x[2 * i] + x[2 * i + 1]) / 2);
};
const loud = (x, from, to) => Math.sqrt(x.slice(from * RATE, to * RATE).reduce((s, v) => s + v * v, 0) / ((to - from) * RATE));

/** Every one of the site's own, since each is offered. The first is also tried without. */
for (const [id, name] of [["first-rain", "First Rain"], ["moonlight-folded", "Moonlight, Folded"], ["the-long-way-to-you", "The Long Way to You"]]) test(`with ${name} in it`, async (t) => {
  const ctx = await chrome.newContext({ ...DESKTOP, acceptDownloads: true });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  const wrong = [];
  page.on("pageerror", (e) => wrong.push(e.message));
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    window.__ears = [];
    window.AudioContext = class extends Real { constructor(...a) { super(...a); window.__ears.push(this); } };
  });
  await wrap(page, site.base, await uniquePhoto(chrome, 7));
  await page.getByRole("switch", { name: "A Song for the Two of You" }).click();
  await page.getByRole("button", { name: "Choose a love song" }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "Use this song" }).click();

  // Left out: nothing that could make a sound is so much as opened.
  const include = page.getByLabel(/Include the soundtrack/);
  if (id === "first-rain") {
    await include.uncheck();
    await page.getByRole("button", { name: "Download video" }).click();
    await page.getByText(/[1-9]%/).waitFor({ timeout: 20_000 });
    assert.equal(await page.evaluate(() => window.__ears.length), 0);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await include.check();
  }
  const downloading = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: "Download video" }).click();
  const file = path.join(dir, `${id}.mp4`);
  await (await downloading).saveAs(file);
  assert.deepEqual(wrong, []);
  await page.waitForFunction(() => window.__ears.every((c) => c.state === "closed"));

  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,duration,width,height:format=duration", "-of", "json", file]);
  const { streams, format } = JSON.parse(stdout);
  const kinds = streams.map((s) => `${s.codec_type} ${s.codec_name}`).sort();
  t.diagnostic(`${kinds.join(", ")}, ${format.duration} s`);
  assert.equal(streams.length, 2);
  assert.match(kinds[0], /^audio (aac|opus)$/);
  assert.equal(kinds[1], "video h264");
  assert.ok(Math.abs(format.duration - SECONDS) < 0.8, `lasts ${format.duration}`);

  const [film, song] = await Promise.all([samples(file), samples(path.join(ROOT, `public/music/${id}.m4a`))]);
  const peak = (await both(file, 48_000)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak < 0.95 && peak > 0.1, `the loudest of it is ${peak}`);
  assert.ok(loud(film, SECONDS - 0.4, SECONDS - 0.1) < loud(film, 25, 33) * 0.35, "it has gone by the end");

  // Which song, and how far from where it should be.
  const from = 6 * RATE, long = 8 * RATE;
  let best = { score: -1, lag: 0 };
  for (let lag = -0.5 * RATE; lag <= 0.5 * RATE; lag += 2) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < long; i += 5) {
      const a = film[from + i + lag], b = song[from + i];
      ab += a * b; aa += a * a; bb += b * b;
    }
    const score = ab / Math.sqrt(aa * bb);
    if (score > best.score) best = { score, lag };
  }
  // The recorder may hold the first frame a moment while it gets going. What
  // counts is that the song comes in as the picture begins to move.
  const { stdout: when } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-read_intervals", "%+3", "-show_entries", "packet=pts_time", "-of", "csv=p=0", file]);
  const moves = when.split(/\s+/).filter(Boolean).map(parseFloat).sort((a, b) => a - b)[1];
  assert.ok(moves < 0.7, `the first frame is held for ${moves} s`);
  const out = best.lag / RATE - moves;
  t.diagnostic(`peak ${peak.toFixed(2)}, alike ${best.score.toFixed(3)}, ${(out * 1000).toFixed(0)} ms from the picture, which moves at ${moves} s`);
  assert.ok(best.score > 0.9, `only ${best.score} alike`);
  assert.ok(Math.abs(out) < 0.1, `${out} s out`);
});

test("a file of the sender's own is never in it, whatever they say about it", async (t) => {
  const ctx = await chrome.newContext({ ...DESKTOP, acceptDownloads: true });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    window.__ears = [];
    window.AudioContext = class extends Real { constructor(...a) { super(...a); window.__ears.push(this); } };
  });
  await wrap(page, site.base, await uniquePhoto(chrome, 8));
  await page.getByRole("switch", { name: "A Song for the Two of You" }).click();
  await page.getByRole("button", { name: "Choose a love song" }).click();
  await page.locator('dialog input[type="file"]').setInputFiles(path.join(ROOT, "tests/audio/tagged.mp3"));
  await page.getByLabel(/I made this recording/).check();
  await page.getByRole("button", { name: "Use this song" }).click();
  assert.equal(await page.getByLabel(/Include the soundtrack/).count(), 0, "it is not offered");
  await page.getByText(/The video will be silent/).waitFor();
  const downloading = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: "Download video" }).click();
  const file = path.join(dir, "own.mp4");
  await (await downloading).saveAs(file);
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file]);
  assert.equal(String(stdout).trim(), "video");
  assert.equal(await page.evaluate(() => window.__ears.length), 0);
});
