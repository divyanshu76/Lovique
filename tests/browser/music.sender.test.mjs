/**
 * Choosing a song: the shelf, the record player, and a file of one's own.
 *
 * Run with `npm run test:music`, after `npm run build`. TEST_LOOK=some/folder
 * leaves pictures behind.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { ART, DESKTOP, KNOWN, PHONE, PLAY, license, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";
import { WIDTHS, byThrees, crowd, crowded, deck, keep, listening, overflow, playing, sound } from "./people.mjs";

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
  site.later((minutes += 1)); // what the server remembers of the library is old by then
  await leave();
});

const TWENTY = Object.keys(KNOWN);
/** As if leave had been given for these songs. */
function agree(what, art) {
  for (const [id, allows] of Object.entries(what)) license(site.bucket, id, allows, art);
  site.later((minutes += 1));
}

const by = (page, role, name) => page.getByRole(role, { name, exact: typeof name === "string" });
const MOVING = { reducedMotion: "no-preference" };
/** To the wrapping table, with the song switched on. */
async function atTable(shape, more) {
  const v = await visitor(shape, more);
  await v.ctx.addInitScript(listening);
  await wrap(v.page, site.base, photo);
  await by(v.page, "switch", "A Song for the Two of You").click();
  return v;
}
const shelf = (page) => by(page, "button", "Choose a love song").click();
const at = (page, state) => page.waitForFunction((s) => document.querySelector(".tt")?.dataset.at === s, state, { timeout: 15000 });
const pick = (page, name, buffer = sound(name), as = name) =>
  page.locator('dialog input[type="file"]').setInputFiles({ name: as, mimeType: "audio/mpeg", buffer: Buffer.from(buffer) });
const chosen = (page) => page.locator(".song-choice .song-title").allTextContents();

test("all twenty are on the shelf, are found, and none pretends to play", async () => {
  const { page, asked, wrong } = await atTable(DESKTOP);
  await shelf(page);
  await by(page, "heading", "Choose Your Love Song").waitFor();
  await page.getByText("Some feelings deserve their own melody.").waitFor();
  assert.equal(await page.locator(".song").count(), 23);
  assert.equal(await page.locator('.song[data-can="false"]').count(), 20);
  assert.equal(await page.locator('.song[data-can="false"]').getByText("Not available to play").count(), 20);
  assert.equal(await page.locator('.song[data-can="false"]').getByText("Preview").count(), 0);
  keep("shelf-desktop", await page.screenshot());

  await by(page, "button", /Tum Hi Ho/).click();
  await page.getByText("We do not have the rights to play this recording").waitFor();
  assert.equal(await page.locator(".tt").count(), 0, "no player for what cannot be played");
  assert.deepEqual(await playing(page), []);
  assert.ok(!asked.some((p) => p.startsWith("/api/music/") || p.startsWith("/music/")), "and nothing was fetched");

  const find = page.getByRole("searchbox");
  await find.fill("brahmastra");
  assert.deepEqual(await page.locator(".song .song-title").allTextContents(), ["Kesariya"]);
  await find.fill("nothing like it");
  await page.getByText("No song like that here").waitFor();
  await find.fill("");
  await by(page, "button", "Timeless").click();
  const some = await page.locator(".song").count();
  assert.ok(some > 2 && some < 23, String(some));
  await by(page, "button", "All").click();
  await page.keyboard.press("Escape");
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  assert.deepEqual(await chosen(page), [], "looking is not choosing");
  assert.deepEqual(wrong, []);
});

