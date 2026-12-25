/**
 * Being given one: finding what is hidden, hearing the voice, waiting for the day.
 *
 * Run with `npm run test:extras`, after `npm run build`. The gifts are made by
 * asking the site directly, as the form does; the form has tests of its own.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, PHONE, openChrome, openSite, uniquePhoto } from "./harness.mjs";
import { crowd, keep, overflow, rub, sound } from "./people.mjs";

let site, chrome, mine;
const { visitor, leave } = crowd(() => chrome);
before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
  mine = await uniquePhoto(chrome);
});
after(async () => {
  await chrome?.close();
  await site?.close();
});
afterEach(async () => {
  site.later(0);
  site.bucket.breakOn();
  site.bucket.fail(false);
  await leave();
});

const WORDS = "Look under the old lamp.";
let n = 0;
async function send({ secret, voice, capsule, passcode, gift = {} } = {}) {
  const body = new FormData();
  body.set("photo", new Blob([mine.buffer]), "photo.png");
  body.set("gift", JSON.stringify({ recipient: "Mira", sender: "Dev", letterMessage: "You are the best part.", ...gift }));
  if (secret) body.set("secret", JSON.stringify({ message: WORDS, reveal: secret }));
  if (voice) { body.set("voice", new Blob([sound(voice)]), "voice"); body.set("voicePeaks", JSON.stringify(Array.from({ length: 44 }, (_, i) => 20 + ((i * 37) % 80)))); }
  if (capsule) body.set("capsule", JSON.stringify(capsule));
  if (passcode) body.set("passcode", passcode);
  const res = await fetch(`${site.base}/api/gift`, { method: "POST", body, headers: { "x-forwarded-for": `10.9.0.${++n}` } });
  assert.equal(res.status, 201, await res.clone().text());
  const sent = await res.json();
  return {
    ...sent,
    link: `${site.base}/gift/${sent.token}`,
    api: `${site.base}/api/gift/${sent.token}`,
    withdraw: () => fetch(`${site.base}/api/gift/${sent.token}`, { method: "DELETE", headers: { "x-manage-key": sent.manageKey } }),
  };
}
const toLetter = (page) => page.getByRole("button", { name: "Tap to open your letter" }).click();
const toPortrait = async (page) => {
  await page.getByRole("button", { name: "Turn to your portrait" }).click({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelector(".gift")?.dataset.phase === "portrait", null, { timeout: 20000 });
};
const seek = (page) => page.getByRole("button", { name: "Something is hidden here" }).click();
const found = (page) => page.locator(".secret[data-open=true]");

/* --- the hidden message -------------------------------------------------------- */

test("the words are not in the page, nor fetched, until somebody goes looking", async () => {
  const gift = await send({ secret: "scratch" });
  const her = await visitor();
  await her.page.goto(gift.link);
  assert.doesNotMatch(await (await fetch(gift.link)).text(), /old lamp/);
  await toLetter(her.page);
  await toPortrait(her.page);
  await her.page.waitForTimeout(500);
  keep("open-mark-phone", await her.page.screenshot());
  assert.deepEqual(her.asked.filter((p) => p.endsWith("/secret")), []);
  assert.doesNotMatch(await her.page.content(), /old lamp/);
  await seek(her.page);
  await her.page.waitForFunction(() => /old lamp/.test(document.querySelector(".secret-words")?.textContent ?? ""));
  assert.equal(await found(her.page).count(), 0, "fetched, and still covered");
  assert.equal(await her.page.locator(".secret-sheet").getAttribute("aria-hidden"), "true");

  const plain = await send();
  await her.page.goto(plain.link);
  await toLetter(her.page);
  await toPortrait(her.page);
  assert.equal(await her.page.locator(".secret-mark, .secret, .voice").count(), 0, "and a gift without one says nothing of it");
  assert.deepEqual(her.wrong, []);
});

