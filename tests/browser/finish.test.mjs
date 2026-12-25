/**
 * The finish: the calendar and the clock, fields that grow, bars that are not
 * drawn, and the two pebbles in the corner.
 *
 * Run with `npm run test:finish`, after `npm run build`. This Chrome has its
 * scrollbars, which the others are started without.
 */
import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { DESKTOP, PHONE, openChrome, openSite, uniquePhoto, wrap } from "./harness.mjs";
import { crowd, keep, overflow, pickDay, pickTime } from "./people.mjs";

let site, chrome, mine;
const { visitor, leave } = crowd(() => chrome);
before(async () => {
  [site, chrome] = await Promise.all([openSite(), openChrome([], true)]);
  mine = await uniquePhoto(chrome);
});
after(async () => {
  await chrome?.close();
  await site?.close();
});
afterEach(leave);

const DAY = 864e5;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const WIDTHS = [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920];
const calendar = (page) => page.getByRole("dialog", { name: "Calendar" });
const clock = (page) => page.getByRole("dialog", { name: "Clock" });
const open = async (page) => { await page.getByRole("switch", { name: "Save This Moment for Later" }).click(); await page.locator("#gift-day").waitFor(); await page.waitForTimeout(500); };
const at = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("aria-label"));
/** All of it is on the screen, and it is all in one piece. */
const inSight = async (page, what) => {
  await page.waitForTimeout(350);
  // Until something has been drawn, where it is said to be is where it was. On a
  // busy computer that can take longer than any wait one would think to write.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const box = await what.boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, `${width}x${height}: ${JSON.stringify(box)}`);
};
const label = (ms) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(ms);

/* --- the calendar and the clock ------------------------------------------------- */

test("a day is chosen by hand, and only one that can be", async () => {
  const { page, wrong } = await visitor(DESKTOP, { timezoneId: "UTC" });
  await wrap(page, site.base, mine);
  await open(page);
  assert.equal(await page.locator("input[type=date], input[type=time]").count(), 0, "and the browser's own is gone");

  const field = page.locator("#gift-day");
  await field.click();
  await calendar(page).waitFor();
  assert.equal(await at(page), label(Date.now()), "it opens on today");
  await page.mouse.click(5, 400);
  await calendar(page).waitFor({ state: "detached" });
  await field.click();
  await page.keyboard.press("Escape");
  await calendar(page).waitFor({ state: "detached" });
  assert.equal(await at(page), "gift-day", "and the keyboard is back where it was");
  await field.click();
  await calendar(page).waitFor();
  await field.click();
  await calendar(page).waitFor({ state: "detached" });
  assert.equal(await field.getAttribute("aria-expanded"), "false");

  // Yesterday is there to be seen, where there is one this month, and no more.
  await field.click();
  assert.equal(await calendar(page).getByRole("button", { name: "Previous month" }).getAttribute("aria-disabled"), "true");
  const gone = calendar(page).locator("td button[aria-disabled=true]");
  if (new Date().getUTCDate() > 1) {
    await gone.first().click({ force: true });
    assert.equal(await calendar(page).count(), 1, "a day that is over cannot be chosen");
  }
  await page.keyboard.press("Escape");

  await pickDay(page, iso(Date.now() + 40 * DAY));
  assert.equal(await field.locator("span").textContent(), new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(Date.now() + 40 * DAY));
  await page.locator("#gift-when").getByText(label(Date.now() + 40 * DAY).replace(/^(\w+) /, "$1, ")).waitFor();
  await field.click();
  assert.equal(await calendar(page).locator("td[aria-selected=true]").count(), 1);
  await inSight(page, calendar(page));
  keep("day-desktop", await page.screenshot());
  // The last day there is, and nothing after it.
  const next = calendar(page).getByRole("button", { name: "Next month" });
  let months = 0;
  while ((await next.getAttribute("aria-disabled")) === "false") { await next.click(); assert.ok(++months < 14); }
  assert.ok(months >= 10);
  assert.equal(await calendar(page).getByRole("button", { name: label(Date.now() + 366 * DAY), exact: true }).getAttribute("aria-disabled"), "false");
  await calendar(page).getByRole("button", { name: "Clear" }).click();
  await field.getByText("Choose a day").waitFor();
  assert.deepEqual(wrong, []);
});