test("the record turns, the needle follows the music, and every control does what it says", async () => {
  const { page, wrong } = await atTable(DESKTOP, MOVING);
  await shelf(page);
  await by(page, "button", /First Rain/).click();
  await at(page, "playing");
  await page.waitForTimeout(1500);
  const one = await deck(page);
  assert.equal(one.arm, "down");
  assert.ok(Math.abs(one.round - 1) < 0.01 && Math.abs(one.radius - 130) < 1, "a round record");
  assert.ok(one.fromMiddle < 123 && one.fromMiddle > 118, `on the outer groove: ${one.fromMiddle}`);
  await page.waitForTimeout(400);
  const two = await deck(page);
  assert.notEqual(Math.round(one.turned), Math.round(two.turned), "it goes round");
  assert.equal((await playing(page)).length, 1);

  // Paused: silent, still, and the needle lifted where it was.
  await by(page, "button", "Pause").click();
  await at(page, "paused");
  await page.waitForTimeout(1200);
  const three = await deck(page);
  await page.waitForTimeout(400);
  const four = await deck(page);
  assert.equal(three.turned, four.turned, "it has stopped");
  assert.equal(three.time, four.time);
  assert.equal(four.arm, "up");
  assert.deepEqual(await playing(page), []);

  // Half way through is half way in.
  const line = page.getByRole("slider", { name: "Where in the song" });
  await line.fill("34");
  await page.waitForTimeout(1100);
  assert.equal((await deck(page)).time, "0:34");
  const half = (await deck(page)).fromMiddle;
  assert.ok(half > 84 && half < 94, String(half));

  // Mute and volume are the element's own.
  await by(page, "button", "Play").click();
  await at(page, "playing");
  await by(page, "button", "Mute").click();
  assert.equal(await page.evaluate(() => window.__heard.now().muted), true);
  await page.getByRole("slider", { name: "Volume" }).fill("0.4");
  assert.deepEqual(await page.evaluate(() => [window.__heard.now().muted, window.__heard.now().volume]), [false, 0.4]);

  // Off is off, whatever is pressed. On again goes on from where it was cut short.
  const power = by(page, "switch", "Music");
  await power.click();
  await at(page, "paused");
  assert.ok(await by(page, "button", "Play").isDisabled());
  await page.waitForTimeout(1100);
  const off = await deck(page);
  assert.equal(off.arm, "rest");
  assert.ok(off.fromMiddle > 140, "off the record");
  assert.deepEqual(await playing(page), []);
  await power.click();
  await at(page, "playing");

  // At the end everything stops, and goes back to where it began.
  await line.fill("67.6");
  await at(page, "ended");
  await page.waitForTimeout(1300);
  const end = await deck(page);
  await page.waitForTimeout(300);
  assert.equal((await deck(page)).turned, end.turned, "no turning for show");
  assert.deepEqual([end.time, end.arm], ["0:00", "rest"]);
  await by(page, "button", "Play it from the beginning").click();
  await at(page, "playing");

  // The next record, and back round.
  await by(page, "button", "The next song").click();
  await at(page, "playing");
  assert.equal(await page.locator(".tt-title").textContent(), "Moonlight, Folded");
  assert.equal((await playing(page)).length, 1, "one at a time");
  await by(page, "button", "The song before").click();
  await by(page, "button", "The song before").click();
  await at(page, "playing");
  assert.equal(await page.locator(".tt-title").textContent(), "The Long Way to You");
  assert.deepEqual(await playing(page), ["/music/the-long-way-to-you.m4a"]);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  assert.deepEqual(await playing(page), [], "and shutting the window is silence");
  assert.deepEqual(wrong, []);
});

test("only Use this song chooses one; every other way out leaves things as they were", async () => {
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await by(page, "button", "Missing you").click();
  const first = page.locator('.song[data-can="true"] .song-card').first();
  const name = await first.locator(".song-title").textContent();
  await first.click();
  await at(page, "playing");
  await by(page, "button", "Change song").click();
  assert.deepEqual(await playing(page), []);
  assert.equal(await by(page, "button", "Missing you").getAttribute("aria-pressed"), "true", "the shelf is as it was left");
  await first.click();
  // Pressed as fast as anybody can, it is still chosen once.
  await by(page, "button", "Use this song").dblclick().catch(() => {});
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  assert.deepEqual(await chosen(page), [name]);
  assert.deepEqual(await playing(page), []);
  assert.equal(await page.locator(".wrap-preview .on-label .song-title").textContent(), name, "and it is on the preview");
  assert.equal(await page.getByLabel("Who it is for").inputValue(), "Mira", "the form is as it was");

  await by(page.locator(".song-choice"), "button", "Change song").click();
  await page.locator('.song[data-chosen="true"]').getByText("Chosen").waitFor();
  await page.locator('.song[data-chosen="false"][data-can="true"] .song-card').first().click();
  await at(page, "playing");
  await by(page, "button", "Cancel").click();
  await by(page, "heading", "Choose Your Love Song").waitFor();
  assert.deepEqual(await playing(page), []);
  await by(page, "button", "Close").click();
  assert.deepEqual(await chosen(page), [name], "cancelled, so the one before");

  // What the sender opens to try is what will be opened.
  await page.getByRole("button", { name: /Open it yourself/ }).click();
  await by(page, "button", "Tap to open your letter").click();
  await page.locator('.gift-music[data-at="playing"]').waitFor();
  assert.equal((await playing(page)).length, 1);
  await page.locator(".gift-back button, button.gift-back").first().click();
  await by(page, "switch", "A Song for the Two of You").waitFor();
  assert.deepEqual(await playing(page), [], "leaving it is silence");
  assert.deepEqual(await chosen(page), [name]);
  await by(page, "button", "Remove it").click();
  assert.deepEqual(await chosen(page), []);
});

