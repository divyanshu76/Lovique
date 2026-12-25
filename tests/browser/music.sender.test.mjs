/**
 * Choosing a song and which part of it: the shelf, the record player, the two
 * handles, and a file of one's own.
 *
 * Run with `npm run test:music`, after `npm run build`. TEST_LOOK=some/folder
 * leaves pictures behind.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, KNOWN, PHONE, PLAY, license, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";
import { WIDTHS, byThrees, crowd, crowded, deck, keep, listening, overflow, pitch, playing, sound } from "./people.mjs";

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

const ELEVEN = ["dilruba-dilnasheen", "barsaat", "alfaaz", "arz-kiya-hai", "bairan", "gehra-hua", "khat", "jo-tum-mere-ho", "guzarish", "tu-mil-jaaye", "kalyani"];
/** As if leave had been given for these songs. */
function agree(...ids) {
  for (const id of ids) license(site.bucket, id);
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
const card = (page, title) => page.locator('.song[data-can="true"]', { hasText: title }).locator(".song-card");
/** Start, how long, end: as they are written under the picture of the song. */
const says = (page) => page.locator(".clip-says dd").allTextContents();
const all = (page) => page.getByRole("slider", { name: "Go to anywhere in the song" });
const grip = (page, name) => page.getByRole("slider", { name, exact: true });
/** Take hold of something, move it this far, and let go. */
async function drag(page, slider, by, { over = 0, hold } = {}) {
  await slider.scrollIntoViewIfNeeded();
  const b = await slider.boundingBox();
  const x = b.x + b.width / 2 + over, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by / 2, y, { steps: 4 });
  await page.mouse.move(x + by, y, { steps: 4 });
  await hold?.();
  await page.mouse.up();
}
const perSecond = (page) => page.evaluate(() => document.querySelector(".clip-strip").getBoundingClientRect().width / 90);

test("all eleven are on the shelf, are found, and none pretends to play", async () => {
  const { page, asked, wrong } = await atTable(DESKTOP);
  await shelf(page);
  await by(page, "heading", "Choose Your Love Song").waitFor();
  await page.getByText("Some feelings deserve their own melody.").waitFor();
  assert.deepEqual(await page.locator(".song .song-title").allTextContents(), ELEVEN.map((id) => KNOWN[id].title));
  assert.deepEqual(await page.locator(".song .song-film").allTextContents(), ELEVEN.map((id) => KNOWN[id].artist));
  // Said of each once the server has answered, and not before.
  const cannot = page.locator('.song[data-can="false"]').getByText("Not available to play");
  await cannot.last().waitFor();
  assert.equal(await cannot.count(), 11);
  assert.equal(await page.locator(".song").getByText("Preview").count(), 0);
  await by(page, "heading", "Choose from device").waitFor();
  // Each has a picture, and no two are the same.
  for (const c of await page.locator(".song").all()) await c.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll(".song img")].every((i) => i.naturalWidth === 480));
  const art = await page.locator(".song img").evaluateAll((a) => a.map((i) => new URL(i.src).pathname));
  assert.deepEqual(art, ELEVEN.map((id) => `/covers/${id}.webp`));
  await page.locator(".songs-sheet").evaluate((e) => (e.scrollTop = 0));
  keep("shelf-desktop", await page.screenshot());

  await page.locator(".song-card", { hasText: "Gehra Hua" }).click();
  await page.getByText("We do not have the rights to play this recording").waitFor();
  assert.equal(await page.locator(".tt").count(), 0, "no player for what cannot be played");
  assert.deepEqual(await playing(page), []);
  assert.ok(!asked.some((p) => p.startsWith("/api/music/") || p.startsWith("/music/")), "and nothing was fetched");

  const find = page.getByRole("searchbox");
  await find.fill("anuv jain");
  assert.deepEqual(await page.locator(".song .song-title").allTextContents(), ["Arz Kiya Hai", "Jo Tum Mere Ho"]);
  await find.fill("tum hi ho");
  await page.getByText("No song like that here").waitFor();
  await find.fill("");
  await by(page, "button", "Missing you").click();
  const some = await page.locator(".song").count();
  assert.ok(some > 2 && some < 11, String(some));
  await by(page, "button", "All").click();
  await page.keyboard.press("Escape");
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  assert.deepEqual(await chosen(page), [], "looking is not choosing");
  assert.deepEqual(wrong, []);
});

