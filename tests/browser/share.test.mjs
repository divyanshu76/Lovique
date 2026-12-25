/**
 * Giving somebody a link, and what they find behind it.
 *
 * Run with `npm run test:share`, after `npm run build`. Everybody here has asked
 * for less motion, except where the full opening is the thing being tested: the
 * portrait is then a finished still, which can be compared.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DESKTOP, PHONE, likeness, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";

const LOOK = process.env.TEST_LOOK; // a folder to leave pictures in, for looking at
const hash = (b) => createHash("sha256").update(b).digest("hex");
const STAGE = [0.04, 0.12, 0.92, 0.72]; // clear of the caption, the hint and the corners

const visitors = new Set();
let site, chrome, bench, mine, sent, sample;
const keep = (name, png) => {
  if (LOOK) { mkdirSync(LOOK, { recursive: true }); writeFileSync(path.join(LOOK, `${name}.png`), png); }
};

/** Somebody with a browser of their own, and a note of every picture it fetched. */
async function visitor(shape = PHONE, more = {}) {
  const ctx = await chrome.newContext({ ...shape, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"], ...more });
  visitors.add(ctx);
  const fetched = [];
  ctx.on("response", (r) => {
    const { pathname } = new URL(r.url());
    if (/\/photo$|sample/.test(pathname)) fetched.push({ sample: /sample/.test(pathname), status: r.status(), body: r.body().catch(() => null) });
  });
  return { ctx, fetched, page: await ctx.newPage() };
}
async function openLetter(page, name) {
  await page.getByRole("button", { name: "Tap to open your letter" }).click();
  await page.getByRole("button", { name: "Turn to your portrait" }).click();
  const stage = page.locator(".gift .stage");
  await stage.waitFor();
  await page.waitForFunction(() => document.querySelector(".gift .stage canvas") && document.querySelector(".gift")?.dataset.phase === "portrait");
  await page.waitForTimeout(500);
  const png = await stage.screenshot();
  keep(name, png);
  return png;
}
/** It is my photograph on the screen, my photograph on the wire, and nobody's sample. */
async function isMine(who, png, what) {
  const alike = await likeness(bench, png, sent.still, STAGE);
  const other = await likeness(bench, png, sample, STAGE);
  assert.ok(alike > 0.97, `${what}: likeness to the sender's portrait ${alike.toFixed(3)}`);
  assert.ok(other < 0.6, `${what}: likeness to the sample ${other.toFixed(3)}`);
  assert.ok(who.fetched.length > 0, what);
  for (const f of who.fetched) {
    assert.equal(f.sample, false, `${what}: the sample was asked for`);
    assert.equal(f.status, 200, what);
    assert.equal(hash(await f.body), sent.stored, `${what}: the same bytes that were sent`);
  }
}

before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
  bench = await (await chrome.newContext()).newPage();
  mine = await uniquePhoto(chrome);

  const example = await visitor();
  await example.page.goto(`${site.base}/gift`);
  sample = await openLetter(example.page, "example");
  await example.ctx.close();

  const sender = await visitor();
  await wrap(sender.page, site.base, mine);
  await sender.page.getByRole("button", { name: "Send the picture and make a link" }).click();
  await sender.page.getByText("Your gift is ready").waitFor();
  await sender.page.getByRole("button", { name: "Copy link" }).first().click();
  const link = await sender.page.evaluate(() => navigator.clipboard.readText());
  const timer = sender.page.getByRole("timer"), first = await timer.textContent();
  await sender.page.waitForTimeout(1100);
  const left = [first, await timer.textContent()];
  keep("sent", await sender.page.locator(".wrap-host").first().screenshot());
  await sender.page.getByRole("button", { name: "Copy link" }).last().click();
  const words = await sender.page.evaluate(() => navigator.clipboard.readText());
  await sender.page.getByRole("button", { name: "Open it yourself" }).click();
  const still = await openLetter(sender.page, "sender");
  const [key] = site.bucket.keys("p/");
  sent = { link, left, words, still, stored: hash(site.bucket.kept.get(key).bytes), key, sender };
});
after(async () => {
  await chrome?.close();
  await site?.close();
});

// Nobody stays on after their test, least of all when it has failed: a portrait
// left playing takes the time that the next one is waiting for.
afterEach(async () => {
  site.later(0);
  site.bucket.fail(false);
  await Promise.all([...visitors].map((ctx) => ctx.close()));
  visitors.clear();
});