test("and by keyboard alone, a day and a time", async () => {
  const { page, wrong } = await visitor(DESKTOP, { timezoneId: "UTC", reducedMotion: "no-preference" });
  await wrap(page, site.base, mine);
  await open(page);
  await page.locator("#gift-day").focus();
  await page.keyboard.press("Enter");
  await calendar(page).waitFor();
  const now = Date.now();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await at(page), label(now), "not back past today");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  assert.equal(await at(page), label(now + 8 * DAY));
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageUp");
  await page.keyboard.press("Home");
  assert.match(await at(page), /^Monday/);
  await page.keyboard.press("End");
  const sunday = await at(page);
  assert.match(sunday, /^Sunday/);
  // Round and round inside it, and never out into the form behind.
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press("Tab");
    assert.ok(await page.evaluate(() => !!document.activeElement.closest(".pick")), `Tab ${i}`);
  }
  await page.keyboard.press("Escape");
  await calendar(page).waitFor({ state: "detached" });
  await page.keyboard.press("Enter");
  await calendar(page).waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await calendar(page).waitFor({ state: "detached" });
  assert.equal(await at(page), "gift-day");

  await page.keyboard.press("Tab");
  assert.equal(await at(page), "gift-time");
  await page.keyboard.press("Enter");
  await clock(page).waitFor();
  assert.equal(await at(page), "Hour");
  const says = () => clock(page).locator(".pick-now").textContent();
  await page.keyboard.press("ArrowDown");
  assert.equal(await says(), "10:00 AM");
  await page.keyboard.type("12");
  assert.equal(await says(), "12:00 AM");
  await page.keyboard.press("Tab");
  await page.keyboard.type("47");
  assert.equal(await says(), "12:47 AM", "any minute, as before");
  await page.keyboard.press("PageDown");
  assert.equal(await says(), "12:52 AM");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "PM");
  await page.keyboard.press("Enter");
  assert.equal(await says(), "12:52 PM");
  await page.keyboard.press("Escape");
  await clock(page).waitFor({ state: "detached" });
  assert.equal(await at(page), "gift-time");
  await page.locator("#gift-when").getByText("12:52 PM").waitFor();
  assert.deepEqual(wrong, []);
});

test("what is kept is the same moment it always was, wherever it is meant", async () => {
  const { page } = await visitor(DESKTOP, { timezoneId: "Asia/Kolkata" });
  await wrap(page, site.base, mine);
  await open(page);
  const day = iso(Date.now() + 9 * DAY);
  await pickDay(page, day);
  // Chrome has its own name for where it is, and it is the one that is sent.
  const here = await page.getByLabel("Where they will be").inputValue();
  assert.match(here, /^Asia\/(Kolkata|Calcutta)$/);
  for (const [time, zone, hoursOff] of [["00:05", here, 5.5], ["12:00", "Asia/Tokyo", 9], ["23:59", "UTC", 0]]) {
    await page.getByLabel("Where they will be").selectOption(zone);
    await pickTime(page, time);
    const back = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/api/gift"));
    await page.getByRole("button", { name: /Seal (it|this one) until its day/ }).first().click();
    await page.getByRole("button", { name: "Seal it", exact: true }).click();
    const { opensAt, token } = await (await back).json();
    const { capsule } = JSON.parse(site.bucket.kept.get(`capsule/gift/${token}.json`).bytes.toString());
    assert.deepEqual(capsule, { opensAt, zone, note: "" });
    assert.equal(Date.parse(opensAt), Date.parse(`${day}T${time}:00Z`) - hoursOff * 3600e3, zone);
    await page.getByRole("button", { name: "Withdraw now" }).click();
    await page.getByText("everything in it is deleted").waitFor();
  }
});

/* --- the fields that grow --------------------------------------------------------- */

const shape = (page, id) =>
  page.locator(id).evaluate((el) => {
    const s = getComputedStyle(el);
    return { h: el.offsetHeight, hidden: el.scrollHeight - el.clientHeight, resize: s.resize, overflow: s.overflowY };
  });