test("the record turns, the needle follows the music, and every control does what it says", async () => {
  agree("khat", "guzarish", "barsaat");
  const { page, wrong } = await atTable(DESKTOP, MOVING);
  await shelf(page);
  await card(page, "Khat").click();
  await at(page, "playing");
  await page.waitForTimeout(1500);
  const one = await deck(page);
  assert.equal(one.arm, "down");
  assert.ok(Math.abs(one.round - 1) < 0.01 && Math.abs(one.radius - 130) < 1, "a round record");
  assert.ok(one.fromMiddle < 123 && one.fromMiddle > 116, `on the outer groove: ${one.fromMiddle}`);
  await page.waitForTimeout(400);
  const two = await deck(page);
  assert.notEqual(Math.round(one.turned), Math.round(two.turned), "it goes round");
  assert.equal((await playing(page)).length, 1);
  assert.match(await page.locator(".tt .vinyl-label img").getAttribute("src"), /covers\/khat\.webp$/, "the card's own picture on the label");

  // Paused: silent, and still at once, with the needle lifted where it was.
  await by(page, "button", "Pause").click();
  await at(page, "paused");
  const three = await deck(page);
  await page.waitForTimeout(150);
  const four = await deck(page);
  assert.equal(three.turned, four.turned, "it stopped with the music");
  assert.equal(three.time, four.time);
  assert.equal(four.arm, "up");
  assert.deepEqual(await playing(page), []);

  // Half way through is half way in.
  const line = page.getByRole("slider", { name: "Where in the song", exact: true });
  await line.fill("12.5");
  await page.waitForTimeout(1100);
  assert.equal((await deck(page)).time, "0:12");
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
  await line.fill("24.6");
  await at(page, "ended");
  await page.waitForTimeout(1300);
  const end = await deck(page);
  await page.waitForTimeout(300);
  assert.equal((await deck(page)).turned, end.turned, "no turning for show");
  assert.deepEqual([end.time, end.arm], ["0:00", "rest"]);
  await by(page, "button", "Play it from the beginning").click();
  await at(page, "playing");

  // The next record, and back round. They are as loud as the last one was made.
  await by(page, "button", "The next song").click();
  await at(page, "playing");
  assert.equal(await page.locator(".tt-title").textContent(), "Guzarish");
  assert.equal(await page.evaluate(() => window.__heard.now().volume), 0.4);
  assert.equal((await playing(page)).length, 1, "one at a time");
  await by(page, "button", "The song before").click();
  await by(page, "button", "The song before").click();
  await at(page, "playing");
  assert.equal(await page.locator(".tt-title").textContent(), "Barsaat");
  assert.deepEqual(await playing(page), ["/api/music/barsaat"]);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  assert.deepEqual(await playing(page), [], "and shutting the window is silence");
  assert.deepEqual(wrong, []);
});