test("the first link offered is the one that brings the photograph", () => {
  assert.match(sent.link, /\/gift\/[A-Za-z0-9_-]{32}$/);
  assert.match(sent.words, /\/gift#/);
});

test("whoever made it is told how long it still works for, and sees it run down", () => {
  const [a, b] = sent.left.map((t) => { const [, m, s] = /works for another(\d+):(\d\d)$/.exec(t); return m * 60 + Number(s); });
  assert.ok(a <= 3600 && a > 3590 && b < a, sent.left.join(", "));
});

test("opened, refreshed, opened in another tab and in other browsers: the same photograph", async () => {
  const her = await visitor();
  await her.page.goto(sent.link);
  await isMine(her, await openLetter(her.page, "first"), "first opening");
  for (const n of [1, 2]) {
    await her.page.reload();
    await isMine(her, await openLetter(her.page, `refresh-${n}`), `refresh ${n}`);
  }
  const tab = await her.ctx.newPage();
  await tab.goto(sent.link);
  await isMine(her, await openLetter(tab, "tab"), "a second tab");
  await her.ctx.close();

  // A different browser, at the size of a desk, twice over and both at once.
  await Promise.all(["one", "two"].map(async (n) => {
    const them = await visitor(DESKTOP);
    await them.page.goto(sent.link);
    await isMine(them, await openLetter(them.page, `desktop-${n}`), `desktop ${n}`);
    await them.ctx.close();
  }));
});

test("asked for forty times over, the picture is always the same one", async () => {
  const all = await Promise.all(Array.from({ length: 40 }, () => fetch(`${sent.link.replace("/gift/", "/api/gift/")}/photo`)));
  for (const res of all) {
    assert.equal(res.status, 200);
    assert.equal(hash(Buffer.from(await res.arrayBuffer())), sent.stored);
  }
});

test("with everything moving, on a phone and on a desk, it is still theirs", async () => {
  await Promise.all([["phone", PHONE], ["desk", DESKTOP]].map(async ([name, shape]) => {
    const them = await visitor(shape, { reducedMotion: "no-preference" });
    await them.page.goto(sent.link);
    await them.page.getByRole("button", { name: "Tap to open your letter" }).click();
    await them.page.getByRole("button", { name: "Turn to your portrait" }).click({ timeout: 20000 });
    await them.page.waitForTimeout(12500); // the photograph is whole, and the tour not yet begun
    const png = await them.page.locator(".gift .stage").screenshot();
    keep(`moving-${name}`, png);
    const alike = await likeness(bench, png, sent.still, STAGE);
    // The live camera is never quite still, so the edges do not quite meet.
    assert.ok(alike > 0.8, `${name}: ${alike.toFixed(3)}`);
    const other = await likeness(bench, png, sample, STAGE);
    assert.ok(other < 0.5, `${name}: likeness to the sample ${other.toFixed(3)}`);
    assert.ok(them.fetched.every((f) => !f.sample));
    await them.ctx.close();
  }));
});

test("a link that carries only words says so, and shows nobody else's picture", async () => {
  const them = await visitor();
  for (const n of [1, 2]) {
    await them.page.goto(sent.words);
    await them.page.reload();
    await them.page.getByRole("button", { name: "Tap to open your letter" }).click();
    await them.page.getByRole("button", { name: "Put the letter down" }).click();
    await them.page.getByText("The photograph is not in this link.").waitFor();
    await them.page.waitForTimeout(400);
    if (n === 1) keep("words-only", await them.page.screenshot());
    assert.equal(await them.page.locator(".gift .stage").count(), 0, "no portrait");
  }
  await them.page.goto("about:blank");
  await them.page.goto(`${sent.words.slice(0, 60)}`);
  await them.page.getByText("This gift is no longer here.").waitFor();
  assert.equal(them.fetched.length, 0, "no picture of any kind was fetched");
  await them.ctx.close();
});

test("a second before the end it opens; at the end it is 410, on any clock but the server's", async () => {
  const record = JSON.parse(site.bucket.kept.get(site.bucket.keys("g/")[0]).bytes.toString());
  const end = Date.parse(record.expiresAt);
  assert.equal(end - Date.parse(record.createdAt), 60 * 60_000, "counted from when it was made");
  const until = (seconds) => site.later((end - Date.now()) / 60_000 + seconds / 60);

  until(-25);
  const her = await visitor();
  assert.equal((await her.page.goto(sent.link)).status(), 200);
  await isMine(her, await openLetter(her.page, "just-before"), "just before the end");

  until(1);
  for (const [name, shape] of [["phone", PHONE], ["desktop", DESKTOP]]) {
    // This one's own clock says that it is still last week.
    const late = await visitor(shape);
    await late.ctx.addInitScript(() => { const now = Date.now; Date.now = () => now() - 7 * 864e5; });
    for (let n = 0; n < 2; n++) {
      const res = await late.page.goto(sent.link);
      assert.equal(res.status(), 410);
      await late.page.getByRole("heading", { name: "This gift link has expired." }).waitFor();
    }
    assert.equal(await late.page.locator("canvas, img").count(), 0);
    assert.equal(late.fetched.length, 0, "no picture was fetched, the sample least of all");
    await late.page.evaluate(() => document.fonts.ready);
    keep(`expired-${name}`, await late.page.screenshot());
    await late.page.getByRole("link", { name: "Make a gift" }).click();
    await late.page.waitForURL(`${site.base}/`);
    await late.ctx.close();
  }
  const photo = await fetch(`${sent.link.replace("/gift/", "/api/gift/")}/photo`);
  assert.equal(photo.status, 410);
  assert.equal((await photo.arrayBuffer()).byteLength, 0);

  await her.ctx.close();
  site.later(0);
});

test("it can run out between the page and the photograph, and that says so too", async () => {
  const her = await visitor();
  await her.page.route("**/photo", async (r) => {
    site.later(61);
    await r.continue();
  });
  await her.page.goto(sent.link);
  await her.page.getByRole("heading", { name: "This gift link has expired." }).waitFor();
  assert.deepEqual(her.fetched.map((f) => [f.sample, f.status]), [[false, 410]]);
  await her.ctx.close();
  site.later(0);
});

test("a photograph missing from storage, or storage that does not answer, is said plainly", async () => {
  const was = site.bucket.kept.get(sent.key);
  site.bucket.kept.delete(sent.key);
  const her = await visitor();
  await her.page.goto(sent.link);
  await her.page.getByRole("heading", { name: "This gift is no longer here." }).waitFor();
  keep("missing", await her.page.screenshot());
  site.bucket.kept.set(sent.key, was);

  site.bucket.fail(true);
  await her.page.goto(sent.link);
  await her.page.getByRole("heading", { name: "The gift could not be fetched." }).waitFor();
  site.bucket.fail(false);
  assert.ok(her.fetched.every((f) => !f.sample && f.status !== 200));
  await her.page.goto(sent.link);
  await openLetter(her.page, "back-again");
  await her.ctx.close();
});

test("a passcode still guards the photograph, and opens it more than once", async () => {
  const from = await visitor(DESKTOP);
  await wrap(from.page, site.base, mine);
  await from.page.getByLabel("Passcode, if you want one").fill("velvet");
  await from.page.getByRole("button", { name: "Send the picture and make a link" }).click();
  await from.page.getByText("Your gift is ready").waitFor();
  await from.page.getByRole("button", { name: "Copy link" }).first().click();
  const link = await from.page.evaluate(() => navigator.clipboard.readText());

  const her = await visitor();
  const photo = () => her.ctx.request.get(`${link.replace("/gift/", "/api/gift/")}/photo`).then((r) => r.status());
  await her.page.goto(link);
  await her.page.locator("form input").fill("velour");
  await her.page.locator("form button").click();
  await her.page.waitForTimeout(600);
  assert.ok((await photo()) >= 400, "the wrong word opens nothing");
  await her.page.locator("form input").fill("velvet");
  await her.page.locator("form button").click();
  await openLetter(her.page, "passcode");
  await her.page.reload();
  await openLetter(her.page, "passcode-again");
  assert.equal(await photo(), 200);
  assert.ok(her.fetched.every((f) => !f.sample));
  site.later(61);
  assert.equal(await photo(), 410, "having been let in does not outlast the gift");
});

test("with no storage behind the site, it does not pretend to send a photograph", async () => {
  const bare = await openSite({ hosting: false });
  try {
    const them = await visitor(DESKTOP);
    await wrap(them.page, bare.base, mine);
    await them.page.getByText("not switched on for this site yet").waitFor();
    assert.equal(await them.page.getByRole("button", { name: "Copy link" }).count(), 1);
    assert.equal(await them.page.getByRole("button", { name: /Send the picture/ }).count(), 0);
    await them.ctx.close();
  } finally {
    await bare.close();
  }
});
