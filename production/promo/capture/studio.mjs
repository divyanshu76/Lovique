/** One phone, one page, one take at a time. */
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ROOT = path.join(HERE, "..", "..");
export const BASE = process.env.PROMO_BASE ?? "http://localhost:3300";
export const PHOTO = path.join(ROOT, "public", "sample.webp");
export const FPS = 30;
const CLOCK = readFileSync(path.join(HERE, "capture", "clock.js"), "utf8");
const TICK = 1000 / 60;

export async function studio({ width = 540, height = 960, scale = 2, touch = true } = {}) {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--hide-scrollbars", "--font-render-hinting=none"],
  });
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, isMobile: touch, hasTouch: touch,
    acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(CLOCK);
  // The text cursor blinks on the machine's clock, not ours.
  await page.addInitScript(() => addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: "*{caret-color:transparent}" }))));
  const cdp = await ctx.newCDPSession(page);
  const finger = { x: 0, y: 0, down: false };
  let take = null;

  /** Let time pass. While a take is open, it is filmed. */
  async function run(seconds, { speed = 1, each } = {}) {
    const n = Math.round(seconds * FPS);
    for (let i = 0; i < n; i++) {
      if (each) await each((i + 1) / n);
      for (let k = 0; k < Math.round(2 * speed); k++) await page.evaluate((dt) => window.__step(dt), TICK);
      if (take) await take.shoot();
    }
  }
  /** Real waiting, for workers and the network, with the clock nudged along. */
  async function until(fn, arg) {
    for (let i = 0; i < 600; i++) {
      if (await page.evaluate(fn, arg)) return;
      await page.evaluate((dt) => window.__step(dt), TICK);
      if (take && i % 2) await take.shoot();
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error("gave up waiting: " + fn);
  }

  async function open(name, clip) {
    mkdirSync(path.join(HERE, "recordings"), { recursive: true });
    const file = path.join(HERE, "recordings", `${name}.mp4`);
    const w = Math.round((clip?.width ?? width) * (clip?.scale ?? 1) * scale / 2) * 2;
    const h = Math.round((clip?.height ?? height) * (clip?.scale ?? 1) * scale / 2) * 2;
    const ff = spawn("ffmpeg", [
      "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-",
      "-vf", `scale=${w}:${h}:flags=lanczos:in_range=pc:out_range=tv,format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "11",
      "-g", "15", "-bf", "0", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", file,
    ], { stdio: ["pipe", "inherit", "inherit"] });
    const hands = [];
    const marks = {};
    let count = 0;
    const began = Date.now();
    take = {
      async shoot() {
        const { data } = await cdp.send("Page.captureScreenshot", {
          format: "jpeg", quality: 96, optimizeForSpeed: true, captureBeyondViewport: false,
          ...(clip ? { clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: clip.scale ?? 1 } } : {}),
        });
        if (!ff.stdin.write(Buffer.from(data, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
        hands.push([+(finger.x - (clip?.x ?? 0)).toFixed(1), +(finger.y - (clip?.y ?? 0)).toFixed(1), finger.down ? 1 : 0]);
        count++;
      },
    };
    return {
      mark: (label) => (marks[label] = count),
      async close() {
        take = null;
        ff.stdin.end();
        await new Promise((r) => ff.once("close", r));
        writeFileSync(path.join(HERE, "recordings", `${name}.json`), JSON.stringify({ frames: count, width: clip?.width ?? width, height: clip?.height ?? height, marks, hands }));
        console.log(`${name}: ${count} frames, ${(count / FPS).toFixed(1)} s, filmed in ${((Date.now() - began) / 1000).toFixed(0)} s`, marks, errors.length ? errors : "");
      },
    };
  }

  // Pressed as a pointer rather than a touch: held for as long as a frame takes
  // to film, a touch would turn into a long press and never be a tap.
  const send = (type, buttons) =>
    cdp.send("Input.dispatchMouseEvent", { type, x: finger.x, y: finger.y, button: "left", buttons, clickCount: 1 });
  const press = async (x, y) => { Object.assign(finger, { x, y, down: true }); await send("mouseMoved", 0); await send("mousePressed", 1); };
  const drag = async (x, y) => { Object.assign(finger, { x, y }); await send("mouseMoved", 1); };
  const lift = async () => {
    finger.down = false;
    await send("mouseReleased", 0);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1, button: "none", buttons: 0 });
  };
  /** Press what a visitor would press, where they would press it. */
  async function tap(locator, hold = 0.2) {
    const b = await locator.boundingBox();
    await press(b.x + b.width / 2, b.y + b.height / 2);
    await run(hold);
    await lift();
  }
  /** Write in a field, a letter at a time. */
  async function write(locator, text, seconds) {
    await locator.evaluate((el) => { el.focus({ preventScroll: true }); el.select?.(); });
    let sent = 0;
    await run(seconds, {
      each: async (p) => {
        const want = Math.round(p * text.length);
        if (want > sent) await page.keyboard.insertText(text.slice(sent, want));
        sent = want;
      },
    });
  }
  const glide = (top, s) => page.evaluate(([t, ms]) => window.__glide(t, ms), [top, s * 1000]);
  const centre = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top + scrollY + r.height / 2 - innerHeight / 2; });
  return { browser, ctx, page, cdp, run, until, open, press, drag, lift, tap, write, glide, centre, errors, width, height };
}