test("the part is slid, lengthened and shortened by hand, and never past what it may be", async () => {
  agree("khat");
  const { page, wrong } = await atTable(DESKTOP);
  await shelf(page);
  await card(page, "Khat").click();
  await at(page, "playing");
  assert.deepEqual(await says(page), ["0:00.0", "25.0 s", "0:25.0"], "twenty-five seconds to begin with");
  await page.getByText("30 seconds maximum").waitFor();

  // Somewhere in the middle, in one press on the whole of it. What was playing is not chosen any more.
  await all(page).fill("40");
  assert.deepEqual(await says(page), ["0:40.0", "25.0 s", "1:05.0"]);
  assert.deepEqual(await playing(page), []);
  assert.equal((await deck(page)).at, "idle");

  const k = await perSecond(page);
  await drag(page, grip(page, "Slide the part along the song"), k * 6);
  assert.deepEqual((await says(page))[1], "25.0 s", "slid, it is as long as it was");
  const [slid] = await says(page);
  assert.ok(Math.abs(Number(slid.slice(2)) - 46) < 0.4, slid);
  // The very end of it, however far it is pulled, is thirty from the start.
  await drag(page, grip(page, "Where it ends"), k * 20, { over: -8 });
  assert.equal((await says(page))[1], "30.0 s");
  assert.equal(await page.locator(".clip-limit").getAttribute("data-full"), "true");
  keep("part-thirty", await page.screenshot());
  await drag(page, grip(page, "Where it begins"), k * 40, { over: 8 });
  assert.equal((await says(page))[1], "10.0 s", "and ten is the least");
  await drag(page, grip(page, "Where it begins"), -k * 5, { over: 8 });
  assert.ok(Math.abs(parseFloat((await says(page))[1]) - 15) < 0.4, (await says(page))[1]);
  // Off either end of the song it does not go.
  await all(page).fill(await all(page).getAttribute("max"));
  assert.equal((await says(page))[2], "1:30.0");
  await drag(page, grip(page, "Slide the part along the song"), k * 30);
  assert.equal((await says(page))[2], "1:30.0");
  await drag(page, grip(page, "Where it ends"), k * 10, { over: -8 });
  assert.equal((await says(page))[2], "1:30.0");

  // From the keyboard: half a second, five seconds, and as far as it goes.
  await by(page, "button", "Reset").click();
  assert.deepEqual(await says(page), ["0:00.0", "25.0 s", "0:25.0"]);
  const end = grip(page, "Where it ends"), body = grip(page, "Slide the part along the song");
  await end.focus();
  for (const key of ["ArrowRight", "ArrowRight", "PageDown"]) await page.keyboard.press(key);
  assert.deepEqual(await says(page), ["0:00.0", "21.0 s", "0:21.0"]);
  assert.deepEqual([await end.getAttribute("aria-valuemin"), await end.getAttribute("aria-valuemax"), await end.getAttribute("aria-valuetext")], ["10", "30", "0:21.0"]);
  await page.keyboard.press("End");
  assert.equal((await says(page))[1], "30.0 s");
  await body.focus();
  await page.keyboard.press("PageUp");
  assert.deepEqual(await says(page), ["0:05.0", "30.0 s", "0:35.0"]);
  await page.keyboard.press("End");
  assert.deepEqual(await says(page), ["1:00.0", "30.0 s", "1:30.0"]);
  await page.keyboard.press("Home");
  assert.deepEqual(await says(page), ["0:00.0", "30.0 s", "0:30.0"]);
  assert.deepEqual(wrong, []);
});

test("what is heard is the part that was chosen: it begins there, goes on after a pause, and stops there", async () => {
  agree("khat");
  const { page, asked, wrong } = await atTable(DESKTOP);
  await shelf(page);
  await card(page, "Khat").click();
  await at(page, "playing");
  // Ten, twenty-five and thirty seconds, from three places. How high the tone is says where in the song it is.
  for (const [start, length] of [[40, 25], [60, 30], [75.5, 10]]) {
    await by(page, "button", "Reset").click();
    const end = grip(page, "Where it ends");
    await end.focus();
    await page.keyboard.press(length === 30 ? "End" : length === 10 ? "Home" : "PageUp");
    if (length === 25) await page.keyboard.press("PageDown");
    await all(page).fill(String(start));
    assert.equal((await says(page))[1], `${length.toFixed(1)} s`);
    await by(page, "button", "Play Preview").click();
    await at(page, "playing");
    const [first, long] = await pitch(page, 0.3);
    assert.ok(Math.abs(first - start - 0.3) < 0.35, `${start}: it begins at ${first}`);
    assert.ok(Math.abs(long - length) < 0.12, `${length}: it lasts ${long}`);
    const [last] = await pitch(page, length - 0.5);
    assert.ok(Math.abs(last - (start + length - 0.5)) < 0.35, `${start} for ${length}: near the end it is at ${last}`);
    // Pause, go on, go to another place, and let it run out.
    await by(page, "button", "Pause Preview").click();
    await at(page, "paused");
    const was = await page.locator(".tt-time").first().textContent();
    await by(page, "button", "Play Preview").click();
    await at(page, "playing");
    assert.equal(await page.locator(".tt-time").first().textContent(), was, "it goes on from where it was");
    await page.getByRole("slider", { name: "Where in the song", exact: true }).fill(String(length - 1.2));
    await at(page, "ended");
    assert.deepEqual(await playing(page), []);
    await by(page, "button", "Play Preview").waitFor();
  }
  assert.ok(asked.filter((p) => p.startsWith("/api/music/")).length >= 4);
  assert.deepEqual(wrong, []);
});