test("a file of one's own is played from memory and sent only with the gift", async () => {
  const { page, asked, wrong } = await atTable(DESKTOP);
  await shelf(page);
  const before = asked.length;
  await pick(page, "tagged.mp3");
  await page.locator(".tt").waitFor();
  assert.equal(await page.locator(".tt-title").textContent(), "Evening Walk");
  assert.equal(await page.locator(".tt-line").textContent(), "The Testers");
  assert.ok((await page.locator(".tt .vinyl-label img").getAttribute("src")).startsWith("blob:"), "its own picture on the label");
  await by(page, "button", "Play").click();
  await at(page, "playing");
  await page.waitForTimeout(800);
  keep("device-player", await page.screenshot());
  assert.ok(await by(page, "button", "Use this song").isDisabled(), "not before they say it is theirs to share");
  await page.getByLabel(/I made this recording/).check();
  await by(page, "button", "Use this song").click();
  assert.deepEqual(await chosen(page), ["Evening Walk"]);
  assert.deepEqual(asked.slice(before).filter((p) => p.startsWith("/api")), [], "and nothing has been sent");
  await page.getByText("cannot confirm for your own files").waitFor();
  assert.equal(await page.getByLabel(/Include the soundtrack/).count(), 0);

  await by(page, "button", "Send the picture and make a link").click();
  await page.getByText("Your gift is ready").waitFor();
  assert.equal(site.bucket.keys("music/gift/").length, 1);
  assert.doesNotMatch(String(site.bucket.kept.get(site.bucket.keys("music/gift/")[0]).bytes), /buyer@example/);
  // Letting go of it lets go of the memory as well.
  await by(page, "button", "Remove it").click();
  assert.equal(await page.evaluate(() => window.__heard.held()), 0);
  assert.deepEqual(wrong, []);
});

test("every kind that plays is taken, and what is wrong with the rest is said", async () => {
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  for (const name of ["tagged.m4a", "vorbis.ogg", "voice.ogg", "live.webm"]) {
    await pick(page, name, undefined, `Our_song.${name.split(".")[1]}`);
    await page.locator(".tt").waitFor();
    assert.equal(await page.locator(".tt-title").textContent(), name === "tagged.m4a" ? "Evening Walk" : "Our song");
    assert.equal(await page.getByText("Some phones cannot play this kind of file").count(), name === "tagged.m4a" ? 0 : 1, name);
    await by(page, "button", "Play").click();
    await at(page, "playing");
    await by(page, "button", "Change song").click();
  }
  // Three megabytes of nothing after the song are not part of the song.
  await pick(page, "x", Buffer.concat([sound("tagged.mp3"), Buffer.alloc(3 * 1024 * 1024)]), "song.mp3");
  await page.locator(".tt").waitFor();
  await by(page, "button", "Change song").click();
  // The right beginning and then rubbish: only trying to play it tells.
  const hollow = Buffer.from(sound("tagged.m4a"));
  hollow.fill(0xaa, hollow.indexOf("mdat") + 4, hollow.indexOf("mdat") + 20000);
  for (const [bytes, says] of [
    [Buffer.alloc(0), /empty/],
    [Buffer.from("not a song at all"), /not a song/],
    [sound("film.mp4"), /not a song/],
    [sound("long.mp3"), /1:35 long.*90 seconds/],
    [sound("tagged.mp3").subarray(0, 900), /not a song|damaged/],
    [Buffer.concat([sound("tagged.m4a"), Buffer.from([0, 48, 0, 0]), Buffer.from("mdat"), Buffer.alloc(3 * 1024 * 1024 - 8)]), /3\.0 MB.*2\.5 MB/],
    [Buffer.alloc(11 * 1024 * 1024), /11\.0 MB.*2\.5 MB/],
  ]) {
    await pick(page, "x", bytes, "song.mp3");
    await page.locator('dialog [role="alert"]', { hasText: says }).waitFor({ timeout: 12000 });
    assert.equal(await page.locator(".tt").count(), 0);
  }
  await pick(page, "x", hollow, "song.m4a");
  await page.locator('dialog [role="alert"]', { hasText: /damaged/ }).waitFor({ timeout: 12000 }).catch(() => assert.fail("a hollow file was taken"));
  assert.equal(await page.evaluate(() => window.__heard.held()), 0, "nothing is held on to");
  assert.deepEqual(site.bucket.keys("music/gift/").length <= 1, true);
});

test("a song that there is leave for moves up to where it can be played", async () => {
  agree({ kesariya: PLAY });
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await page.locator('.song[data-can="true"]', { hasText: "Kesariya" }).locator(".song-card").click();
  await at(page, "playing");
  assert.deepEqual(await playing(page), ["/api/music/kesariya"]);
  await by(page, "button", "Use this song").click();
  await page.getByText("do not have for it").waitFor();
  assert.equal(await page.getByLabel(/Include the soundtrack/).count(), 0, "playing it is not leave to film it");
});

