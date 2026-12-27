/**
 * A song that Spotify plays, for whoever chooses it and for whoever is given it.
 *
 * Run with `npm run test:music`, after `npm run build`. Spotify itself is a
 * stand-in here; `npm run songs:check` asks the real one what it has.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, PHONE, license, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";
import { WIDTHS, byThrees, crowd, crowded, deck, keep, listening, misplaced, overflow, playing, sound } from "./people.mjs";
import { cards, spotify, uncovered } from "./spotify.mjs";

let site, chrome, photo;
const { visitor, leave } = crowd(() => chrome);
before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
  photo = await uniquePhoto(chrome);
});
after(async () => {
  await chrome?.close();
  await site?.close();
});
let minutes = 0;
afterEach(async () => {
  site.bucket.songs.clear();
  site.later((minutes += 1));
  await leave();
});

const KHAT = "3gixnmepHSsyAuho34rprN";
const MOVING = { reducedMotion: "no-preference" };
const by = (page, role, name) => page.getByRole(role, { name, exact: typeof name === "string" });
const at = (page, state) => page.waitForFunction((s) => document.querySelector(".tt")?.dataset.at === s, state, { timeout: 15000 });
const shows = (page, state) => page.locator(`.gift-player[data-at="${state}"]`).waitFor({ timeout: 15000 });

async function atShelf(shape, more, how) {
  const v = await visitor(shape, more);
  const spot = await spotify(v.ctx, how);
  await v.ctx.addInitScript(listening);
  await wrap(v.page, site.base, photo);
  await by(v.page, "switch", "A Song for the Two of You").click();
  await by(v.page, "button", "Choose a love song").click();
  await v.page.locator('.song[data-can="true"]').last().waitFor();
  return { ...v, spot };
}
const card = (page, title) => page.locator(".song", { hasText: title }).locator(".song-card");

let n = 0;
async function send({ voice, capsule, passcode, part } = {}) {
  const body = new FormData();
  body.set("photo", new Blob([photo.buffer]), "photo.png");
  body.set("gift", JSON.stringify({ recipient: "Mira", sender: "Dev", letterMessage: "You are the best part." }));
  body.set("music", JSON.stringify({ track: "khat", provider: "spotify", part }));
  if (voice) body.set("voice", new Blob([sound("whole.mp4")]), "voice");
  if (capsule) body.set("capsule", JSON.stringify(capsule));
  if (passcode) body.set("passcode", passcode);
  const res = await fetch(`${site.base}/api/gift`, { method: "POST", body, headers: { "x-forwarded-for": `10.9.0.${++n}` } });
  assert.equal(res.status, 201, await res.clone().text());
  const sent = await res.json();
  return { ...sent, link: `${site.base}/gift/${sent.token}`, withdraw: () => fetch(`${site.base}/api/gift/${sent.token}`, { method: "DELETE", headers: { "x-manage-key": sent.manageKey } }) };
}
async function given(gift, shape = PHONE, { more, ...how } = {}) {
  const v = await visitor(shape, more);
  const spot = await spotify(v.ctx, how);
  await v.ctx.addInitScript(listening);
  await v.page.goto(gift.link);
  return { ...v, spot };
}
const toLetter = (page) => by(page, "button", "Tap to open your letter").click();
const toPortrait = async (page) => {
  await by(page, "button", "Turn to your portrait").click({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelector(".gift")?.dataset.phase === "portrait", null, { timeout: 20000 });
};

test("nothing is asked of Spotify until a song is, and then the record does what Spotify's player says", async () => {
  const { page, spot, wrong } = await atShelf(DESKTOP, MOVING);
  await page.waitForTimeout(400);
  assert.equal(spot.length, 0);
  await card(page, "Khat").click();
  // On its way it is not yet playing, and the record stands.
  await at(page, "loading");
  assert.equal((await deck(page)).time, "0:00");
  await at(page, "playing");
  assert.deepEqual((await cards(page)).map((c) => [c.song, c.on, c.calls]), [[KHAT, true, ["play"]]]);
  assert.equal(await uncovered(page), "");
  assert.equal(await page.locator("dialog video, dialog iframe:not(.spot-seat iframe)").count(), 0);
  const [one] = [await deck(page), await page.waitForTimeout(500)], two = await deck(page);
  assert.notEqual(Math.round(one.turned), Math.round(two.turned), "it goes round");
  assert.equal(two.arm, "down");
  assert.equal(await page.locator(".tt-time").last().textContent(), "0:12", "as long as Spotify says");
  assert.equal(await page.getByRole("slider", { name: "Volume" }).count(), 0, "and as loud as Spotify has it");
  assert.equal(await page.locator(".clip").count(), 1, "and there is a part to choose");
  keep("spotify-dialog", await page.screenshot());

  await by(page, "button", "Pause").click();
  await at(page, "paused");
  const still = await deck(page);
  await page.waitForTimeout(500);
  assert.deepEqual([(await deck(page)).turned, (await cards(page))[0].on], [still.turned, false]);
  // On Spotify's own card it can be started and stopped as well, and the record goes along.
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__spot.made[0].press());
  await at(page, "playing");
  await page.waitForTimeout(1100);
  await page.evaluate(() => window.__spot.made[0].halt());
  await at(page, "paused");
  await by(page, "button", "Play").click();
  await at(page, "playing");

  // To another place, and so to the end by itself.
  await page.getByRole("slider", { name: "Where in the song", exact: true }).fill("10");
  assert.ok((await cards(page))[0].calls.includes("seek 10"));
  await at(page, "ended");
  await page.waitForTimeout(1000);
  assert.deepEqual([(await deck(page)).arm, (await deck(page)).time], ["rest", "0:00"]);
  await by(page, "button", "Play").click();
  await at(page, "playing");
  await by(page, "button", "Stop").click();
  await at(page, "idle");
  await page.waitForTimeout(700);
  assert.deepEqual([(await cards(page))[0].on, (await deck(page)).arm], [false, "rest"]);
  assert.deepEqual(wrong, []);
});

test("there is one song at a time, whoever plays it, and one can be changed for the other", async () => {
  license(site.bucket, "khat");
  site.later((minutes += 1));
  const { page, spot, wrong } = await atShelf(DESKTOP);
  await card(page, "Khat").click();
  await at(page, "playing");
  assert.deepEqual([await playing(page), spot.length], [["/api/music/khat"], 0], "ours goes first where there is leave");
  await by(page, "button", "Spotify").click();
  await page.waitForFunction(() => window.__spot?.made[0]?.on);
  await at(page, "playing");
  assert.deepEqual(await playing(page), []);
  await by(page, "button", "LOVIQUE").click();
  await page.waitForFunction(() => window.__heard.playing().length === 1);
  assert.deepEqual((await cards(page)).map((c) => [c.on, c.gone]), [[false, true]]);
  await by(page, "button", "The next song").click();
  await page.waitForFunction(() => window.__spot.made[1]?.on);
  await by(page, "button", "The next song").click();
  await page.waitForFunction(() => window.__spot.made[2]?.on);
  assert.deepEqual([await playing(page), (await cards(page)).map((c) => c.on), await page.locator(".spot-seat iframe").count()], [[], [false, false, true], 1]);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__spot.made.every((c) => c.gone && !c.on));
  assert.deepEqual(wrong, []);
});

test("it is chosen, sent by name, and tried out before that with the way back in reach", async () => {
  const { page } = await atShelf(PHONE);
  await card(page, "Khat").click();
  await at(page, "playing");
  await by(page, "button", "Use This Song").click();
  await page.getByText("Navjot Ahuja · on Spotify").waitFor();
  const back = by(page, "button", "Back to wrapping");
  await by(page, "button", "Open it yourself").click();
  await toLetter(page);
  await back.click({ trial: true, timeout: 3000 });
  await shows(page, "playing");
  await page.waitForTimeout(700);
  assert.equal(await uncovered(page), "");
  assert.deepEqual(await misplaced(page), []);
  await back.click({ timeout: 3000 });
  await page.waitForFunction(() => window.__spot.made.every((c) => !c.on));

  const sent = page.waitForResponse((r) => r.url().endsWith("/api/gift") && r.request().method() === "POST");
  await by(page, "button", "Send the picture and make a link").click();
  const { token } = await (await sent).json();
  assert.deepEqual(JSON.parse(site.bucket.kept.get(`g/${token}.json`).bytes).music, { kind: "spotify", id: "khat", track: KHAT, part: null });
  assert.deepEqual(site.bucket.refused, []);
});

test("a part of it is chosen, and that is what is heard before it is sent and after", async () => {
  const { page, wrong } = await atShelf(DESKTOP);
  await card(page, "Khat").click();
  await at(page, "playing");
  const says = () => page.locator(".clip-says dd").allTextContents(), told = async () => (await cards(page)).at(-1).calls;
  assert.deepEqual(await says(), ["0:00.0", "12.0 s", "0:12.0"], "all of it to begin with");
  const from = by(page, "slider", "Where it begins"), to = by(page, "slider", "Where it ends");
  await from.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await at(page, "paused");
  await to.focus();
  for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowLeft");
  assert.deepEqual(await says(), ["0:04.0", "2.5 s", "0:06.5"]);
  assert.equal((await cards(page)).length, 1, "the card stays where it is");
  await by(page, "button", "Play Preview").click();
  await at(page, "playing");
  assert.deepEqual((await told()).slice(-2), ["seek 4", "resume"]);
  assert.equal(await page.locator(".tt-time").last().textContent(), "0:02.5");
  const began = Date.now();
  await at(page, "ended");
  const lasted = Date.now() - began, stopped = await page.evaluate(() => [window.__spot.made[0].on, window.__spot.made[0].at / 1000]);
  assert.ok(lasted > 1500 && lasted < 3300, `it stops by itself, after ${lasted}`);
  assert.ok(!stopped[0] && Math.abs(stopped[1] - 6.5) < 0.4, `where it was told to: ${stopped}`);
  // Again from the same place.
  await by(page, "button", "Play Preview").click();
  await at(page, "playing");
  assert.deepEqual((await told()).slice(-2), ["play", "seek 4"]);
  keep("spotify-part", await page.screenshot());
  assert.equal(await uncovered(page), "");
  await by(page, "button", "Use This Song").click();
  await page.getByText("Navjot Ahuja · 0:04.0 to 0:06.5 · on Spotify").waitFor();
  // It is there to be changed, before anything is asked of Spotify again.
  await by(page, "button", "Change the part").click();
  await page.locator(".clip-says").waitFor();
  assert.deepEqual([await says(), await page.locator(".spot-seat iframe").count()], [["0:04.0", "2.5 s", "0:06.5"], 0]);
  await page.locator(".how-x:visible").click();
  const sent = page.waitForResponse((r) => r.url().endsWith("/api/gift") && r.request().method() === "POST");
  await by(page, "button", "Send the picture and make a link").click();
  const { token } = await (await sent).json(), part = { start: 4, length: 2.5, of: 12 };
  assert.deepEqual(JSON.parse(site.bucket.kept.get(`g/${token}.json`).bytes).music, { kind: "spotify", id: "khat", track: KHAT, part });

  const her = await given({ link: `${site.base}/gift/${token}` });
  await toLetter(her.page);
  await shows(her.page, "playing");
  assert.deepEqual((await cards(her.page))[0].calls, ["play", "seek 4"]);
  await shows(her.page, "ended");
  const end = await her.page.evaluate(() => window.__spot.made[0].at / 1000);
  assert.ok(Math.abs(end - 6.5) < 0.4, `stopped at ${end}`);
  // Pressed on the card, it begins at the beginning of the song, and is taken to the part.
  await her.page.waitForTimeout(1000);
  await her.page.evaluate(() => { window.__spot.made[0].at = 0; window.__spot.made[0].press(); });
  await shows(her.page, "playing");
  await her.page.waitForFunction(() => window.__spot.made[0].calls.filter((c) => c.join(" ") === "seek 4").length === 2);
  assert.deepEqual([wrong, her.wrong], [[], []]);
});

test("of the whole song it is up to a minute from anywhere, and whoever has only a preview hears that", async () => {
  const { page } = await atShelf(PHONE, {}, { long: 200 });
  await card(page, "Khat").click();
  await at(page, "playing");
  const says = () => page.locator(".clip-says dd").allTextContents();
  assert.deepEqual(await says(), ["0:00.0", "30.0 s", "0:30.0"]);
  await by(page, "slider", "Where it ends").focus();
  await page.keyboard.press("End");
  await by(page, "slider", "Go to anywhere in the song").fill("95");
  assert.deepEqual(await says(), ["1:35.0", "60.0 s", "2:35.0"]);
  await by(page, "button", "Play Preview").click();
  await at(page, "playing");
  assert.deepEqual((await cards(page))[0].calls.slice(-2), ["seek 95", "resume"]);
  assert.equal(await uncovered(page), "");
  assert.equal(await overflow(page), 0);
  keep("spotify-part-phone", await page.screenshot());
  const gift = await send({ part: { start: 95, length: 60, of: 200 } });
  const [has, not] = [await given(gift, DESKTOP, { long: 200.4 }), await given(gift, PHONE, { long: 12 })];
  for (const { page: p } of [has, not]) {
    await toLetter(p);
    await shows(p, "playing");
  }
  assert.deepEqual([(await cards(has.page))[0].calls, (await cards(not.page))[0].calls], [["play", "seek 95"], ["play", "seek 95", "seek 0"]]);
  await shows(not.page, "ended");
  assert.equal((await cards(has.page))[0].on, true);
});

test("it begins as the letter is opened, with nothing else touched, and one player shows it from then on", async () => {
  const gift = await send({ voice: true });
  const { page, spot, asked, wrong } = await given(gift, PHONE, { more: MOVING });
  await page.waitForTimeout(700);
  assert.deepEqual([spot.length, await page.locator(".tt").count()], [0, 0], "nothing is asked of Spotify before");
  await page.getByText("It opens with a song, played by Spotify. By opening it, you agree to").waitFor();
  await toLetter(page);
  await page.waitForFunction(() => document.querySelector(".tt-arm")?.dataset.arm === "down", null, { timeout: 1500 });
  await shows(page, "playing");
  assert.equal(await page.evaluate(() => document.querySelector(".gift").dataset.phase), "opening", "before there is a letter to read");
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.evaluate(() => (window.__spot.long = 60));
  await page.waitForTimeout(700);
  assert.equal(await uncovered(page), "");
  await by(page, "button", "Turn to your portrait").waitFor({ timeout: 20000 });
  assert.deepEqual(await misplaced(page), []);
  keep("spotify-letter", await page.screenshot());
  assert.ok(spot.length > 0 && spot.every(({ url, from }) => !url.includes(gift.token) && !from.includes(gift.token)), JSON.stringify(spot));
  assert.ok(!asked.includes(`/api/gift/${gift.token}/music`));

  // The voice quiets it, and it does not come back by itself.
  await page.locator(".gift-voice").getByRole("button", { name: /Play|Listen/ }).first().click();
  await shows(page, "paused");
  assert.equal((await cards(page))[0].on, false);
  await page.waitForFunction(() => window.__heard.playing().length === 0, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  assert.equal((await cards(page))[0].on, false);
  await by(page, "button", "Play").click();
  await shows(page, "playing");

  await toPortrait(page);
  assert.deepEqual((await cards(page)).map((c) => c.on), [true], "the same one, still playing");
  assert.equal(await uncovered(page), "");
  assert.deepEqual(await misplaced(page), []);
  keep("spotify-portrait", await page.screenshot());
  await by(page, "button", "Stop").click();
  await page.waitForFunction(() => !window.__spot.made[0].on && document.querySelector(".tt-arm").dataset.arm === "rest");
  // Opened again, it is as it was left.
  await by(page, "button", "Open the letter again").click();
  await toLetter(page);
  await page.waitForTimeout(1200);
  assert.deepEqual([await cards(page).then((all) => all.some((c) => c.on)), await page.locator(".gift-player").getAttribute("data-at")], [false, "idle"]);
  assert.deepEqual(wrong, []);
});

test("scrolling is only scrolling: it does not begin the song, or begin it again, or move the player", async () => {
  const gift = await send();
  // The card comes while the player is off the screen, where Spotify's frame would wait to be scrolled to.
  const far = await given(gift, { ...PHONE, viewport: { width: 375, height: 667 } }, { slow: 700 });
  await toLetter(far.page);
  await far.page.evaluate(() => { document.querySelector(".gift").style.marginBottom = "1500px"; scrollTo({ top: 1400, behavior: "instant" }); });
  await shows(far.page, "playing");
  assert.ok((await far.page.evaluate(() => document.querySelector(".spot-seat iframe").getBoundingClientRect().bottom)) < 0, "nobody scrolled back to it");

  for (const shape of [PHONE, DESKTOP]) {
    const { page } = await given(gift, shape);
    await toLetter(page);
    await shows(page, "playing");
    await page.evaluate(() => (window.__spot.long = 90));
    await toPortrait(page);
    const stands = () => page.evaluate(() => { const r = document.querySelector(".gift-player").getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round); });
    const roam = async () => {
      for (const [x, y] of [[0, 500], [120, 0], [0, 400], [-120, -300], [0, -900]]) { await page.mouse.wheel(x, y); await page.waitForTimeout(150); }
    };
    const [where, before] = [await stands(), await cards(page)];
    await roam();
    assert.deepEqual([await stands(), await cards(page)], [where, before]);
    await by(page, "button", "Pause").click();
    await shows(page, "paused");
    const quiet = await cards(page);
    await roam();
    await page.waitForTimeout(400);
    assert.deepEqual([await cards(page), await page.locator(".gift-player").getAttribute("data-at")], [quiet, "paused"]);
    await page.context().close();
  }
});

test("the record turns while Spotify is heard and at no other time, and goes on from where it stood", async () => {
  const { page } = await given(await send(), DESKTOP, { more: MOVING, slow: 900 });
  const turns = async () => { const a = (await deck(page)).turned; await page.waitForTimeout(250); return Math.abs((await deck(page)).turned - a) > 0.5; };
  await toLetter(page);
  await shows(page, "loading");
  assert.equal(await turns(), false, "there is no sound yet");
  await shows(page, "playing");
  await page.evaluate(() => (window.__spot.long = 60));
  assert.equal(await turns(), true);
  await page.waitForTimeout(1500);
  await by(page, "button", "Pause").click();
  await page.waitForFunction(() => !window.__spot.made[0].on);
  await page.waitForTimeout(900);
  const stood = await deck(page);
  assert.deepEqual([await turns(), stood.arm], [false, "down"]);
  await by(page, "button", "Play").click();
  await shows(page, "playing");
  const goes = await deck(page), on = ((goes.turned - stood.turned) % 360 + 360) % 360;
  assert.ok(on < 90, `it went on by ${on}`);
  assert.deepEqual((await cards(page)).map(({ calls }) => calls), [["play", "pause", "resume"]]);
  await by(page, "button", "Stop").click();
  await page.waitForFunction(() => document.querySelector(".tt-arm").dataset.arm === "rest", null, { timeout: 1500 });
  await page.waitForTimeout(900);
  assert.deepEqual([await turns(), (await cards(page))[0].on], [false, false]);
});

test("where the browser will not let Spotify begin, there is one thing to press, in sight, and it plays", async () => {
  const gift = await send();
  for (const shape of [{ ...PHONE, viewport: { width: 320, height: 568 } }, DESKTOP]) {
    const { page, ctx } = await visitor(shape).then(async (v) => { await spotify(v.ctx); await v.ctx.addInitScript(() => (window.__spotDeaf = true)); await v.page.goto(gift.link); return v; });
    await toLetter(page);
    await shows(page, "blocked");
    const tap = await by(page, "button", "Tap to Play").boundingBox(), { height } = page.viewportSize();
    assert.ok(tap.y > 0 && tap.y + tap.height < height && tap.height >= 44, JSON.stringify(tap));
    assert.equal((await deck(page)).arm, "rest");
    assert.deepEqual(await crowded(page), []);
    keep(`spotify-blocked-${page.viewportSize().width}`, await page.screenshot());
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".gift-player").getAttribute("data-at"), "blocked");
    await page.evaluate(() => (window.__spot.deaf = false));
    await by(page, "button", "Tap to Play").click();
    await shows(page, "playing");
    await ctx.close();
  }
});

test("before its day and behind its passcode nothing is said of it, and it goes when the gift goes", async () => {
  const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const [shut, locked, one, two] = [await send({ capsule: { date: day, time: "12:00", zone: "UTC" } }), await send({ passcode: "petal" }), await send(), await send()];
  for (const { link } of [shut, locked]) assert.doesNotMatch(await (await fetch(link)).text(), new RegExp(`Khat|Navjot|covers/khat|${KHAT}`));
  const [her, him] = [await given(one, DESKTOP), await given(two, DESKTOP)];
  for (const { page } of [her, him]) {
    await toLetter(page);
    await shows(page, "playing");
    await page.evaluate(() => (window.__spot.long = 90));
  }
  await one.withdraw();
  await her.page.waitForFunction(() => window.__spot.made.every((c) => c.gone && !c.on), null, { timeout: 15000 });
  assert.equal(await her.page.locator(".spot-seat iframe").count(), 0);
  await her.page.getByText("The song is no longer here.").waitFor();
  await her.page.locator(".tt-play").click();
  await her.page.waitForTimeout(500);
  assert.equal((await cards(her.page)).some((c) => c.on), false, "and cannot be started again");
  assert.equal((await cards(him.page))[0].on, true, "nobody else's does");
  site.later(minutes + 61);
  await him.page.waitForFunction(() => window.__spot.made.every((c) => c.gone && !c.on), null, { timeout: 15000 });
  site.later(minutes + 3 * 24 * 60);
  const then = await given(shut);
  await toLetter(then.page);
  await shows(then.page, "playing");
  site.later(minutes);
});

test("when Spotify cannot be reached, or the browser will not let it begin, that is what is said", async () => {
  const { page, spot, ctx } = await atShelf(DESKTOP, {}, { down: true });
  await card(page, "Khat").click();
  await at(page, "trouble");
  await page.getByText("Spotify did not answer.").waitFor();
  assert.equal((await deck(page)).arm, "rest");
  // Half of it comes, which is no better, and does not stand in the way of the next try.
  Object.assign(spot, { down: false, half: true });
  await by(page, "button", "Play").click();
  await at(page, "loading");
  await at(page, "trouble");
  spot.half = false;
  await by(page, "button", "Play").click();
  await at(page, "playing");
  // Held back: it is never said to play, and pressing the card itself still starts it.
  await page.evaluate(() => (window.__spot.deaf = true));
  await by(page, "button", "The next song").click();
  await at(page, "loading");
  await at(page, "blocked");
  await page.getByText("Press play on the Spotify card.").waitFor();
  await page.evaluate(() => window.__spot.made.at(-1).press());
  await at(page, "playing");
  await ctx.close();
});

test("a slow line is waited for", async () => {
  const { page, ctx } = await atShelf(DESKTOP, {}, { slow: 18000 });
  await card(page, "Khat").click();
  await at(page, "loading");
  await page.waitForTimeout(16500);
  await at(page, "loading");
  await at(page, "playing");
  await ctx.close();
});

test("at every width the card and the player are in sight, whole and apart", async () => {
  const gift = await send();
  await byThrees(WIDTHS, async (width, height) => {
    const shape = width < 700 ? { ...PHONE, viewport: { width, height } } : { viewport: { width, height } };
    const { page } = await given(gift, shape);
    await toLetter(page);
    await shows(page, "playing");
    await page.evaluate(() => (window.__spot.long = 60));
    await by(page, "button", "Turn to your portrait").waitFor({ timeout: 20000 });
    assert.deepEqual(await misplaced(page), [], `letter ${width}`);
    assert.equal(await uncovered(page), "", `letter ${width}`);
    keep(`spotify-letter-${width}`, await page.screenshot());
    await toPortrait(page);
    await page.waitForTimeout(500);
    assert.deepEqual(await misplaced(page), [], `gift ${width}`);
    assert.deepEqual(await crowded(page), [], `gift ${width}`);
    assert.equal(await uncovered(page), "", `gift ${width}`);
    assert.equal(await overflow(page), 0, `gift ${width}`);
    keep(`spotify-gift-${width}`, await page.screenshot());
    await page.context().close();

    const choosing = await atShelf(shape);
    await card(choosing.page, "Khat").click();
    await at(choosing.page, "playing");
    await choosing.page.waitForTimeout(400);
    assert.equal(await uncovered(choosing.page), "", `dialog ${width}`);
    assert.deepEqual(await crowded(choosing.page), [], `dialog ${width}`);
    assert.equal(await overflow(choosing.page), 0, `dialog ${width}`);
    keep(`spotify-dialog-${width}`, await choosing.page.screenshot());
    await choosing.page.context().close();
  });
});
