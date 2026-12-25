/**
 * Tucking things in: writing a secret, recording a voice, choosing a day.
 *
 * Run with `npm run test:extras`, after `npm run build`. The microphone is
 * Chrome's own pretend one, which beeps; everything after it is real.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, PHONE, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";
import { crowd, keep, overflow, pickDay, pickTime, rub } from "./people.mjs";

let site, chrome, mine;
const { visitor, leave } = crowd(() => chrome);
before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome(["--use-fake-device-for-media-stream"])]);
  mine = await uniquePhoto(chrome);
});
after(async () => {
  await chrome?.close();
  await site?.close();
});
afterEach(async () => {
  site.bucket.breakOn();
  await leave();
});

/** Every microphone the page is given, so that it can be seen to give them back. */
const watchMic = (ctx) =>
  ctx.addInitScript(() => {
    window.__mics = [];
    const md = navigator.mediaDevices;
    const real = md.getUserMedia.bind(md);
    md.getUserMedia = async (c) => {
      const s = await real(c);
      window.__mics.push(...s.getTracks());
      return s;
    };
  });
const mics = (page) => page.evaluate(() => window.__mics.map((t) => t.readyState));
const turnOn = async (page, name) => {
  const s = page.getByRole("switch", { name });
  await s.click();
  assert.equal(await s.getAttribute("aria-checked"), "true");
};
const SECRET = "A Little Secret, Just for You", VOICE = "Let Them Hear Your Heart", LATER = "Save This Moment for Later";
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test("a voice is recorded, paused, gone on with, finished, heard, and done again", async () => {
  const me = await visitor();
  await watchMic(me.ctx);
  const { page } = me;
  await wrap(page, site.base, mine);
  await turnOn(page, VOICE);
  await page.getByText("Nothing is recorded until you press").waitFor();
  assert.deepEqual(await mics(page), [], "the microphone was not opened by looking");
  keep("sender-voice-start", await page.locator(".extra").nth(1).screenshot());

  await page.getByRole("button", { name: "Start recording" }).click();
  await page.getByText("Listening").waitFor();
  assert.deepEqual(await mics(page), ["live"]);
  await page.waitForTimeout(1600);
  keep("sender-voice-listening", await page.locator(".extra").nth(1).screenshot());
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const at = await page.getByRole("timer").first().innerText();
  await page.waitForTimeout(1300);
  assert.equal(await page.getByRole("timer").first().innerText(), at, "time stands still while paused");
  await page.getByRole("button", { name: "Go on" }).click();
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "Finish" }).click();
  const card = page.getByRole("group", { name: "Your voice" });
  await card.waitFor();
  assert.deepEqual(await mics(page), ["ended"], "and was given back");
  assert.match(await card.innerText(), /0:0[2-3]/);
  keep("sender-voice-done", await page.locator(".extra").nth(1).screenshot());

  // Heard back, from this device and nowhere else.
  const before = me.asked.length;
  await card.getByRole("button", { name: "Play the voice message" }).click();
  await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "playing");
  await page.waitForFunction(() => document.querySelector(".voice")?.dataset.at === "ended", null, { timeout: 8000 });
  assert.deepEqual(me.asked.slice(before).filter((p) => p.startsWith("/api")), []);

  await page.getByRole("button", { name: "Remove it" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.getByText("Listening").waitFor();
  await page.getByRole("button", { name: "Throw it away" }).click();
  await page.getByRole("button", { name: "Start recording" }).waitFor();
  assert.deepEqual(await mics(page), ["ended", "ended"]);

  // Switched off in the middle of one: that lets go of it as well.
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.getByText("Listening").waitFor();
  await page.getByRole("switch", { name: VOICE }).click();
  await page.waitForFunction(() => window.__mics.every((t) => t.readyState === "ended"));
  assert.deepEqual(me.wrong, []);
});