test("the envelope and the letter are as tall as what is written in them", async () => {
  const { page, wrong } = await visitor({ viewport: { width: 1280, height: 900 } });
  await wrap(page, site.base, mine);
  for (const [id, most, long] of [["#gift-envelopeMessage", 90, "A little piece of my heart, wrapped just for you and for nobody else, today and always."], ["#gift-letterMessage", 900, "All the evenings we sat by the window and said nothing at all. ".repeat(12)]]) {
    const area = page.locator(id);
    const all = async (what) => {
      const s = await shape(page, id);
      assert.ok(s.hidden <= 1, `${id}, ${what}: ${s.hidden}px out of sight`);
      assert.deepEqual([s.resize, s.overflow], ["none", "hidden"], what);
      return s.h;
    };
    const empty = await all("empty");
    await area.fill("One line.");
    assert.equal(await all("one line"), empty);
    await area.fill("");
    await area.pressSequentially("a\nb\nc\nd\ne\nf\ng\nh\ni");
    const lines = await all("typed");
    assert.ok(lines > empty + 20, `${id}: ${empty} -> ${lines}`);
    await area.fill(long);
    const full = await all("a long one");
    assert.ok(most === 90 ? full >= empty : full > empty, `${id}: ${empty} -> ${full}`);
    await page.setViewportSize({ width: 340, height: 700 });
    await page.waitForTimeout(200);
    await all("narrower");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(200);
    assert.equal(await all("and wide again"), full);

    // Pasted, and more than it can hold: cut short, and it says so.
    await page.evaluate((t) => navigator.clipboard.writeText(t), "word ".repeat(most));
    await area.press("Control+a");
    await area.press("Control+v");
    assert.equal((await area.inputValue()).length, most);
    await all("pasted");
    await page.getByText(`Only the first ${most} characters fit`).waitFor();
    await area.press("Backspace");
    assert.equal(await page.locator(`${id}-full`).textContent(), "");
    await area.fill("");
    assert.equal(await all("emptied"), empty, "and back to how it began");
    await area.fill(long.slice(0, most));
  }
  // Written already, and come back to.
  const was = await Promise.all(["#gift-envelopeMessage", "#gift-letterMessage"].map((id) => shape(page, id)));
  keep("grown", await page.screenshot({ fullPage: true }));
  await page.getByRole("button", { name: "Back to the picture" }).click();
  await page.getByRole("button", { name: /Wrap it as a gift/ }).click();
  await page.waitForTimeout(300);
  assert.deepEqual(await Promise.all(["#gift-envelopeMessage", "#gift-letterMessage"].map((id) => shape(page, id))), was);
  assert.equal(await page.locator("#gift-secret").count(), 0);
  assert.deepEqual(wrong, []);
});

test("writing at the foot of the screen stays in sight, and the page does not jump", async () => {
  const { page } = await visitor(PHONE);
  await wrap(page, site.base, mine);
  const area = page.locator("#gift-letterMessage");
  await area.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().bottom + scrollY - innerHeight + 20));
  await area.focus();
  let was = await page.evaluate(() => scrollY);
  for (let i = 0; i < 16; i++) {
    await area.press("Enter");
    const now = await page.evaluate(() => scrollY);
    assert.ok(now >= was && now - was < 60, `${was} -> ${now}`);
    was = now;
  }
  assert.ok(await area.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight), "the last line can be seen");
});

/* --- the bars ----------------------------------------------------------------------- */