test("scratched off, by a finger and by a mouse, and the page keeps still", async () => {
  const gift = await send({ secret: "scratch" });
  await Promise.all([["touch", PHONE], ["mouse", DESKTOP]].map(async ([how, shape]) => {
    const { page, wrong } = await visitor(shape);
    await page.goto(gift.link);
    await toLetter(page);
    await toPortrait(page);
    await seek(page);
    const secret = page.locator(".secret");
    await page.waitForTimeout(700);
    keep(`scratch-0-${how}`, await secret.screenshot());
    const box = await secret.boundingBox();
    const top = await page.evaluate(() => scrollY);
    await rub(page, box, how, { rows: 2, from: 0.14, to: 0.36 });
    await page.waitForTimeout(100);
    keep(`scratch-1-${how}`, await secret.screenshot());
    assert.equal(await found(page).count(), 0, "a little of it is not all of it");
    await rub(page, box, how, { stop: () => found(page).count() });
    await found(page).waitFor();
    assert.equal(await page.evaluate(() => scrollY), top, "the page did not scroll");
    assert.equal(await page.getByRole("status").filter({ hasText: WORDS }).count(), 1, "read out, once found");
    await page.waitForTimeout(1200);
    keep(`scratch-2-${how}`, await secret.screenshot());

    // Again from the beginning, and then away.
    await page.getByRole("button", { name: "Hide it again" }).click();
    assert.equal(await found(page).count(), 0);
    await rub(page, box, how, { stop: () => found(page).count() });
    await found(page).waitFor();
    await page.getByRole("button", { name: "To the portrait" }).click();
    await page.getByRole("button", { name: "Something is hidden here" }).waitFor();
    assert.deepEqual(wrong, []);
  }));
});

test("held, let go of too soon, and held again; by finger and by keyboard", async () => {
  const gift = await send({ secret: "hold" });
  const { page, wrong } = await visitor(DESKTOP);
  await page.goto(gift.link);
  await toLetter(page);
  await toPortrait(page);
  await seek(page);
  const bud = page.getByRole("button", { name: "Hold to reveal the message" });
  await bud.hover();
  await page.waitForTimeout(500);
  keep("hold-0", await page.locator(".secret").screenshot());
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await page.waitForTimeout(1200);
  assert.equal(await found(page).count(), 0, "too soon");
  await page.mouse.down();
  await found(page).waitFor({ timeout: 2500 });
  await page.mouse.up();
  await page.waitForTimeout(1100);
  keep("hold-1", await page.locator(".secret").screenshot());
  await page.getByRole("button", { name: "Hide it again" }).click();
  await bud.focus();
  await page.keyboard.down("Space");
  await found(page).waitFor({ timeout: 2500 });
  await page.keyboard.up("Space");
  assert.equal(await page.evaluate(() => document.activeElement?.className), "secret-sheet", "and the keyboard goes with it");
  await page.getByRole("button", { name: "To the portrait" }).press("Enter");
  await page.waitForFunction(() => document.activeElement?.className === "secret-mark");
  assert.deepEqual(wrong, []);
});

test("looked for with a lens; by finger, by mouse and by arrow keys", async () => {
  const gift = await send({ secret: "lens" });
  await Promise.all([["touch", PHONE], ["hover", DESKTOP], ["keys", DESKTOP]].map(async ([how, shape]) => {
    const { page, wrong } = await visitor(shape);
    await page.goto(gift.link);
    await toLetter(page);
    await toPortrait(page);
    await seek(page);
    const secret = page.locator(".secret");
    await page.waitForTimeout(600);
    keep(`lens-start-${how}`, await secret.screenshot());
    if (how === "keys") {
      await page.getByRole("application").focus();
      for (const k of ["ArrowLeft", "ArrowRight", "ArrowRight"]) {
        for (let i = 0; i < 14 && !(await found(page).count()); i++) await page.keyboard.press(k);
        for (let i = 0; i < 4 && !(await found(page).count()); i++) await page.keyboard.press("ArrowUp");
      }
      for (let r = 0; r < 8 && !(await found(page).count()); r++) {
        for (let i = 0; i < 14; i++) await page.keyboard.press(r % 2 ? "ArrowLeft" : "ArrowRight");
        for (let i = 0; i < 2; i++) await page.keyboard.press(r < 3 ? "ArrowUp" : "ArrowDown");
      }
    } else {
      const box = await secret.boundingBox();
      await rub(page, box, how, { rows: 2, from: 0.36, to: 0.4 });
      await page.waitForTimeout(80);
      keep(`lens-${how}`, await secret.screenshot());
      await rub(page, box, how, { stop: () => found(page).count() });
    }
    await found(page).waitFor();
    assert.deepEqual(wrong, []);
  }));
});