test("when the microphone is refused, missing, unplugged or cut off, it says so and can go on", async () => {
  const no = await visitor(PHONE, { permissions: [] });
  await wrap(no.page, site.base, mine);
  await turnOn(no.page, VOICE);
  await no.page.getByRole("button", { name: "Start recording" }).click();
  await no.page.getByText("The microphone is blocked for this site.").waitFor();
  assert.equal(await no.page.getByRole("button", { name: "Start recording" }).isEnabled(), true);
  // And without a voice the gift is still a gift.
  await no.page.getByRole("switch", { name: VOICE }).click();
  assert.equal(await no.page.getByRole("button", { name: "Send the picture and make a link" }).isEnabled(), true);

  const old = await visitor();
  await old.ctx.addInitScript(() => delete window.MediaRecorder);
  await wrap(old.page, site.base, mine);
  await turnOn(old.page, VOICE);
  await old.page.getByText("This browser cannot record sound.").waitFor();
  assert.equal(await old.page.getByRole("button", { name: "Start recording" }).count(), 0);

  const me = await visitor();
  await watchMic(me.ctx);
  const { page } = me;
  await wrap(page, site.base, mine);
  await turnOn(page, VOICE);
  const start = page.getByRole("button", { name: "Start recording" });
  // From inside the page, or a busy machine makes it long enough after all.
  await page.evaluate(() => {
    const press = (what) => [...document.querySelectorAll(".extra button")].find((b) => b.textContent.trim() === what)?.click();
    new MutationObserver((_, o) => { if (document.querySelector(".rec")) { o.disconnect(); press("Finish"); } }).observe(document.body, { childList: true, subtree: true });
    press("Start recording");
  });
  await page.getByText("too short to hear").waitFor();

  await start.click();
  await page.getByText("Listening").waitFor();
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const t = window.__mics.at(-1); t.stop(); t.dispatchEvent(new Event("ended")); });
  await page.getByText("The microphone was disconnected. What came before is kept.").waitFor();
  await page.getByRole("group", { name: "Your voice" }).waitFor();

  await page.getByRole("button", { name: "Record again" }).click();
  await page.getByText("Listening").waitFor();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByText("Paused while you were away.").waitFor();
});