test("a song that there is leave to film as well is offered for the video", async () => {
  agree({ kesariya: [...PLAY, "sync"] });
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await page.locator('.song[data-can="true"]', { hasText: "Kesariya" }).locator(".song-card").click();
  await at(page, "playing");
  await by(page, "button", "Use this song").click();
  await page.getByLabel(/Include the soundtrack/).waitFor();
});

test("with leave for all twenty, every one plays on the same record player", async () => {
  const { page: first } = await atTable(DESKTOP);
  await shelf(first);
  const ids = await first.evaluate(() => fetch("/api/music").then((r) => r.json()).then((s) => Object.keys(s.licensed)));
  assert.deepEqual(ids, []);
  agree(Object.fromEntries(TWENTY.map((id) => [id, PLAY])));
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await page.waitForFunction(() => document.querySelectorAll('.song[data-can="true"]').length === 23);
  assert.equal(await page.getByText("Not available to play").count(), 0);
  assert.equal(await by(page, "heading", "Bollywood love songs").count(), 0);
  keep("shelf-licensed", await page.screenshot());
  await page.locator('.song', { hasText: "Tum Hi Ho" }).locator(".song-card").click();
  const heard = [];
  for (const id of TWENTY) {
    // The needle comes down on each, and it is this one that is heard.
    await page.waitForFunction((src) => window.__heard.playing().includes(src), `/api/music/${id}`, { timeout: 15000 });
    await at(page, "playing");
    assert.deepEqual(await playing(page), [`/api/music/${id}`]);
    assert.equal(await page.locator(".tt svg, .tt canvas").count() > 0, true);
    heard.push(id);
    await by(page, "button", /next/i).click();
  }
  assert.equal(heard.length, 20);
});

test("its own artwork is on the card and the record, and the drawn one where it does not come", async () => {
  agree({ kesariya: PLAY }, ART);
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  const card = page.locator('.song[data-can="true"]', { hasText: "Kesariya" });
  const shown = (within) => page.waitForFunction((s) => document.querySelector(s)?.naturalWidth > 0, `${within} img.song-art`, { timeout: 8000 });
  await shown('.song[data-can="true"]');
  await card.locator(".song-card").click();
  await at(page, "playing");
  await shown(".vinyl-label");
  assert.match(await page.locator(".vinyl-label img").getAttribute("src"), /^\/api\/music\/kesariya\/cover\?/);
  keep("player-artwork", await page.screenshot());

  const { page: other } = await atTable(DESKTOP);
  await other.route("**/cover?*", (r) => r.fulfill({ status: 404 }));
  await shelf(other);
  await other.locator('.song[data-can="true"]', { hasText: "Kesariya" }).locator("svg.song-art").waitFor();
});

test("a song for some countries says so before it is chosen", async () => {
  agree({ kesariya: PLAY });
  const { page } = await atTable(PHONE);
  await page.route("**/api/music", (r) => r.fulfill({ json: { licensed: { kesariya: { title: "Kesariya", film: "Brahmāstra", by: "Arijit Singh", seconds: 6, sync: false, where: ["IN", "NP"] } } } }));
  await shelf(page);
  await page.locator('.song[data-can="true"]', { hasText: "Kesariya" }).locator(".song-card").click();
  await page.getByText("This song can only be played in India and Nepal. Opened anywhere else, your gift will have no music.").waitFor();
  assert.equal(await overflow(page), 0);
  keep("player-countries", await page.screenshot());
});

test("at every width the player fits, stays round and keeps its buttons apart", async () => {
  await byThrees(WIDTHS, async (width, height) => {
    const { page } = await atTable(width < 700 ? { ...PHONE, viewport: { width, height } } : { viewport: { width, height } });
    await shelf(page);
    await page.waitForTimeout(250);
    keep(`shelf-${width}`, await page.screenshot());
    const wide = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e.scrollWidth - e.clientWidth; }, sel);
    assert.equal(await wide(".songs-sheet"), 0, `shelf ${width}`);
    await by(page, "button", /The Long Way to You/).click();
    await at(page, "playing");
    await page.waitForTimeout(250);
    keep(`player-${width}`, await page.screenshot());
    assert.equal(await wide(".songs-sheet"), 0, `player ${width}`);
    assert.equal(await overflow(page), 0, String(width));
    const d = await deck(page);
    assert.ok(Math.abs(d.round - 1) < 0.01, `${width}: round`);
    assert.ok(d.fromMiddle > 115 && d.fromMiddle < 124, `${width}: the needle is at ${d.fromMiddle}`);
    assert.deepEqual(await crowded(page), [], String(width));
    await page.context().close();
  });
});