test("whoever would rather not is simply shown; and if it does not arrive it can be asked for again", async () => {
  const gift = await send({ secret: "scratch" });
  const { page } = await visitor();
  await page.goto(gift.link);
  await toLetter(page);
  await toPortrait(page);
  site.bucket.fail(true);
  await seek(page);
  await page.getByText("The message did not arrive.").waitFor({ timeout: 30000 });
  keep("secret-trouble", await page.locator(".secret").screenshot());
  site.bucket.fail(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("button", { name: "Just show me" }).click();
  await found(page).waitFor();

  // Withdrawn while they were looking at it.
  await page.getByRole("button", { name: "To the portrait" }).click();
  await gift.withdraw();
  await seek(page);
  await page.getByText("This gift has closed, and its message with it.").waitFor();
});

/* --- the voice --------------------------------------------------------------------- */

test("a voice waits to be pressed, holds the letter, and goes on over the portrait", async () => {
  const gift = await send({ voice: "whole.mp4" });
  const her = await visitor(PHONE, { reducedMotion: "no-preference" });
  const { page } = her;
  await page.goto(gift.link);
  await toLetter(page);
  const letter = page.locator("[data-letter-stage] .voice");
  await page.waitForFunction(() => document.querySelector(".gift")?.dataset.phase === "letter", null, { timeout: 20000 });
  await page.waitForTimeout(700);
  keep("voice-letter-phone", await page.screenshot());
  // Longer than the letter takes to read. It is theirs to put down.
  await page.waitForTimeout(6000);
  assert.equal(await page.locator(".gift").getAttribute("data-phase"), "letter");
  assert.equal(await letter.getAttribute("data-at"), "idle");
  assert.deepEqual(her.asked.filter((p) => p.endsWith("/voice")), [], "nothing was fetched, and nothing played");

  await letter.getByRole("button", { name: "Play the voice message" }).click();
  await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "playing");
  await letter.getByRole("button", { name: "Pause the voice message" }).click();
  await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "paused");
  await letter.getByRole("button", { name: "Play it from the beginning" }).click();
  await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "playing");
  await page.getByRole("button", { name: "Turn to your portrait" }).click();
  await page.waitForTimeout(500);
  assert.equal(await letter.getAttribute("data-at"), "playing", "still speaking as the letter goes down");
  await page.waitForFunction(() => document.querySelector(".gift")?.dataset.phase === "portrait", null, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector(".gift-words .voice")?.dataset.at === "ended", null, { timeout: 8000 });
  await page.locator(".gift-words .voice").scrollIntoViewIfNeeded();
  keep("voice-portrait-phone", await page.screenshot());

  // Opened again from the start, it is quiet again.
  await page.locator(".gift-words").getByRole("button", { name: "Play the voice message" }).click();
  await page.getByRole("button", { name: "Open the letter again" }).click();
  await page.waitForTimeout(300);
  assert.equal(await letter.getAttribute("data-at"), "idle");
  assert.deepEqual(her.wrong, []);
});

test("each kind of recording plays, and one that cannot says which it was", async () => {
  await Promise.all(["live.webm", "live.mp4", "voice.ogg"].map(async (file) => {
    const gift = await send({ voice: file });
    const { page } = await visitor();
    await page.goto(gift.link);
    await toLetter(page);
    await page.getByRole("button", { name: "Play the voice message" }).first().click();
    await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "ended", null, { timeout: 10000 });
  }));

  const gift = await send({ voice: "whole.mp4" });
  const { page } = await visitor();
  await page.goto(gift.link);
  await toLetter(page);
  const play = page.getByRole("button", { name: "Play the voice message" }).first();
  site.bucket.fail(true);
  await play.click();
  await page.getByText("The recording did not arrive.").first().waitFor({ timeout: 40000 });
  keep("voice-trouble", await page.locator("[data-letter-stage] .voice").screenshot());
  site.bucket.fail(false);
  await play.click();
  await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "playing");

  // Something that calls itself a recording and is not one all the way through.
  const key = site.bucket.keys("p/voice/").at(-1);
  for (const k of site.bucket.keys("p/voice/")) site.bucket.kept.get(k).bytes = Buffer.alloc(9000, 7);
  assert.ok(key);
  await page.reload();
  await toLetter(page);
  await page.getByRole("button", { name: "Play the voice message" }).first().click();
  await page.getByText("This browser cannot play this recording.").first().waitFor();
  await gift.withdraw();
  await page.getByRole("button", { name: "Play the voice message" }).first().click();
  await page.getByText("The recording is no longer here.").first().waitFor();
});

