/** What both sides of the extras tests need: visitors, and a note of all that goes wrong. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PHONE, ROOT } from "./harness.mjs";

export const LOOK = process.env.TEST_LOOK; // a folder to leave pictures in, for looking at
export const keep = (name, png) => {
  if (LOOK) { mkdirSync(LOOK, { recursive: true }); writeFileSync(path.join(LOOK, `${name}.png`), png); }
};
export const sound = (name) => readFileSync(path.join(ROOT, "tests/audio", name));

/** Somebody with a browser of their own. `asked` is every address it went to. */
export function crowd(chrome) {
  const all = new Set();
  return {
    async visitor(shape = PHONE, more = {}) {
      const ctx = await chrome().newContext({ ...shape, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write", "microphone"], ...more });
      all.add(ctx);
      const asked = [], wrong = [];
      ctx.on("request", (r) => asked.push(new URL(r.url()).pathname));
      ctx.on("weberror", (e) => wrong.push(String(e.error())));
      ctx.on("console", (m) => m.type() === "error" && wrong.push(m.text()));
      return { ctx, asked, wrong, page: await ctx.newPage() };
    },
    async leave() {
      await Promise.all([...all].map((ctx) => ctx.close()));
      all.clear();
    },
  };
}

/** Choose a day, "2027-01-03", on the calendar, turning as many months as it takes. */
export async function pickDay(page, day) {
  const of = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(Date.parse(`${day}T00:00:00Z`));
  await page.locator("#gift-day").click();
  const sheet = page.getByRole("dialog", { name: "Calendar" });
  const month = of({ month: "long", year: "numeric" });
  for (let i = 0; i < 14 && (await sheet.getByRole("heading").textContent()) !== month; i++) await sheet.getByRole("button", { name: "Next month" }).click();
  await sheet.getByRole("button", { name: of({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), exact: true }).click();
  await sheet.waitFor({ state: "detached" });
}
/** Choose a time, "21:30", on the wheels. */
export async function pickTime(page, time) {
  const [h, m] = time.split(":").map(Number);
  await page.locator("#gift-time").click();
  const sheet = page.getByRole("dialog", { name: "Clock" });
  await sheet.getByRole("listbox", { name: "Hour" }).getByRole("option", { name: String(h % 12 || 12), exact: true }).click();
  await sheet.getByRole("listbox", { name: "Minute" }).getByRole("option", { name: String(m).padStart(2, "0"), exact: true }).click();
  await sheet.getByRole("button", { name: h < 12 ? "AM" : "PM" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached" });
}

/** Nothing sticks out of the side of the page. */
export const overflow = (page) =>
  page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth > w ? document.documentElement.scrollWidth - w : 0;
  });

/** Move over this box as somebody would who wants to see all of it. */
export async function rub(page, box, how, { rows = 7, from = 0.12, to = 0.8, stop = () => false } = {}) {
  const spots = [];
  for (let r = 0; r < rows; r++) {
    const y = box.y + box.height * (from + ((to - from) * r) / (rows - 1));
    for (let i = 0; i <= 8; i++) spots.push([box.x + box.width * (0.06 + 0.88 * ((r % 2 ? 8 - i : i) / 8)), y]);
  }
  if (how === "touch") {
    const cdp = await page.context().newCDPSession(page);
    const send = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
    await send("touchStart", spots[0]);
    for (const p of spots) { if (await stop()) break; await send("touchMove", p); }
    await send("touchEnd");
    await cdp.detach();
  } else {
    await page.mouse.move(...spots[0]);
    if (how === "mouse") await page.mouse.down();
    for (const p of spots) { if (await stop()) break; await page.mouse.move(...p, { steps: 3 }); }
    if (how === "mouse") await page.mouse.up();
  }
}

/** Runs before the page: keeps count of what is playing and of what is held in memory. */
export function listening() {
  const all = [], Real = window.Audio;
  window.Audio = function (...a) { const x = new Real(...a); all.push(x); return x; };
  const held = new Set(), make = URL.createObjectURL.bind(URL), drop = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (x) => { const u = make(x); if (/^audio|^image\/png/.test(x.type)) held.add(u); return u; };
  URL.revokeObjectURL = (u) => (held.delete(u), drop(u));
  window.__heard = {
    playing: () => all.filter((a) => !a.paused && !a.ended).map((a) => new URL(a.src).pathname),
    held: () => held.size,
    now: () => all.find((a) => !a.paused) ?? all.findLast((a) => a.src),
  };
}
export const playing = (page) => page.evaluate(() => window.__heard.playing());
/**
 * Where in the test tone the music is, this many seconds into what is playing,
 * and how long that is. The tone begins at 300 Hz and rises by so many a second,
 * so it is the sound itself that is asked, and not what the player says of it.
 */
export const pitch = (page, at, rise = 30) =>
  page.evaluate(async ([at, rise]) => {
    const bytes = await (await fetch(window.__heard.now().src)).arrayBuffer();
    const song = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes);
    const x = song.getChannelData(0), from = Math.round((at - 0.1) * 44100);
    let first = -1, last = -1, n = 0;
    for (let i = Math.max(1, from); i < from + 8820; i++) if (x[i - 1] < 0 && x[i] >= 0) { if (first < 0) first = i; else n++; last = i; }
    return [((n * 44100) / (last - first) - 300) / rise, song.duration];
  }, [at, rise]);
/** Whatever on the player is on top of something else, or too small for a thumb. */
export const crowded = (page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll(".tt-key, .tt-power .switch, .tt-power > span, .tt-slider, .tt-time, .songs-acts > *, .clip-acts > *, .clip-says dd, .clip-head > *, .melody-acts > *")].map((e) => {
      const r = document.createRange();
      r.selectNodeContents(e); // the words themselves, which may be wider than their box
      const a = e.getBoundingClientRect(), b = e.matches("span") ? r.getBoundingClientRect() : a;
      return [e.getAttribute("aria-label") ?? e.textContent, { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: a.top, bottom: a.bottom, width: a.width }, e.matches("button")];
    });
    const out = [];
    const body = document.querySelector(".tt")?.getBoundingClientRect();
    for (const k of document.querySelectorAll(".tt-key")) { const r = k.getBoundingClientRect(); if (r.left < body.left || r.right > body.right) out.push(`${k.ariaLabel} sticks out`); }
    all.forEach(([n, a, press], i) => {
      if (press && a.width < 40) out.push(`${n} is small`);
      for (const [m, b] of all.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${n} is on ${m}`);
    });
    return out;
  });
/** What is wrong with where the record player is while a gift is open: it is one, in the page and not over it, whole and apart. */
export const misplaced = (page) =>
  page.evaluate(() => {
    const out = [], player = document.querySelector(".gift-player");
    if (document.querySelectorAll(".tt").length !== 1 || !player) return ["there is not one player"];
    for (let e = player; e.parentElement; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) out.push(`${e.className} follows the screen`);
    if ([...document.querySelectorAll("iframe")].some((f) => !player.contains(f))) out.push("there is a frame outside it");
    const p = player.getBoundingClientRect();
    if (p.left < 0 || p.right > innerWidth) out.push(`it is from ${p.left} to ${p.right}`);
    for (const e of document.querySelectorAll("[data-letter-real], [data-letter-stage] .gift-on, .gift-voice, .stage-wrap, .gift-words, .gift-back")) {
      const r = e.getBoundingClientRect();
      if (!r.width || getComputedStyle(e).visibility === "hidden") continue;
      if (r.left < p.right - 1 && r.right > p.left + 1 && r.top < p.bottom - 1 && r.bottom > p.top + 1) out.push(`it is on ${e.className}`);
    }
    return out;
  });
/** Three at a time: more than that and the pictures on them come late. */
export async function byThrees(all, fn) {
  for (let i = 0; i < all.length; i += 3) await Promise.all(all.slice(i, i + 3).map((x) => fn(...x)));
}
export const WIDTHS = [[320, 568], [360, 740], [375, 667], [390, 844], [414, 896], [768, 1024], [1024, 768], [1280, 900], [1440, 900]];
/** The record player as it stands: where the needle is, on a deck of 400 by 300. */
export const deck = (page) =>
  page.evaluate(() => {
    const box = (s) => document.querySelector(`.tt ${s}`).getBoundingClientRect();
    const d = box(".tt-deck"), k = d.width / 400, v = box(".vinyl"), n = box(".tt-needle");
    const mid = (r) => [(r.x + r.width / 2 - d.x) / k, (r.y + r.height / 2 - d.y) / k];
    const [cx, cy] = mid(v), [nx, ny] = mid(n);
    const m = new DOMMatrix(getComputedStyle(document.querySelector(".tt .vinyl-disc")).transform);
    return {
      at: document.querySelector(".tt").dataset.at,
      arm: document.querySelector(".tt-arm").dataset.arm,
      fromMiddle: Math.hypot(nx - cx, ny - cy), radius: v.width / k / 2, round: v.width / v.height,
      turned: (Math.atan2(m.b, m.a) * 180) / Math.PI,
      time: document.querySelector(".tt-time")?.textContent,
      // How much of it has gone, from 0 to 1.
      part: document.querySelector(".tt-seek input")?.value / document.querySelector(".tt-seek input")?.max,
    };
  });