test("no bar is drawn, and everything still scrolls", async () => {
  const { page, wrong } = await visitor({ viewport: { width: 1000, height: 480 } }, { hasTouch: true });
  await wrap(page, site.base, mine);
  await open(page);
  /** How wide the bars are of everything on the page that can scroll. */
  const bars = () =>
    page.evaluate(() => {
      const seen = [[".", window.innerWidth - document.documentElement.clientWidth]];
      for (const el of document.querySelectorAll("*")) {
        const s = getComputedStyle(el);
        if (!/auto|scroll/.test(s.overflowY + s.overflowX) || el === document.documentElement) continue;
        seen.push([el.className || el.tagName, el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth)]);
      }
      return seen.filter(([, w]) => w > 0);
    });
  const y = () => page.evaluate(() => Math.round(scrollY));
  assert.deepEqual(await bars(), []);

  await page.evaluate(() => scrollTo(0, 0));
  await page.mouse.move(500, 240);
  await page.mouse.wheel(0, 300);
  await page.waitForFunction(() => scrollY >= 299);
  await page.locator("body").evaluate(() => document.activeElement?.blur());
  for (const [key, on] of [["End", (n, was) => n > was], ["Home", (n) => n === 0], ["PageDown", (n) => n > 100], ["Space", (n, was) => n > was]]) {
    const was = await y();
    await page.keyboard.press(key);
    await page.waitForTimeout(700);
    assert.ok(on(await y(), was), `${key}: ${was} -> ${await y()}`);
  }
  const cdp = await page.context().newCDPSession(page);
  const was = await y();
  const finger = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 500, y }] : [] });
  await finger("touchStart", 100);
  for (let to = 120; to <= 340; to += 20) await finger("touchMove", to);
  await finger("touchEnd");
  await page.waitForTimeout(300);
  assert.ok((await y()) < was, `by finger: ${was} -> ${await y()}`);

  // The wheels of the clock, and a dialog longer than the screen.
  await page.locator("#gift-time").click();
  await clock(page).waitFor();
  await inSight(page, clock(page));
  assert.deepEqual(await bars(), []);
  const minutes = clock(page).getByRole("listbox", { name: "Minute" });
  const before = await minutes.evaluate((el) => el.scrollTop);
  await minutes.hover();
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(300);
  assert.ok((await minutes.evaluate((el) => el.scrollTop)) > before);
  await page.keyboard.press("Escape");
  await clock(page).waitFor({ state: "detached" });

  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("button", { name: "How it works" }).click();
  const sheet = page.locator(".how-sheet");
  await sheet.waitFor();
  await page.waitForTimeout(400);
  assert.deepEqual(await bars(), []);
  keep("how-short", await page.screenshot());
  assert.ok(await sheet.evaluate((el) => el.scrollHeight > el.clientHeight + 40), "there is more of it than fits");
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown");
  await page.waitForFunction(() => { const el = document.querySelector(".how-sheet"); return el.scrollTop > 100; });
  await sheet.hover();
  await page.mouse.wheel(0, 3000);
  await page.waitForFunction(() => { const el = document.querySelector(".how-sheet"); return el.scrollTop + el.clientHeight >= el.scrollHeight - 1; });
  keep("how-end", await page.screenshot());
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await page.mouse.wheel(0, 300);
  await page.waitForFunction(() => scrollY > 200, null, { timeout: 5000 });
  assert.deepEqual(wrong, []);
});

/* --- the two pebbles ------------------------------------------------------------------ */

test("two pebbles go to the two right places, and are only pictures", async () => {
  const { page, ctx, wrong } = await visitor(DESKTOP, { reducedMotion: "no-preference" });
  // Nobody outside is bothered. What is asked for is all that matters here.
  await ctx.route(/instagram\.com|github\.com/, (r) => r.fulfill({ body: "there" }));
  await page.goto(site.base);
  const acts = page.locator(".top-acts");
  assert.deepEqual(await acts.locator("a, button").evaluateAll((all) => all.map((el) => el.getAttribute("aria-label") ?? el.textContent)), ["Instagram profile", "GitHub profile", "How it works"]);
  for (const [name, href] of [["Instagram profile", "https://www.instagram.com/truly_divyanshu/"], ["GitHub profile", "https://github.com/divyanshu76"]]) {
    const link = page.getByRole("link", { name, exact: true });
    assert.equal(await link.getAttribute("href"), href);
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
    assert.equal((await link.textContent()).trim(), "");
    assert.ok(await link.locator("svg").evaluate((s) => s.getBBox().width > 15), "a mark is drawn");
    const [tab] = await Promise.all([ctx.waitForEvent("page"), link.click()]);
    assert.equal(tab.url(), href);
    assert.equal(await tab.evaluate(() => window.opener), null);
    await tab.close();
  }
  await page.waitForTimeout(600);
  const link = page.getByRole("link", { name: "GitHub profile" });
  await page.mouse.move(400, 500);
  await page.waitForTimeout(500);
  const rest = await link.boundingBox();
  await link.hover();
  await page.waitForTimeout(500);
  const up = await link.boundingBox();
  assert.ok(up.y < rest.y && up.width > rest.width, "lifts a little");
  assert.ok(rest.y - up.y < 4, "and only a little");
  await page.locator(".wordmark").focus();
  await page.keyboard.press("Tab");
  assert.equal(await at(page), "Instagram profile");
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), "none");
  keep("header-desktop", await page.locator(".top").screenshot());
  assert.deepEqual(wrong, []);
});