/* --- the day ------------------------------------------------------------------------- */

/** Opens this many minutes from now, near enough, by a clock in Kolkata. */
const capsuleIn = (minutes, note = "Not long now.") => {
  const local = new Date(Date.now() + (minutes + 330) * 60_000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16), zone: "Asia/Kolkata", note };
};
const until = (gift, seconds) => site.later((Date.parse(gift.opensAt) - Date.now()) / 60_000 + seconds / 60);

test("a sealed gift shows the day and nothing else, whatever the device thinks the time is", async () => {
  const gift = await send({ secret: "scratch", voice: "whole.mp4", capsule: capsuleIn(3 * 1440) });
  const source = await (await fetch(gift.link)).text();
  assert.doesNotMatch(source, /old lamp|best part|"Dev"|voice"|capsule\//, "nothing it holds is in the page");
  assert.match(source, /noindex/);

  await Promise.all([["phone", PHONE], ["desk", DESKTOP], ["small", { viewport: { width: 320, height: 568 } }], ["tablet", { viewport: { width: 768, height: 1024 } }]].map(async ([name, shape], i) => {
    const { page, wrong, asked } = await visitor(shape, { reducedMotion: i % 2 ? "reduce" : "no-preference", timezoneId: "America/New_York" });
    // Somebody impatient has set their clock a year on.
    if (name === "phone") await page.addInitScript(() => { const now = Date.now; Date.now = () => now() + 366 * 864e5; });
    assert.equal((await page.goto(gift.link)).status(), 200);
    await page.getByRole("heading", { name: "Mira, a little moment is waiting for you." }).waitFor();
    await page.getByText("Not long now.").waitFor();
    await page.getByText(/in Kolkata.*where you are/).waitFor();
    await page.waitForTimeout(1800);
    assert.match(await page.getByRole("timer").getAttribute("aria-label"), /^2 days, 23 hours/);
    const seconds = () => page.locator(".count b").last().innerText();
    const was = await seconds();
    await page.waitForTimeout(1300);
    assert.notEqual(await seconds(), was, "it counts");
    assert.equal(await overflow(page), 0);
    keep(`wait-${name}`, await page.screenshot({ fullPage: true }));
    assert.equal(await page.locator(".env, .stage, .letter").count(), 0);
    assert.deepEqual(asked.filter((p) => /photo|voice$|secret|sample/.test(p)), []);
    assert.deepEqual(wrong, []);
  }));
  for (const what of ["photo", "voice", "secret"]) assert.equal((await fetch(`${gift.api}/${what}`)).status, 423);
});

test("at its moment the seal breaks, by itself, and everything inside is there", async () => {
  const gift = await send({ secret: "hold", voice: "whole.mp4", capsule: capsuleIn(60) });
  await Promise.all([["moving", DESKTOP, "no-preference"], ["still", PHONE, "reduce"]].map(async ([name, shape, reducedMotion]) => {
    until(gift, -9);
    const { page, wrong } = await visitor(shape, { reducedMotion });
    await page.goto(gift.link);
    await page.getByRole("timer").waitFor();
    if (name === "moving") {
      await page.locator(".wait[data-phase=opening]").waitFor({ timeout: 20000 });
      for (const [i, ms] of [[1, 1500], [2, 700], [3, 700]]) { await page.waitForTimeout(ms); keep(`unseal-${i}`, await page.screenshot()); }
    }
    await toLetter(page);
    await page.getByRole("button", { name: "Play the voice message" }).first().click({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "playing");
    await toPortrait(page);
    await seek(page);
    await page.getByRole("button", { name: "Just show me" }).click();
    await found(page).getByText(WORDS).first().waitFor();
    assert.deepEqual(wrong, []);
  }));

  // Still open long after twenty minutes, refreshed, and in another browser.
  until(gift, 3 * 86400);
  for (let i = 0; i < 2; i++) {
    const { page } = await visitor();
    await page.goto(gift.link);
    await page.reload();
    await page.getByRole("button", { name: "Tap to open your letter" }).waitFor();
  }
  until(gift, 30 * 86400 + 1);
  assert.equal((await fetch(gift.link)).status, 410);
  assert.equal((await fetch(`${gift.api}/photo`)).status, 410);
});

test("a count that ends early waits for the server's word; a gift taken back says so", async () => {
  const gift = await send({ capsule: capsuleIn(60) });
  until(gift, -5);
  const { page } = await visitor();
  await page.goto(gift.link);
  await page.getByRole("timer").waitFor();
  // The server's own clock falls back a little: it is not time after all.
  until(gift, -40);
  await page.waitForTimeout(6500);
  assert.equal(await page.locator(".env").count(), 0, "reaching nothing opened nothing");
  assert.doesNotMatch(await page.locator(".count").innerText(), /-/);
  until(gift, 1);
  await page.getByRole("button", { name: "Tap to open your letter" }).waitFor({ timeout: 45000 });

  site.later(0);
  const back = await send({ capsule: capsuleIn(60) });
  const her = await visitor();
  await her.page.goto(back.link);
  await her.page.getByRole("timer").waitFor();
  await back.withdraw();
  await her.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  // The heading: Next reads a page's title out to those who cannot see it, in a place of its own.
  await her.page.getByRole("heading", { name: "This gift is no longer here." }).waitFor();
  until(back, 60);
  assert.equal((await fetch(back.api)).status, 404, "nor does its day bring it back");
  assert.match(await (await fetch(back.link)).text(), /no longer here/);
});

test("a passcode comes before the wait, and is not asked for twice", async () => {
  const gift = await send({ capsule: capsuleIn(60), passcode: "velvet", secret: "scratch" });
  const { page } = await visitor();
  await page.goto(gift.link);
  assert.equal(await page.getByRole("timer").count(), 0);
  assert.equal((await fetch(gift.api)).status, 401);
  assert.equal((await fetch(`${gift.api}/secret`)).status, 401);
  await page.locator("input").first().fill("velvet");
  await page.keyboard.press("Enter");
  await page.getByRole("timer").waitFor();
  assert.equal(await page.evaluate((u) => fetch(`${u}/photo`).then((r) => r.status), gift.api), 423, "the right word does not open it early");
  until(gift, 2);
  await page.reload();
  await page.getByRole("button", { name: "Tap to open your letter" }).waitFor();
});

test("the longest of everything still fits, at every size", async () => {
  const long = "Wherever you go, remember the lamp by the window, and the rain that evening, and how we laughed until the neighbours knocked. ".repeat(2).slice(0, 238);
  const body = { gift: { recipient: "My dearest Bartholomew-Alexander", letterMessage: "x ".repeat(200) } };
  const gift = await send({ secret: "scratch", voice: "whole.mp4", ...body });
  const key = `g/${gift.token}.json`;
  const r = JSON.parse(site.bucket.kept.get(key).bytes.toString());
  r.secret.message = long;
  site.bucket.kept.get(key).bytes = Buffer.from(JSON.stringify(r));
  await Promise.all([[320, 568], [430, 932], [768, 1024], [1440, 900]].map(async ([width, height]) => {
    const { page, wrong } = await visitor({ viewport: { width, height } });
    await page.goto(gift.link);
    await toLetter(page);
    await page.waitForTimeout(700);
    keep(`fit-letter-${width}`, await page.screenshot());
    assert.equal(await overflow(page), 0);
    await toPortrait(page);
    await page.waitForTimeout(500);
    keep(`fit-portrait-${width}`, await page.screenshot());
    assert.equal(await overflow(page), 0);
    await seek(page);
    await page.waitForTimeout(500);
    keep(`fit-coat-${width}`, await page.screenshot());
    await page.getByRole("button", { name: "Just show me" }).click();
    await found(page).waitFor();
    await page.waitForTimeout(1300);
    keep(`fit-secret-${width}`, await page.screenshot());
    // The first line can be seen, and the last can be reached.
    const seen = await page.evaluate(() => {
      const s = document.querySelector(".secret-sheet"), w = s.firstElementChild;
      s.scrollTop = 0;
      const top = w.getBoundingClientRect().top - s.getBoundingClientRect().top;
      s.scrollTop = 1e6;
      const foot = document.querySelector(".secret-foot").getBoundingClientRect().top - w.getBoundingClientRect().bottom;
      return { top, foot };
    });
    assert.ok(seen.top >= 0 && seen.foot >= -1, `${width}: ${JSON.stringify(seen)}`);
    assert.deepEqual(wrong, []);
  }));
});
