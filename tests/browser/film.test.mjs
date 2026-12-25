/**
 * The film that is saved, held up against the portrait that was watched.
 *
 * Run with `npm run test:film`, after `npm run build`. Needs ffmpeg and ffprobe.
 *
 * The page is played with its clock in the test's hands and stopped at a number
 * of moments to have its picture taken. Then the film is made, in real time and
 * by the page's own button, and every frame in the file is compared with each of
 * those pictures. A film with a camera of its own cannot pass: up close, being a
 * few words out is being somewhere else.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { DESKTOP, PHONE, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";

const run = promisify(execFile);
const LOOK = process.env.TEST_LOOK;
const big = { maxBuffer: 1 << 28 };

/** Seconds into the performance, and what is happening then. */
const MOMENTS = [
  [1.9, "the first letters, typed"],
  [3.6, "more of the opening word"],
  [6.2, "words gathering, the camera drawing back"],
  [8.2, "the picture forming out of words"],
  [12, "the photograph coming up through them"],
  [16.6, "the whole portrait"],
  [19.4, "going in"],
  [21, "close: the first place"],
  [23, "close: on the way"],
  [25, "close: the second place"],
  [27, "close: the third"],
  [29.6, "coming out again"],
  [31.2, "nearly home"],
  [33.5, "the whole of it, held"],
];
const FROM = 1.1; // where in the performance the film comes in
const SECONDS = 36.5;

/** Runs before the page. Does nothing at all until `take` is called. */
function windable() {
  const now = performance.now.bind(performance);
  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window);
  let held = false, at = 0, ahead = 0, id = 1e9, due = new Map();
  const time = () => (held ? at : now() + ahead);
  performance.now = time;
  window.requestAnimationFrame = (cb) => (held ? (due.set(++id, cb), id) : raf((t) => (held ? due.set(++id, cb) : cb(t + ahead))));
  window.cancelAnimationFrame = (n) => (due.delete(n), caf(n));
  window.__clock = {
    take() { at = time(); held = true; },
    async wind(ms) {
      for (let left = ms, i = 0; left > 0.01; left -= 1000 / 30, i++) {
        at += Math.min(left, 1000 / 30);
        const now = due;
        due = new Map();
        for (const cb of now.values()) cb(at);
        if (i % 6 === 5) await new Promise(raf);
      }
      await new Promise(raf);
      await new Promise(raf);
    },
    give() {
      ahead = at - now();
      held = false;
      for (const cb of due.values()) window.requestAnimationFrame(cb);
      due = new Map();
    },
  };
}

// Clear of the round corners and of the hint, which is a control and not the picture.
const W = 72, H = 72;
const SMALL = `crop=iw*0.9:ih*0.8:iw*0.05:ih*0.02,scale=${W}:${H}:flags=area,format=rgb24`;
const SIZE = W * H * 3;
async function prints(file) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-fps_mode", "passthrough", "-vf", SMALL, "-f", "rawvideo", "-"], { ...big, encoding: "buffer" });
  return Array.from({ length: stdout.length / SIZE }, (_, i) => {
    const v = Float32Array.from(stdout.subarray(i * SIZE, (i + 1) * SIZE));
    const mean = v.reduce((s, n) => s + n, 0) / SIZE;
    let sum = 0;
    for (let k = 0; k < SIZE; k++) sum += (v[k] -= mean) ** 2;
    const len = Math.sqrt(sum) || 1;
    return { mean, spread: len / Math.sqrt(SIZE), v: v.map((n) => n / len) };
  });
}
const alike = (a, b) => {
  let s = 0;
  for (let k = 0; k < SIZE; k++) s += a.v[k] * b.v[k];
  return s;
};

