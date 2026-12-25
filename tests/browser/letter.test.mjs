/**
 * The letter always comes first, however long the photograph takes.
 *
 * Run with `npm run test:letter`, after `npm run build`. The other tests have
 * the photograph at once, from a bucket on the same machine. Out in the world it
 * is still on its way when the envelope opens, and that is a different order of
 * events: here it is made to come late, on purpose.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, PHONE, openChrome, openSite, uniquePhoto } from "./harness.mjs";

const LATE = 6000;
const SHAPES = [["phone", PHONE], ["desk", DESKTOP]];
const visitors = new Set();
let site, chrome, link;

before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome()]);
  const photo = await uniquePhoto(chrome);
  const form = new FormData();
  form.set("photo", new Blob([photo.buffer], { type: photo.mimeType }), photo.name);
  form.set("gift", JSON.stringify({ recipient: "Mira", sender: "Dev" }));
  const made = await fetch(`${site.base}/api/gift`, { method: "POST", body: form });
  assert.equal(made.status, 201);
  link = `${site.base}/gift/${(await made.json()).token}`;
});
after(async () => {
  await chrome?.close();
  await site?.close();
});
afterEach(async () => {
  await Promise.all([...visitors].map((ctx) => ctx.close()));
  visitors.clear();
});

/** Somebody opening the gift, and a note of every step it went through and when. */
async function visitor(shape, { still, late = 0 }) {
  const ctx = await chrome.newContext({ ...shape, reducedMotion: still ? "reduce" : "no-preference" });
  visitors.add(ctx);
  const page = await ctx.newPage();
  await page.route("**/photo", async (route) => {
    await new Promise((r) => setTimeout(r, late));
    await route.continue().catch(() => {});
  });
  await page.addInitScript(() => {
    window.steps = [];
    const note = () => {
      const phase = document.querySelector(".gift")?.dataset.phase;
      if (phase && phase !== window.steps.at(-1)?.phase) window.steps.push({ phase, at: performance.now() });
    };
    new MutationObserver(note).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-phase"] });
  });
  const arrived = () => page.evaluate(() => performance.getEntriesByType("resource").find((r) => r.name.endsWith("/photo"))?.responseEnd || Infinity);
  return {
    page,
    arrived,
    steps: () => page.evaluate(() => window.steps),
    open: () => page.getByRole("button", { name: "Tap to open your letter" }).click(),
    putDown: () => page.getByRole("button", { name: "Turn to your portrait" }).click(),
    reach: (phase) => page.waitForFunction((p) => document.querySelector(".gift")?.dataset.phase === p, phase, { timeout: 40000 }),
    /** On the screen and legible, whatever the phase is called. */
    async reads(what) {
      // What is on the screen can be a frame behind what has been asked for.
      const seen = await page.waitForFunction(() => {
        const { visibility, opacity } = getComputedStyle(document.querySelector("[data-letter-stage]"));
        return visibility === "visible" && Number(opacity) > 0.99;
      }, null, { timeout: 500 }).then(() => true, () => false);
      assert.ok(seen, `${what}: no letter to read, after ${names(await page.evaluate(() => window.steps)).join(" > ")}`);
    },
  };
}
const names = (steps) => steps.map((s) => s.phase);
const letterThenPortrait = (steps, what) => {
  const seen = names(steps);
  assert.ok(seen.includes("letter"), `${what}: no letter in ${seen.join(" > ")}`);
  assert.ok(seen.indexOf("letter") < seen.indexOf("portrait"), `${what}: ${seen.join(" > ")}`);
};
const both = (each) => Promise.all(SHAPES.map(([name, shape]) => each(name, shape)));

for (const late of [0, LATE]) {
  const when = late ? "that comes late" : "that is quick";

  test(`less motion, a photograph ${when}: the letter stays until it is put down`, () =>
    both(async (name, shape) => {
      const her = await visitor(shape, { still: true, late });
      await her.page.goto(link);
      // The first time, again after a refresh, and again from the top.
      for (const time of ["first", "refreshed", "again"]) {
        const what = `${name}, ${time}`;
        if (time === "refreshed") await her.page.reload();
        if (time === "again") {
          await her.page.getByRole("button", { name: "Open the letter again" }).click();
          await her.page.evaluate(() => { window.steps = []; });
        }
        await her.open();
        await her.reach("letter");
        await her.reads(what);
        // The photograph turning up is no reason to take the letter away.
        await her.page.waitForFunction(() => performance.getEntriesByType("resource").some((r) => r.name.endsWith("/photo") && r.responseEnd));
        await her.page.waitForTimeout(1500);
        assert.equal(names(await her.steps()).at(-1), "letter", `${what}: still the letter`);
        await her.reads(what);
        await her.putDown();
        await her.reach("portrait");
        letterThenPortrait(await her.steps(), what);
      }
    }));

  test(`with motion, a photograph ${when}: the letter, time to read it, then the portrait`, () =>
    both(async (name, shape) => {
      const her = await visitor(shape, { still: false, late });
      await her.page.goto(link);
      await her.open();
      await her.reach("letter");
      await her.reads(name);
      await her.reach("portrait");
      const steps = await her.steps();
      letterThenPortrait(steps, name);
      const at = (phase) => steps.find((s) => s.phase === phase).at;
      assert.ok(at("portrait") - at("letter") > 4000, `${name}: ${Math.round(at("portrait") - at("letter"))}ms with the letter`);
    }));
}

test("put down before the photograph has come, the letter waits for it", () =>
  both(async (name, shape) => {
    await Promise.all([true, false].map(async (still) => {
      const what = `${name}, ${still ? "less motion" : "with motion"}`;
      const her = await visitor(shape, { still, late: 16000 });
      await her.page.goto(link);
      await her.open();
      await her.reach("letter");
      await her.putDown();
      await her.page.waitForTimeout(1500);
      assert.equal(names(await her.steps()).at(-1), "waiting", `${what}: waiting, and says so`);
      await her.reads(what);
      await her.reach("portrait");
      const steps = await her.steps();
      letterThenPortrait(steps, what);
      assert.ok(steps.at(-1).at > (await her.arrived()), `${what}: no portrait without its picture`);
    }));
  }));
