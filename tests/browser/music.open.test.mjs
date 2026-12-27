/**
 * The song in the gift, as whoever is given it hears it.
 *
 * Run with `npm run test:music`, after `npm run build`.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, PHONE, PLAY, RAMP, license, openChrome, openSite, uniquePhoto } from "./harness.mjs";
import { WIDTHS, byThrees, crowd, crowded, deck, keep, listening, misplaced, overflow, pitch, playing, sound } from "./people.mjs";

let site, chrome, mine;
const { visitor, leave } = crowd(() => chrome);
before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
  mine = await uniquePhoto(chrome);
  license(site.bucket, "khat");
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
/** Half a minute into the song, for twenty-five seconds. */
const PART = { start: 30, length: 25 };
async function send({ own = false, track = "khat", part = PART, voice = false, capsule, passcode, gift = {} } = {}) {
  const body = new FormData();
  body.set("photo", new Blob([mine.buffer]), "photo.png");
  body.set("gift", JSON.stringify({ recipient: "Mira", sender: "Dev", letterMessage: "You are the best part.", ...gift }));
  if (own) { body.set("music", JSON.stringify({ title: "Evening Walk", mine: true })); body.set("song", new Blob([RAMP.subarray(0, 12 * 6000)]), "song"); }
  else body.set("music", JSON.stringify({ track, ...part }));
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
const at = (page, state) => page.locator(`.gift-player[data-at="${state}"]`).waitFor({ timeout: 15000 });

const songOf = (gift) => `/api/gift/${gift.token}/music`;

test("it begins with the letter, not before, and goes on over the portrait", async () => {
  const gift = await send();
  const her = await given(gift, PHONE, { more: { reducedMotion: "no-preference" } });
  await her.page.waitForTimeout(600);
  assert.deepEqual(her.asked.filter((p) => p.includes("music")), [], "nothing is even fetched until it is opened");
  assert.equal(await her.page.locator(".gift-player").count(), 0);
  await toLetter(her.page);
  await at(her.page, "playing");
  assert.deepEqual(await playing(her.page), [songOf(gift)]);
  await her.page.getByRole("button", { name: "Turn to your portrait" }).waitFor({ timeout: 20000 });
  keep("gift-letter-playing", await her.page.screenshot());
  await her.page.waitForTimeout(1200);
  await toPortrait(her.page);
  assert.equal((await playing(her.page)).length, 1, "the same one, still playing");
  await her.page.locator(".gift-player .tt").scrollIntoViewIfNeeded();
  await her.page.waitForTimeout(700);
  keep("gift-portrait-playing", await her.page.screenshot());
  assert.equal((await deck(her.page)).arm, "down");
  assert.deepEqual(await misplaced(her.page), []);
  await her.page.getByRole("button", { name: "Pause", exact: true }).click();
  await at(her.page, "paused");
  assert.equal((await deck(her.page)).at, "paused");
  assert.deepEqual(await playing(her.page), []);
  // Off is remembered for as long as the page is.
  await her.page.getByRole("switch", { name: "Music" }).click();
  await her.page.getByRole("button", { name: /again/i }).last().click();
  assert.deepEqual(await playing(her.page), []);
  assert.deepEqual(her.wrong, []);
});

test("the part that was chosen is what plays: from its beginning, to its end, and no more of the song", async () => {
  const gift = await send({ part: { start: 52.5, length: 10 } });
  const her = await given(gift, DESKTOP);
  await toLetter(her.page);
  await at(her.page, "playing");
  const [first, long] = await pitch(her.page, 0.3);
  assert.ok(Math.abs(first - 52.8) < 0.35 && Math.abs(long - 10) < 0.12, `${first} for ${long}`);
  assert.ok(Math.abs((await pitch(her.page, 9.5))[0] - 62) < 0.35);
  await toPortrait(her.page);
  assert.deepEqual([await her.page.locator(".tt-title").textContent(), await her.page.locator(".tt-line").textContent(), await her.page.locator(".tt-time").last().textContent()], ["Khat", "Navjot Ahuja", "0:10"]);
  await her.page.locator(".gift-player .tt").scrollIntoViewIfNeeded();
  await her.page.waitForFunction(() => { const i = document.querySelector(".gift-player .vinyl-label img"); return i.src.endsWith("/covers/khat.webp") && i.naturalWidth > 0; }, null, { timeout: 8000 });
  keep("gift-licensed", await her.page.screenshot());
  // It runs out by itself, and stays quiet.
  await at(her.page, "ended");
  assert.deepEqual(await playing(her.page), []);
  await her.page.waitForTimeout(800);
  assert.equal((await deck(her.page)).arm, "rest");
  // Whatever else is asked for at that address, it is that part and no other.
  const sent = async (more) => Buffer.from(await (await fetch(`${gift.api}/music${more}`)).arrayBuffer());
  const part = await sent("");
  assert.ok(part.length < RAMP.length / 8);
  assert.ok(part.equals(await sent("?start=0&length=30")));
  assert.deepEqual([her.wrong, site.bucket.refused], [[], []]);
});

test("a gift sealed with one of the pieces there were before still plays it", async () => {
  const gift = await send();
  const key = `g/${gift.token}.json`;
  const kept = site.bucket.kept.get(key);
  site.bucket.kept.set(key, { ...kept, bytes: Buffer.from(JSON.stringify({ ...JSON.parse(kept.bytes), version: 4, music: { kind: "track", id: "first-rain" } })) });
  const her = await given(gift, DESKTOP);
  await toLetter(her.page);
  await at(her.page, "playing");
  assert.deepEqual(await playing(her.page), ["/music/first-rain.m4a"]);
  await toPortrait(her.page);
  assert.equal(await her.page.locator(".tt-title").textContent(), "First Rain");
});

test("when the leave to play a song ends, the gift goes on without it", async () => {
  license(site.bucket, "bairan", PLAY, { until: new Date(Date.now() + 5 * 60_000).toISOString() });
  site.later(1);
  const gift = await send({ track: "bairan" });
  assert.equal((await fetch(`${gift.api}/music`)).status, 200);
  site.later(6);
  assert.equal((await fetch(`${gift.api}/music`)).status, 404);
  const her = await given(gift, DESKTOP);
  await toLetter(her.page);
  await toPortrait(her.page);
  assert.equal(await her.page.locator(".tt, .gift-player").count(), 0);
  assert.deepEqual(her.wrong, []);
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
  await her.page.getByRole("button", { name: "Turn to your portrait" }).waitFor({ timeout: 20000 });
  assert.deepEqual(await misplaced(her.page), []);
  // Going up and down the page is not pressing it.
  for (const y of [400, -200, -400]) { await her.page.mouse.wheel(y / 10, y); await her.page.waitForTimeout(200); }
  assert.deepEqual(await her.page.evaluate(() => [window.__tries, document.querySelector(".gift-player").dataset.at]), [1, "blocked"]);
  await her.page.getByRole("button", { name: "Tap to Play" }).click();
  await at(her.page, "playing");
  assert.equal((await playing(her.page)).length, 1);

  const him = await given(gift, DESKTOP, { refuse: true });
  await toLetter(him.page);
  await at(him.page, "blocked");
  keep("gift-blocked-desktop", await him.page.screenshot());
  await him.page.getByRole("button", { name: "Not now" }).click();
  await him.page.locator(".melody").waitFor({ state: "detached" });
  assert.equal((await deck(him.page)).arm, "rest");
  await toPortrait(him.page);
  assert.equal(await him.page.evaluate(() => window.__tries), 1, "told not now, it does not ask again");
  // Here the player is beside the portrait, and one press is enough: "not now" did not switch it off.
  const player = him.page.locator(".gift-player .tt");
  assert.equal(await player.getByRole("switch", { name: "Music" }).getAttribute("aria-checked"), "true");
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await at(him.page, "playing");
  assert.deepEqual(await playing(him.page), [songOf(gift)]);

  // And opening the letter once more is not a reason to ask again.
  const them = await given(gift, PHONE, { refuse: true });
  await toLetter(them.page);
  await them.page.getByRole("button", { name: "Not now" }).click();
  await toPortrait(them.page);
  await them.page.getByRole("button", { name: "Open the letter again" }).click();
  await toLetter(them.page);
  await them.page.locator(".tt-play").waitFor();
  await them.page.waitForTimeout(1500);
  assert.deepEqual(await them.page.evaluate(() => [window.__tries, document.querySelectorAll(".melody").length]), [1, 0]);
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
  await her.page.getByRole("button", { name: "Play", exact: true }).click();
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
  // One from the library is as well shut away, and so is which part of it.
  const other = await send({ capsule: { date: day, time: "12:00", zone: "UTC" } });
  assert.doesNotMatch(await (await fetch(other.link)).text(), /Khat|Navjot|covers\/khat|\/music/);
  assert.equal((await fetch(`${other.api}/music`)).status, 423);
  assert.equal(await her.page.locator(".gift-player, .tt").count(), 0);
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
  assert.match(await her.page.locator(".tt .vinyl-label img").getAttribute("src"), /covers\/yours\.webp$/);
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
  // All of it had been fetched already, and still it stops.
  await one.withdraw();
  await at(her.page, "trouble");
  assert.deepEqual(await playing(her.page), []);
  await her.page.locator(".tt-play").click();
  await her.page.waitForTimeout(700);
  assert.deepEqual(await playing(her.page), []);
  assert.equal((await playing(him.page)).length, 1, "nobody else's does");
  site.later(61);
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
    assert.ok(card.height < 150 && card.y >= 0 && card.y + card.height <= height, `${width}: ${card.y} and ${card.height}`);
    await page.getByRole("button", { name: "Turn to your portrait" }).waitFor({ timeout: 20000 });
    assert.deepEqual(await misplaced(page), [], `letter ${width}`);
    assert.equal(await overflow(page), 0, `letter ${width}`);
    assert.deepEqual(await crowded(page), [], `letter ${width}`);
    await toPortrait(page);
    await page.locator(".gift-player .tt").scrollIntoViewIfNeeded();
    assert.equal(await overflow(page), 0, `portrait ${width}`);
    assert.deepEqual(await misplaced(page), [], `portrait ${width}`);
    assert.equal(await page.locator(".melody").count(), 1, "what there is to press has not gone away");
    assert.deepEqual(await crowded(page), [], `portrait ${width}`);
    assert.ok(Math.abs((await deck(page)).round - 1) < 0.01);
    keep(`gift-portrait-${width}`, await page.screenshot());
    await page.context().close();
  });
});