// The film has a frame every thirtieth of a second and the page can be stopped
// between two of them. Up close the camera covers a dozen pixels in that time, so
// there the page is caught at three places within the one frame.
const SLIVER = 0.011;
const between = (what) => (/^close/.test(what) ? [0, 1, 2] : [0]);
const shot = (name, i, k) => path.join(dir, `${name}-live-${String(i).padStart(2, "0")}${k ? `-${k}` : ""}.png`);

let site, chrome, dir;
before(async () => {
  dir = LOOK ?? mkdtempSync(path.join(tmpdir(), "lovique-film-"));
  mkdirSync(dir, { recursive: true });
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
});
after(async () => {
  await chrome?.close();
  await site?.close();
  if (!LOOK && dir) rmSync(dir, { recursive: true, force: true });
});

const CASES = [
  { name: "portrait", label: "4:5", size: [1080, 1350], shape: DESKTOP, colour: false },
  { name: "square", label: "1:1", size: [1080, 1080], shape: PHONE, colour: true },
  { name: "landscape", label: "4:3", size: [1440, 1080], shape: DESKTOP, colour: true },
];

for (const [seed, { name, label, size, shape, colour }] of CASES.entries()) {
  test(`${name}, ${colour ? "full colour" : "warm ivory"}: the file is what was on the page`, async (t) => {
    const ctx = await chrome.newContext({ ...shape, acceptDownloads: true });
    t.after(() => ctx.close());
    const page = await ctx.newPage();
    const wrong = [];
    page.on("pageerror", (e) => wrong.push(e.message));
    const sentOut = [];
    page.on("request", (r) => r.method() === "POST" && sentOut.push(r.url()));
    await page.addInitScript(windable);
    await wrap(page, site.base, await uniquePhoto(chrome, seed), {
      colour,
      framing: label,
      // Between the photograph and the wrapping: the live performance.
      live: async () => {
        const stage = page.locator(".stage").first();
        await stage.scrollIntoViewIfNeeded();
        await page.waitForTimeout(1500);
        await page.evaluate(() => {
          window.__clock.take();
          [...document.querySelectorAll("button")].find((b) => /Play again/.test(b.textContent) && b.offsetParent).click();
        });
        let at = 0;
        for (const [i, [when, what]] of MOMENTS.entries()) {
          for (const k of between(what)) {
            await page.evaluate((ms) => window.__clock.wind(ms), (when + k * SLIVER - at) * 1000);
            at = when + k * SLIVER;
            await stage.screenshot({ path: shot(name, i, k) });
          }
        }
        await page.evaluate(() => window.__clock.give());
      },
    });

    const downloading = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByRole("button", { name: "Download video" }).click();
    const seen = new Set();
    const bar = page.getByRole("progressbar");
    const watching = (async () => {
      while (!page.isClosed()) {
        const n = await bar.getAttribute("aria-valuenow", { timeout: 500 }).catch(() => null);
        if (n === null) break;
        seen.add(Number(n));
        await page.waitForTimeout(400);
      }
    })();
    const file = path.join(dir, `${name}.mp4`);
    const download = await downloading;
    await download.saveAs(file);
    await watching;
    assert.match(download.suggestedFilename(), /\.mp4$/);
    assert.ok(seen.size > 20, `progress was reported ${seen.size} times`);
    assert.deepEqual(sentOut, [], "nothing was sent anywhere to make the film");
    assert.deepEqual(wrong, []);

    // --- what kind of file it is
    const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,profile,width,height,pix_fmt:format=duration,size,bit_rate:frame=pts_time", "-of", "json", file], big);
    const { streams: [v], frames, format } = JSON.parse(stdout);
    const times = frames.map((f) => Number(f.pts_time));
    const gaps = times.slice(1).map((x, i) => x - times[i]);
    const worst = Math.max(...gaps);
    t.diagnostic(`${v.codec_name} ${v.profile} ${v.width}x${v.height} ${v.pix_fmt}, ${times.length} frames in ${(+format.duration).toFixed(2)} s, ${(format.bit_rate / 1e6).toFixed(1)} Mb/s, ${(format.size / 1e6).toFixed(1)} MB, longest gap ${(worst * 1000).toFixed(0)} ms, ${gaps.filter((g) => g > 0.05).length} gaps over 50 ms`);
    assert.equal(v.codec_name, "h264");
    assert.equal(v.pix_fmt, "yuv420p");
    assert.deepEqual([v.width, v.height], size);
    assert.ok(Math.min(...gaps) > 0, "every frame is later than the one before it");
    assert.ok(worst < 0.2, `longest gap ${worst}`);
    assert.ok(times.length > SECONDS * 30 * 0.9, `${times.length} frames`);
    assert.ok(Math.abs(times.at(-1) - SECONDS) < 0.6, `lasts ${times.at(-1)}`);

    const { stdout: heard } = await run("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file], big);
    assert.equal(heard.trim(), "", "no song was chosen, and it is silent");

    // --- what is in it
    const { stderr } = await run("ffmpeg", ["-v", "info", "-i", file, "-vf", "blackdetect=d=0.03:pix_th=0.06", "-an", "-f", "null", "-"], big);
    assert.doesNotMatch(stderr, /black_start/, "no black frames");
    const film = await prints(file);
    assert.equal(film.length, times.length);
    for (const [i, f] of film.entries()) assert.ok(f.spread > 1.5, `frame ${i} is blank`);

    const off = [];
    for (const [i, [when, what]] of MOMENTS.entries()) {
      const expected = when - FROM;
      let best = { score: -1 };
      let live;
      for (const n of between(what)) {
        const [taken] = await prints(shot(name, i, n));
        for (const [k, f] of film.entries()) {
          if (Math.abs(times[k] - expected) > 0.25) continue;
          const score = alike(taken, f);
          if (score > best.score) {
            best = { score, at: times[k] };
            live = taken;
          }
        }
      }
      off.push(best.at - expected);
      t.diagnostic(`${when.toFixed(1)} s, ${what}: ${best.score.toFixed(4)} at ${best.at.toFixed(2)} s in the file (${((best.at - expected) * 1000).toFixed(0)} ms)`);
      // Not nearer to one, for two honest reasons: H.264 keeps half as much
      // colour as light, which thin bright letters feel, and the space over the
      // caption is a fixed number of pixels, so more of a phone than of a desk.
      assert.ok(best.score > 0.9, `${what}: only ${best.score.toFixed(3)} alike`);
      // That moment, and no other: wherever something is moving, nothing more
      // than a second away in the film is as like it.
      if (!/whole/.test(what)) {
        const near = Math.max(...film.filter((_, k) => Math.abs(times[k] - expected) > 1).map((f) => alike(live, f)));
        assert.ok(best.score > near, `${what}: ${near.toFixed(3)} elsewhere in the film`);
      }
      if (LOOK) await run("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, best.at - 0.002)), "-i", file, "-frames:v", "1", path.join(dir, `${name}-film-${String(i).padStart(2, "0")}.png`)]);
    }
    if (LOOK) writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ off, gaps: gaps.filter((g) => g > 0.05) }));
  });
}

test("a film can be stopped, and made again afterwards", async (t) => {
  const ctx = await chrome.newContext({ ...DESKTOP, acceptDownloads: true });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  let saved = 0;
  page.on("download", () => saved++);
  await wrap(page, site.base, await uniquePhoto(chrome, 5));
  for (let n = 0; n < 2; n++) {
    await page.getByRole("button", { name: "Download video" }).click();
    await page.getByText(/[2-9]%/).waitFor({ timeout: 20_000 });
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await page.getByRole("button", { name: "Download video" }).waitFor();
    assert.equal(await page.getByRole("alert").filter({ hasText: /\S/ }).count(), 0);
  }
  await page.waitForTimeout(500);
  assert.equal(saved, 0, "nothing is saved from a film that was stopped");
});