test("only Use This Song chooses one; every other way out leaves things as they were", async () => {
  agree("khat", "bairan", "guzarish");
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await by(page, "button", "Missing you").click();
  await card(page, "Khat").click();
  await at(page, "playing");
  await by(page, "button", "Cancel").click();
  assert.deepEqual(await playing(page), []);
  assert.equal(await by(page, "button", "Missing you").getAttribute("aria-pressed"), "true", "the shelf is as it was left");
  await card(page, "Khat").click();
  await all(page).fill("41.5");
  // Pressed as fast as anybody can, it is still chosen once.
  await by(page, "button", "Use This Song").dblclick().catch(() => {});
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  assert.deepEqual(await chosen(page), ["Khat"]);
  await page.locator(".song-choice").getByText("Navjot Ahuja \u00b7 0:41.5 to 1:06.5").waitFor();
  assert.deepEqual(await playing(page), []);
  assert.equal(await page.locator(".wrap-preview .on-label .song-title").textContent(), "Khat", "and it is on the preview");
  assert.equal(await page.getByLabel("Who it is for").inputValue(), "Mira", "the form is as it was");

  // The part can be changed without choosing the song again, and opens as it was left.
  await by(page, "button", "Change the part").click();
  await page.locator(".tt").waitFor();
  assert.deepEqual(await says(page), ["0:41.5", "25.0 s", "1:06.5"]);
  await all(page).fill("10");
  await by(page, "button", "Cancel").click();
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  await page.locator(".song-choice").getByText("0:41.5 to 1:06.5").waitFor();
  await by(page, "button", "Change the part").click();
  await all(page).fill("50");
  await by(page, "button", "Use This Song").click();
  await page.locator(".song-choice").getByText("0:50.0 to 1:15.0").waitFor();

  await by(page.locator(".song-choice"), "button", "Change song").click();
  await page.locator('.song[data-chosen="true"]', { hasText: "Khat" }).getByText("Chosen").waitFor();
  await card(page, "Bairan").click();
  await at(page, "playing");
  await by(page, "button", "Cancel").click();
  await by(page, "heading", "Choose Your Love Song").waitFor();
  await by(page, "button", "Close").click();
  assert.deepEqual(await chosen(page), ["Khat"], "cancelled, so the one before");

  // What the sender opens to try is what will be opened, and it is that part.
  await page.getByRole("button", { name: /Open it yourself/ }).click();
  await by(page, "button", "Tap to open your letter").click();
  await page.locator('.gift-music[data-at="playing"]').waitFor();
  assert.equal((await playing(page)).length, 1);
  assert.ok(Math.abs((await pitch(page, 1))[0] - 51) < 0.35);
  await page.locator(".gift-back button, button.gift-back").first().click();
  await by(page, "switch", "A Song for the Two of You").waitFor();
  assert.deepEqual(await playing(page), [], "leaving it is silence");
  await by(page, "button", "Remove it").click();
  assert.deepEqual(await chosen(page), []);
});