/* --- every width ------------------------------------------------------------------------- */

test("at every width it all fits, and nothing is on top of anything else", async () => {
  // A few at a time. Each has a portrait to draw.
  for (let i = 0; i < WIDTHS.length; i += 3) {
    await Promise.all(WIDTHS.slice(i, i + 3).map(async (width) => {
      const small = width < 700;
      const { page, wrong, ctx } = await visitor({ viewport: { width, height: small ? 660 : 900 }, ...(small ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
      await page.goto(site.base);
      await page.waitForTimeout(300);
      const boxes = await page.locator(".top .wordmark, .top-acts a, .top-acts button").evaluateAll((all) => all.map((el) => {
        const r = (el.className === "wordmark" ? (() => { const t = document.createRange(); t.selectNodeContents(el); return t; })() : el).getBoundingClientRect();
        return [r.left, r.right, r.top, r.bottom];
      }));
      assert.equal(boxes.length, 4);
      for (let k = 1; k < 4; k++) assert.ok(boxes[k][0] >= boxes[k - 1][1] + 4, `${width}: ${JSON.stringify(boxes)}`);
      assert.ok(boxes[3][1] <= width - 8, `${width}`);
      const line = await page.locator(".tagline").evaluate((el) => { const t = document.createRange(); t.selectNodeContents(el); return t.getBoundingClientRect().toJSON(); });
      assert.ok(line.top >= boxes[1][3] - 1 || line.right <= boxes[1][0], `${width}: the line under the name runs into the buttons`);
      assert.equal(await overflow(page), 0, `${width}`);
      keep(`head-${width}`, await page.locator(".top").screenshot());

      await wrap(page, site.base, mine);
      await page.locator("#gift-letterMessage").fill("All the evenings we sat by the window. ".repeat(14));
      await open(page);
      // The longest there are, and what is there before one is chosen.
      const cut = await page.evaluate(() => [["#gift-day", "Choose a day"], ["#gift-day", "28 Sept 2027"], ["#gift-time", "12:58 AM"]].filter(([id, words]) => {
        const span = document.querySelector(`${id} span`), text = span.firstChild, was = text.data;
        text.data = words;
        const over = span.scrollWidth > span.clientWidth;
        text.data = was;
        return over;
      }));
      assert.deepEqual(cut, [], `${width}: cut short`);
      for (const [field, sheet, name] of [["#gift-day", calendar(page), "day"], ["#gift-time", clock(page), "time"]]) {
        // Wherever on the screen the field happens to be.
        for (const where of ["start", "center", "end"]) {
          await page.locator(field).evaluate((el, block) => el.scrollIntoView({ block, behavior: "instant" }), where);
          await page.locator(field).click();
          await sheet.waitFor();
          await inSight(page, sheet);
          assert.ok(await sheet.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), `${width} ${name}: all of it at once`);
          if (where === "center") keep(`${name}-${width}`, await page.screenshot());
          await page.keyboard.press("Escape");
          await sheet.waitFor({ state: "detached" });
        }
      }
      if (small) {
        await page.locator("#gift-day").click();
        await page.waitForTimeout(350);
        const { width: w, height: h } = await calendar(page).locator("td button").first().boundingBox();
        assert.ok(w >= 35 && h >= 35, `${width}: a day is ${w} by ${h}, too small for a thumb`);
        await page.keyboard.press("Escape");
      }
      assert.equal(await overflow(page), 0, `${width}`);
      assert.ok((await shape(page, "#gift-letterMessage")).hidden <= 1);
      assert.deepEqual(wrong, []);
      await ctx.close();
    }));
  }
});
