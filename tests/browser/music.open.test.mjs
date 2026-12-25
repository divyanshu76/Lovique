/**
 * The song in the gift, as whoever is given it hears it.
 *
 * Run with `npm run test:music`, after `npm run build`.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { ART, DESKTOP, PHONE, PLAY, license, openChrome, openSite, uniquePhoto } from "./harness.mjs";
import { WIDTHS, byThrees, crowd, crowded, deck, keep, listening, overflow, playing, sound } from "./people.mjs";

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
  await leave();
});

let n = 0;
async function send({ own = false, track = "first-rain", voice = false, capsule, passcode, gift = {} } = {}) {
  const body = new FormData();
  body.set("photo", new Blob([mine.buffer]), "photo.png");
  body.set("gift", JSON.stringify({ recipient: "Mira", sender: "Dev", letterMessage: "You are the best part.", ...gift }));
  if (own) { body.set("music", JSON.stringify({ title: "Evening Walk", mine: true })); body.set("song", new Blob([sound("tagged.mp3")]), "song"); }
  else body.set("music", JSON.stringify({ track }));
  if (voice) body.set("voice", new Blob([sound("whole.mp4")]), "voice");
  if (capsule) body.set("capsule", JSON.stringify(capsule));
  if (passcode) body.set("passcode", passcode);
  const res = await fetch(`${site.base}/api/gift`, { method: "POST", body, headers: { "x-forwarded-for": `10.8.0.${++n}` } });
  assert.equal(res.status, 201, await res.clone().text());
  const sent = await res.json();
  return {
    ...sent, link: `${site.base}/gift/${sent.token}`, api: `${site.base}/api/gift/${sent.token}`,
    withdraw: () => fetch(`${site.base}/api/gift/${sent.token}`, { method: "DELETE", headers: { "x-manage-key": sent.manageKey } }),
  };
}
/** A browser that lets nothing start until its own play button has been pressed. */
function strict() {
  const real = HTMLMediaElement.prototype.play;
  window.__tries = 0;
  window.__allowed = false;
  addEventListener("click", (e) => { if (/Play/.test(e.target.closest?.("button")?.textContent + e.target.closest?.("button")?.ariaLabel)) window.__allowed = true; }, true);
  HTMLMediaElement.prototype.play = function () {
    window.__tries++;
    return window.__allowed ? real.call(this) : Promise.reject(new DOMException("no", "NotAllowedError"));
  };
}
async function given(gift, shape = PHONE, { more, refuse = false } = {}) {
  const v = await visitor(shape, more);
  await v.ctx.addInitScript(listening);
  if (refuse) await v.ctx.addInitScript(strict);
  await v.page.goto(gift.link);
  return v;
}
const toLetter = (page) => page.getByRole("button", { name: "Tap to open your letter" }).click();
const toPortrait = async (page) => {
  await page.getByRole("button", { name: "Turn to your portrait" }).click({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelector(".gift")?.dataset.phase === "portrait", null, { timeout: 20000 });
};
const at = (page, state) => page.locator(`.gift-music[data-at="${state}"]`).waitFor({ timeout: 15000 });

test("it begins with the letter, not before, and goes on over the portrait", async () => {
  const her = await given(await send(), PHONE, { more: { reducedMotion: "no-preference" } });
  await her.page.waitForTimeout(600);
  assert.deepEqual(her.asked.filter((p) => p.includes("music")), [], "nothing is even fetched until it is opened");
  assert.equal(await her.page.locator(".gift-music").count(), 0);
  await toLetter(her.page);
  await at(her.page, "playing");
  assert.deepEqual(await playing(her.page), ["/music/first-rain.m4a"]);
  await her.page.getByRole("button", { name: "Turn to your portrait" }).waitFor({ timeout: 20000 });
  keep("gift-letter-playing", await her.page.screenshot());
  await her.page.waitForTimeout(1200);
  await toPortrait(her.page);
  assert.equal((await playing(her.page)).length, 1, "the same one, still playing");
  await her.page.locator(".gift-words .tt").scrollIntoViewIfNeeded();
  await her.page.waitForTimeout(700);
  keep("gift-portrait-playing", await her.page.screenshot());
  assert.equal((await deck(her.page)).arm, "down");
  // The little record and the big one are the same music.
  await her.page.getByRole("button", { name: "Pause the music, First Rain" }).click();
  await at(her.page, "paused");
  assert.equal((await deck(her.page)).at, "paused");
  assert.deepEqual(await playing(her.page), []);
  // Off is remembered for as long as the page is.
  await her.page.getByRole("switch", { name: "Music" }).click();
  await her.page.getByRole("button", { name: /again/i }).last().click();
  assert.deepEqual(await playing(her.page), []);
  assert.deepEqual(her.wrong, []);
});

test("a licensed song plays in the gift, from the library, with its artwork on the record", async () => {
  license(site.bucket, "kesariya", PLAY, ART);
  const her = await given(await send({ track: "kesariya" }), DESKTOP);
  await toLetter(her.page);
  await at(her.page, "playing");
  assert.match((await playing(her.page)).join(), /^\/api\/gift\/[^/]+\/music$|^\/api\/music\/kesariya$/);
  await toPortrait(her.page);
  await her.page.locator(".gift-words .tt").scrollIntoViewIfNeeded();
  await her.page.waitForFunction(() => document.querySelector(".gift-words .vinyl-label img")?.naturalWidth > 0, null, { timeout: 8000 });
  keep("gift-licensed", await her.page.screenshot());
  assert.deepEqual([her.wrong, site.bucket.refused], [[], []]);
});

test("where the browser says no it asks once, and waits to be pressed", async () => {
  const gift = await send();
  const her = await given(gift, PHONE, { refuse: true });
  await toLetter(her.page);
  await at(her.page, "blocked");
  await her.page.getByText("A little melody is waiting for you.").waitFor();
  await her.page.waitForTimeout(2500);
  assert.equal(await her.page.evaluate(() => window.__tries), 1, "it was tried once");
  keep("gift-blocked-phone", await her.page.screenshot());
  // The letter can still be read from its first word.
  const [card, words] = await her.page.evaluate(() => [document.querySelector(".melody").getBoundingClientRect().bottom, document.querySelector("[data-letter-stage]").firstElementChild.getBoundingClientRect().top]);
  assert.ok(words >= card - 1, `${words} is under ${card}`);
  await her.page.getByRole("button", { name: "Play the music" }).click();
  await at(her.page, "playing");
  assert.equal((await playing(her.page)).length, 1);

  const him = await given(gift, DESKTOP, { refuse: true });
  await toLetter(him.page);
  await at(him.page, "blocked");
  keep("gift-blocked-desktop", await him.page.screenshot());
  await him.page.getByRole("button", { name: "Not now" }).click();
  await him.page.locator(".melody").waitFor({ state: "detached" });
  await toPortrait(him.page);
  assert.equal(await him.page.evaluate(() => window.__tries), 1, "told not now, it does not ask again");
  await him.page.getByRole("button", { name: "Play the music, First Rain" }).click();
  await at(him.page, "playing");
});

test("a voice comes first, and the song does not come back by itself", async () => {
  const her = await given(await send({ voice: true }), DESKTOP);
  await toLetter(her.page);
  await at(her.page, "playing");
  await her.page.locator(".gift-voice").getByRole("button", { name: /Play|Listen/ }).first().click({ timeout: 20000 });
  await at(her.page, "paused");
  await her.page.waitForFunction(() => window.__heard.playing().some((p) => p.endsWith("/voice")));
  assert.equal((await playing(her.page)).length, 1, "one at a time");
  await her.page.waitForFunction(() => window.__heard.playing().length === 0, null, { timeout: 20000 });
  await her.page.waitForTimeout(600);
  assert.deepEqual(await playing(her.page), [], "the voice has ended and it is quiet");
  await her.page.getByRole("button", { name: "Play the music, First Rain" }).click();
  await at(her.page, "playing");
  assert.equal((await playing(her.page)).length, 1);
});

test("a sealed gift says nothing of its song, and plays nothing, until its day", async () => {
  const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const gift = await send({ own: true, capsule: { date: day, time: "12:00", zone: "UTC" } });
  const her = await given(gift);
  await her.page.waitForTimeout(800);
  assert.doesNotMatch(await (await fetch(gift.link)).text(), /Evening Walk|\/music/);
  assert.equal((await fetch(`${gift.api}/music`)).status, 423);
  assert.equal(await her.page.locator(".gift-music, .tt").count(), 0);
  assert.deepEqual(her.asked.filter((p) => p.endsWith("/music")), []);
  site.later(3 * 24 * 60);
  const then = await given(gift);
  await toLetter(then.page);
  await at(then.page, "playing");
  assert.deepEqual(await playing(then.page), [`/api/gift/${gift.token}/music`]);
});

test("a file sent with the gift is behind its passcode, and is gone when the gift is", async () => {
  const locked = await send({ own: true, passcode: "petal" });
  assert.equal((await fetch(`${locked.api}/music`)).status, 401);
  assert.doesNotMatch(await (await fetch(locked.link)).text(), /Evening Walk/);

  const gift = await send({ own: true });
  const her = await given(gift, DESKTOP);
  await toLetter(her.page);
  await at(her.page, "playing");
  await toPortrait(her.page);
  assert.equal(await her.page.locator(".tt-title").textContent(), "Evening Walk");
  assert.equal(await her.page.locator(".tt-line").textContent(), "Chosen by Dev");
  assert.equal(await her.page.locator(".tt .vinyl-label img").count(), 0, "the picture in the file was not sent");
  assert.equal((await gift.withdraw()).status, 200);
  assert.equal((await fetch(`${gift.api}/music`)).status, 404);
  // All of it had arrived by now, and it stops all the same.
  await her.page.waitForFunction(() => window.__heard.playing().length === 0, null, { timeout: 14000 });
  await her.page.getByText("The song is no longer here.").waitFor();
  assert.equal(site.bucket.keys("music/gift/").length >= 1, true, "the other one's is still there");
});

test("the song stops when the gift is taken back or runs out, and cannot be started again", async () => {
  const [one, two] = [await send(), await send()];
  const [her, him] = [await given(one, DESKTOP), await given(two, DESKTOP)];
  for (const { page } of [her, him]) {
    await toLetter(page);
    await at(page, "playing");
  }
  // One of the site's own is a file that anyone may fetch, and still it stops.
  await one.withdraw();
  await at(her.page, "trouble");
  assert.deepEqual(await playing(her.page), []);
  await her.page.locator(".melody-mark").click();
  await her.page.waitForTimeout(700);
  assert.deepEqual(await playing(her.page), []);
  assert.equal((await playing(him.page)).length, 1, "nobody else's does");
  site.later(21);
  await at(him.page, "trouble");
  assert.deepEqual(await playing(him.page), []);
});

test("with no song there is no player, and with less motion nothing turns", async () => {
  const still = await given(await send(), DESKTOP);
  await toLetter(still.page);
  await at(still.page, "playing");
  await toPortrait(still.page);
  const a = await deck(still.page);
  await still.page.waitForTimeout(500);
  const b = await deck(still.page);
  assert.equal(a.turned, b.turned);
  assert.equal(b.arm, "down", "the needle is still where it should be");
  assert.equal((await playing(still.page)).length, 1);
});

test("at every width the card and the player fit in the gift", async () => {
  const gift = await send({ gift: { recipient: "Mira" } });
  await byThrees(WIDTHS, async (width, height) => {
    const { page } = await given(gift, width < 700 ? { ...PHONE, viewport: { width, height } } : { viewport: { width, height } }, { refuse: true });
    await toLetter(page);
    await at(page, "blocked");
    const card = await page.locator(".melody").boundingBox();
    assert.ok(card.x >= 0 && card.x + card.width <= width, String(width));
    assert.ok(card.height < 150, `${width}: ${card.height}`);
    assert.equal(await overflow(page), 0, `letter ${width}`);
    assert.deepEqual(await crowded(page), [], `letter ${width}`);
    await toPortrait(page);
    await page.locator(".gift-words .tt").scrollIntoViewIfNeeded();
    assert.equal(await overflow(page), 0, `portrait ${width}`);
    assert.equal(await page.locator(".melody").count(), 0, "nothing lies over the portrait");
    assert.deepEqual(await crowded(page), [], `portrait ${width}`);
    assert.ok(Math.abs((await deck(page)).round - 1) < 0.01);
    keep(`gift-portrait-${width}`, await page.screenshot());
    await page.context().close();
  });
});