test("a part of a file of one's own is cut on the device, and only that is sent, with the gift", async () => {
  const { page, asked, wrong } = await atTable(DESKTOP);
  await shelf(page);
  const before = asked.length;
  await pick(page, "walk.mp3", undefined, "Our evening walk.mp3");
  await page.locator(".tt").waitFor();
  assert.equal(await page.locator(".tt-title").textContent(), "Evening Walk");
  assert.equal(await page.locator(".tt-line").textContent(), "The Testers");
  await page.locator(".songs-file").getByText("Our evening walk.mp3").waitFor();
  assert.match(await page.locator(".tt .vinyl-label img").getAttribute("src"), /covers\/yours\.webp$/);
  await all(page).fill("12");
  await by(page, "button", "Play Preview").click();
  await at(page, "playing");
  const [first, long] = await pitch(page, 0.3, 60);
  assert.ok(Math.abs(first - 12.3) < 0.2 && Math.abs(long - 25) < 0.05, `${first} for ${long}`);
  keep("device-player", await page.screenshot());
  assert.ok(await by(page, "button", "Use This Song").isDisabled(), "not before they say it is theirs to share");
  await page.getByLabel(/I made this recording/).check();
  await by(page, "button", "Use This Song").click();
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  assert.deepEqual(await chosen(page), ["Evening Walk"]);
  assert.deepEqual(asked.slice(before).filter((p) => p.startsWith("/api")), [], "and nothing has been sent");
  await page.getByText("cannot confirm for your own files").waitFor();
  assert.equal(await page.getByLabel(/Include the soundtrack/).count(), 0);

  // Another part of the same file, with nothing to be picked or said again.
  await by(page, "button", "Change the part").click();
  await page.locator(".tt").waitFor();
  assert.deepEqual(await says(page), ["0:12.0", "25.0 s", "0:37.0"]);
  assert.ok(await page.getByLabel(/I made this recording/).isChecked());
  await all(page).fill("5");
  await by(page, "button", "Use This Song").click();
  await page.locator(".song-choice").getByText("0:05.0 to 0:30.0").waitFor();

  await by(page, "button", "Send the picture and make a link").click();
  await page.getByText("Your gift is ready").waitFor();
  const [key, ...more] = site.bucket.keys("music/gift/");
  assert.equal(more.length, 0);
  const { bytes, type } = site.bucket.kept.get(key);
  assert.ok(!bytes.includes("buyer@example"));
  assert.deepEqual([...site.bucket.songs.keys()], [], "and nothing of it goes among the songs");
  // What is kept is those twenty-five seconds.
  const kept = await page.evaluate(async (b64) => {
    const b = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
    const x = b.getChannelData(0), from = 44100;
    let n = 0;
    for (let i = from; i < from + 11025; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
    return [b.duration, (n * 4 - 300) / 60];
  }, bytes.toString("base64"));
  assert.ok(Math.abs(kept[0] - 25) < 0.2 && Math.abs(kept[1] - 6.1) < 0.35, `${type}: ${kept}`);
  // Letting go of it lets go of the memory as well.
  await by(page, "button", "Remove it").click();
  assert.equal(await page.evaluate(() => window.__heard.held()), 0);
  assert.deepEqual(wrong, []);
});

/** A WAV this many seconds long, as big as they come: two sides at 48 kHz. */
function wav(seconds, rate = 48_000) {
  const size = seconds * rate * 4, b = Buffer.alloc(44 + size);
  b.write("RIFF"); b.writeUInt32LE(36 + size, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(size, 40);
  // Rising by ten a second from 300.
  for (let i = 0; i < seconds * rate; i++) { const t = i / rate, v = Math.round(9000 * Math.sin(2 * Math.PI * (300 * t + 5 * t * t))); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}

test("a large WAV is opened, and a part from near the end of it is small enough to send", async (t) => {
  const { page, wrong } = await atTable(DESKTOP);
  await shelf(page);
  const { writeFileSync, mkdtempSync, rmSync } = await import("node:fs");
  const dir = mkdtempSync(`${(await import("node:os")).tmpdir()}/lovique-wav-`);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const big = wav(240);
  assert.ok(big.length > 43 * 1024 * 1024, "as big as a master of four minutes is");
  writeFileSync(`${dir}/A long evening.wav`, big);
  await page.locator('dialog input[type="file"]').setInputFiles(`${dir}/A long evening.wav`);
  await page.locator(".tt").waitFor({ timeout: 25000 });
  assert.equal(await page.locator(".tt-title").textContent(), "A long evening");
  await all(page).fill("200");
  await by(page, "button", "Play Preview").click();
  await at(page, "playing");
  const [first] = await pitch(page, 0.5, 10);
  assert.ok(Math.abs(first - 200.5) < 1, String(first));
  await page.getByLabel(/I made this recording/).check();
  await by(page, "button", "Use This Song").click();
  await page.locator("dialog.songs").waitFor({ state: "detached" });
  const was = new Set(site.bucket.keys("music/gift/"));
  await by(page, "button", "Send the picture and make a link").click();
  await page.getByText("Your gift is ready").waitFor();
  const [key] = site.bucket.keys("music/gift/").filter((k) => !was.has(k));
  const { bytes, type } = site.bucket.kept.get(key);
  t.diagnostic(`${(big.length / 1048576).toFixed(0)} MB became ${(bytes.length / 1024).toFixed(0)} KB of ${type}`);
  assert.ok(bytes.length < 2.5 * 1024 * 1024);
  assert.deepEqual(wrong, []);
});

test("every kind that plays is taken, and what is wrong with the rest is said", async () => {
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  for (const name of ["walk.m4a", "walk.ogg", "walk.aac", "walk.mp3"]) {
    await pick(page, name, undefined, `Our_song.${name.split(".")[1]}`);
    await page.locator(".tt").waitFor();
    assert.equal(await page.locator(".tt-title").textContent(), /m4a|mp3/.test(name) ? "Evening Walk" : "Our song");
    await page.locator(".songs-file").getByText(`Our_song.${name.split(".")[1]}`).waitFor();
    await by(page, "button", "Play Preview").click();
    await at(page, "playing");
    await by(page, "button", "Cancel").click();
  }
  const many = sound("long.mp3");
  // The right beginning and then rubbish: only trying to open it tells.
  const hollow = Buffer.from(sound("walk.m4a"));
  hollow.fill(0xaa, hollow.indexOf("mdat") + 4, hollow.indexOf("mdat") + 200000);
  for (const [bytes, tells, as = "song.mp3"] of [
    [Buffer.alloc(0), /empty/],
    [Buffer.from("not a song at all"), /not a song/],
    [sound("film.mp4"), /not a song/],
    [sound("tagged.mp3"), /6\.\d seconds long.*10 seconds/],
    [Buffer.concat(Array(8).fill(many)), /12:4\d long.*12 minutes/],
    [wav(12).subarray(0, 44), /not a song|damaged|0\.0 seconds/, "song.wav"],
    [wav(5), /5\.0 seconds long/, "song.wav"],
    [sound("tagged.mp3").subarray(0, 900), /not a song|damaged|0\.\d seconds long/],
    [hollow, /damaged/, "song.m4a"],
  ]) {
    await pick(page, "x", bytes, as);
    await page.locator('dialog [role="alert"]', { hasText: tells }).waitFor({ timeout: 12000 }).catch(async () => assert.fail(`${tells}: ${await page.locator('dialog [role="alert"]').allTextContents()}`));
    assert.equal(await page.locator(".tt").count(), 0);
  }
  assert.equal(await page.evaluate(() => window.__heard.held()), 0, "nothing is held on to");
});

test("leave to play a song is not leave to film it, and leave for both is offered", async () => {
  license(site.bucket, "khat", [...PLAY, "sync"]);
  agree("guzarish");
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await card(page, "Guzarish").click();
  await by(page, "button", "Use This Song").click();
  await page.getByText("do not have for it").waitFor();
  assert.equal(await page.getByLabel(/Include the soundtrack/).count(), 0);
  await by(page, "button", "Change song").click();
  await card(page, "Khat").click();
  await by(page, "button", "Use This Song").click();
  await page.getByLabel(/Include the soundtrack/).waitFor();
});

test("with leave for all eleven, every one plays on the same record player with its own label", async () => {
  agree(...ELEVEN);
  const { page } = await atTable(DESKTOP);
  await shelf(page);
  await page.waitForFunction(() => document.querySelectorAll('.song[data-can="true"]').length === 11);
  assert.equal(await page.getByText("Not available to play").count(), 0);
  keep("shelf-licensed", await page.screenshot());
  await card(page, "Dilruba").click();
  for (const id of ELEVEN) {
    // The needle comes down on each, and it is this one that is heard.
    await page.waitForFunction((src) => window.__heard.playing().includes(src), `/api/music/${id}`, { timeout: 15000 });
    await at(page, "playing");
    assert.deepEqual(await playing(page), [`/api/music/${id}`]);
    assert.equal(await page.locator(".tt-title").textContent(), KNOWN[id].title);
    await page.waitForFunction((src) => { const i = document.querySelector(".tt .vinyl-label img"); return i.src.endsWith(src) && i.naturalWidth > 0; }, `/covers/${id}.webp`);
    await by(page, "button", /next/i).click();
  }
});

test("until it is known which songs may be played, nothing is said about any of them", async () => {
  agree("khat");
  const { page } = await atTable(DESKTOP);
  let answer;
  const asked = new Promise((r) => (answer = r));
  await page.route("**/api/music", async (r) => { await asked; await r.continue(); });
  await shelf(page);
  await page.locator(".song").first().waitFor();
  assert.equal(await page.locator(".song-card:disabled").count(), 11);
  assert.equal(await page.getByText("Not available to play").count(), 0);
  assert.equal(await page.getByText("Listed by name").isVisible(), false);
  answer();
  await card(page, "Khat").waitFor();
  assert.equal(await page.getByText("Not available to play").count(), 10);
  await page.getByText("Listed by name").waitFor();
  // Not getting an answer is the same as having leave for none.
  await page.keyboard.press("Escape");
  await page.unroute("**/api/music");
  await page.route("**/api/music", (r) => r.abort());
  await shelf(page);
  await page.waitForFunction(() => [...document.querySelectorAll(".song")].filter((s) => s.textContent.includes("Not available to play")).length === 11);
});

test("a song for some countries says so before it is chosen", async () => {
  agree("khat");
  const { page } = await atTable(PHONE);
  await page.route("**/api/music", async (r) => {
    const { licensed } = await (await r.fetch()).json();
    await r.fulfill({ json: { licensed: { khat: { ...licensed.khat, where: ["IN", "NP"] } } } });
  });
  await shelf(page);
  await card(page, "Khat").click();
  await page.getByText("This song can only be played in India and Nepal. Opened anywhere else, your gift will have no music.").waitFor();
  assert.equal(await overflow(page), 0);
  keep("player-countries", await page.screenshot());
});

test("a thumb can slide the part, and take hold of either end of it", async () => {
  agree("khat");
  const { page } = await atTable(PHONE);
  await shelf(page);
  await card(page, "Khat").click();
  await at(page, "playing");
  const cdp = await page.context().newCDPSession(page);
  const send = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const swipe = async (slider, by, over = 0) => {
    await slider.scrollIntoViewIfNeeded();
    const b = await slider.boundingBox(), x = b.x + b.width / 2 + over, y = b.y + b.height / 2;
    await send("touchStart", x, y);
    for (let i = 1; i <= 8; i++) await send("touchMove", x + (by * i) / 8, y);
    await send("touchEnd");
  };
  await page.locator(".clip-says").scrollIntoViewIfNeeded();
  const top = await page.locator(".songs-sheet").evaluate((e) => e.scrollTop);
  const k = await perSecond(page);
  await swipe(grip(page, "Slide the part along the song"), k * 10);
  let [start, long] = await says(page);
  assert.ok(Math.abs(Number(start.slice(2)) - 10) < 0.6 && long === "25.0 s", `${start} ${long}`);
  await swipe(grip(page, "Where it ends"), -k * 8, -6);
  [start, long] = await says(page);
  assert.ok(Math.abs(parseFloat(long) - 17) < 0.6, long);
  await swipe(grip(page, "Where it begins"), -k * 4, 6);
  [start, long] = await says(page);
  assert.ok(Math.abs(parseFloat(long) - 21) < 0.8, long);
  assert.equal(await page.locator(".songs-sheet").evaluate((e) => e.scrollTop), top, "and the page did not go along with it");
});

test("at every width the player and the part fit, stay in shape and keep apart", async () => {
  agree("arz-kiya-hai", "kalyani");
  await byThrees(WIDTHS, async (width, height) => {
    const { page } = await atTable(width < 700 ? { ...PHONE, viewport: { width, height } } : { viewport: { width, height } });
    await shelf(page);
    await card(page, "KALYANI").waitFor();
    await page.waitForTimeout(250);
    keep(`shelf-${width}`, await page.screenshot());
    const wide = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e.scrollWidth - e.clientWidth; }, sel);
    assert.equal(await wide(".songs-sheet"), 0, `shelf ${width}`);
    await card(page, "KALYANI").click();
    await at(page, "playing");
    await page.waitForTimeout(250);
    keep(`player-${width}`, await page.screenshot());
    assert.equal(await wide(".songs-sheet"), 0, `player ${width}`);
    assert.equal(await overflow(page), 0, String(width));
    const d = await deck(page);
    assert.ok(Math.abs(d.round - 1) < 0.01, `${width}: round`);
    // From the first groove at 122 to the last at 56, however long it took to get here. The arm glides, so it is a little behind.
    const groove = 122 - 66 * d.part;
    assert.ok(Math.abs(d.fromMiddle - groove) < 5, `${width}: the needle is at ${d.fromMiddle}, and should be at ${groove}`);
    assert.deepEqual(await crowded(page), [], String(width));
    // Both ends of the part can be taken hold of, even at the very beginning.
    for (const end of await page.locator(".clip-grip").all()) {
      await end.scrollIntoViewIfNeeded();
      const seen = await end.evaluate((e) => { const a = e.getBoundingClientRect(), b = e.closest(".clip-near").getBoundingClientRect(); return Math.min(a.right, b.right) - Math.max(a.left, b.left); });
      assert.ok(seen >= 40, `${width}: ${seen} of it is there`);
    }
    await page.locator(".songs-acts").scrollIntoViewIfNeeded();
    keep(`part-${width}`, await page.screenshot());
    await page.context().close();
  });
});