test("everything together: written, tried, sealed, and refused where it should be", async () => {
  const me = await visitor(DESKTOP);
  const { page } = me;
  await wrap(page, site.base, mine);
  const send = page.getByRole("button", { name: /Send the picture|Seal it until/ });

  await turnOn(page, SECRET);
  await send.click();
  await page.getByText("Write the hidden message first").waitFor();
  assert.equal(await page.getByRole("button", { name: "Try the reveal" }).isDisabled(), true);
  await page.getByLabel("The hidden message").fill("Look under the old lamp.");

  // The very thing they will be given.
  for (const [way, find] of [["Scratch", "mouse"], ["Hold", "hold"], ["Look closer", "hover"]]) {
    await page.getByRole("button", { name: new RegExp(`^${way}`) }).click();
    await page.getByRole("button", { name: "Try the reveal" }).click();
    const secret = page.locator(".try .secret");
    await secret.waitFor();
    await page.waitForTimeout(500);
    keep(`try-${way}`, await page.screenshot());
    if (find === "hold") {
      await page.getByRole("button", { name: "Hold to reveal the message" }).hover();
      await page.mouse.down();
      await page.waitForTimeout(1700);
      await page.mouse.up();
    } else {
      await rub(page, await secret.boundingBox(), find);
    }
    await page.locator(".try .secret[data-open=true]").waitFor();
    await page.getByRole("button", { name: "To the portrait" }).click();
    await secret.waitFor({ state: "detached" });
  }
  await page.getByRole("button", { name: /^Scratch/ }).click();

  await turnOn(page, VOICE);
  await send.click();
  await page.getByText("Record your voice first").waitFor();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.getByText("Listening").waitFor();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "Finish" }).click();

  await turnOn(page, LATER);
  assert.notEqual(await page.getByLabel("Where they will be").inputValue(), "");
  await page.getByLabel("Where they will be").selectOption("America/New_York");
  await send.click();
  await page.getByText("Choose the day it opens").waitFor();
  // The calendar offers no day that is over or too far off, but the first and
  // the last of those it does offer still have hours that are.
  await page.locator("#gift-day").click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await pickTime(page, "00:00");
  await page.getByText("That has already gone by.").waitFor();
  const last = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(Date.now() + 366 * 864e5);
  await pickDay(page, last);
  await pickTime(page, "23:59");
  await page.getByText("A gift can be sealed for 366 days at most.").first().waitFor();
  await page.locator("#gift-day").click();
  await page.getByRole("button", { name: "Clear" }).click();
  await pickDay(page, day(9));
  await pickTime(page, "21:30");
  await page.getByLabel("A line for while they wait").fill("Not long now.");
  await page.getByText(/9:30\s?pm in New York \(GMT-[45]\)/i).waitFor();
  await page.mouse.move(0, 0);
  keep("sender-all", await page.screenshot({ fullPage: true }));

  // Read back once, and it can still be thought better of.
  await page.getByRole("button", { name: "Seal it until its day" }).click();
  const ask = page.getByRole("group", { name: /^Seal it until .*New York\?$/ });
  await ask.waitFor();
  keep("sender-sealing", await page.locator(".wrap-host").first().screenshot());
  assert.equal(site.bucket.kept.size, 0, "nothing has been sent");
  await ask.getByRole("button", { name: "Go back" }).click();
  await page.getByRole("button", { name: "Seal it until its day" }).click();

  // The first try is lost on the way, and nothing is left of it.
  site.bucket.breakOn((method, key) => method === "PUT" && key.startsWith("capsule/gift/"));
  await ask.getByRole("button", { name: "Seal it", exact: true }).click();
  await page.locator(".wrap-host .notice").first().waitFor();
  assert.deepEqual([...site.bucket.kept.keys()].filter((k) => /photo|voice/.test(k)), []);
  site.bucket.breakOn();
  await page.getByRole("button", { name: "Seal it until its day" }).click();
  await ask.getByRole("button", { name: "Seal it", exact: true }).click();
  await page.getByText("Your gift is sealed").waitFor();
  await page.getByText(/It opens on .*9:30\s?pm in New York/i).waitFor();
  keep("sender-sealed", await page.locator(".wrap-host").first().screenshot());

  const [key] = site.bucket.keys("capsule/gift/");
  const kept = JSON.parse(site.bucket.kept.get(key).bytes.toString());
  assert.deepEqual(kept.secret, { message: "Look under the old lamp.", reveal: "scratch" });
  assert.equal(kept.capsule.zone, "America/New_York");
  assert.ok(kept.voice.seconds > 1.2 && kept.voice.seconds < 4, `${kept.voice.seconds}`);
  assert.match(kept.voice.type, /^audio\/(mp4|webm)$/);
  assert.equal(kept.voice.peaks.length, 44);
  await page.waitForTimeout(400);
  assert.equal(await page.getByText("Your gift is sealed").count(), 1, "and it does not expire at once");

  // Changed since: it says so, and the old link is not passed off as this.
  await page.getByLabel("The hidden message").fill("Look behind the clock.");
  await page.getByText("The gift you made earlier").waitFor();
  await page.getByRole("button", { name: "Withdraw now" }).click();
  await page.getByText("everything in it is deleted").waitFor();
  assert.deepEqual([...site.bucket.kept.keys()].filter((k) => /photo\/|voice\//.test(k)), []);
  assert.deepEqual(me.wrong.filter((w) => !/500|Failed to load/.test(w)), []);
});

test("what was tucked in is there when the sender opens it, and is kept on the way back", async () => {
  const me = await visitor();
  const { page } = me;
  await wrap(page, site.base, mine);
  await turnOn(page, SECRET);
  await page.getByLabel("The hidden message").fill("Look under the old lamp.");
  await page.getByRole("button", { name: "Open it yourself" }).click();
  await page.getByRole("button", { name: "Tap to open your letter" }).click();
  await page.getByRole("button", { name: "Turn to your portrait" }).click();
  await page.getByRole("button", { name: "Something is hidden here" }).click();
  await page.getByRole("button", { name: "Just show me" }).click();
  await page.locator(".secret[data-open=true]").getByText("Look under the old lamp.").first().waitFor();
  assert.deepEqual(me.asked.filter((p) => /secret|voice/.test(p)), [], "without asking a server for it");
  await page.locator(".gift-back button, button.gift-back").first().click();
  assert.equal(await page.getByLabel("The hidden message").inputValue(), "Look under the old lamp.");
});

test("the form fits, from the smallest phone to a desk", async () => {
  await Promise.all([[320, 640], [390, 844], [768, 1024], [1280, 900]].map(async ([width, height]) => {
    const { page } = await visitor({ viewport: { width, height } });
    await wrap(page, site.base, mine);
    for (const name of [SECRET, VOICE, LATER]) await turnOn(page, name);
    await pickDay(page, day(40));
    await page.waitForTimeout(500);
    assert.equal(await overflow(page), 0, `${width}`);
    keep(`form-${width}`, await page.locator(".extras").screenshot());
  }));
});
