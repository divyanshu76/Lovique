/**
 * Films the site. `node capture/record.mjs [take ...]`, or nothing for all.
 *
 * Every take is the production build being used: a real photograph goes in,
 * the real engine draws it, the real envelope opens. The people are made up.
 */
import { studio, BASE, PHOTO } from "./studio.mjs";

const TO = "Mira";
const FROM = "Dev";
const NOTE = "For the one who makes ordinary days feel like magic.";
const LETTER =
  "I tried to find a gift as beautiful as you are to me, and ended up with every word I know.\n\nSo here they all are. Every one of them says the same thing.";

const settled = () => !!document.querySelector(".stage canvas") && document.querySelector(".stage")?.dataset.ready !== "false";
const smooth = (x) => x * x * (3 - 2 * x);

async function home(s) {
  await s.page.goto(BASE);
  await s.until(settled);
}
async function choose(s) {
  await s.page.locator("input[type=file]").first().setInputFiles(PHOTO);
  await s.until(() => !!document.querySelector(".crop canvas"));
}
async function made(s) {
  await home(s);
  await choose(s);
  await s.run(0.6);
  await s.tap(s.page.getByRole("button", { name: "Use this photo" }), 0.1);
}
async function wrap(s, { fill = true } = {}) {
  await made(s);
  await s.run(16.5);
  await s.page.getByRole("button", { name: /^Full colour/ }).evaluate((e) => e.click());
  await s.run(0.5);
  await s.page.getByRole("button", { name: /Wrap it as a gift/ }).evaluate((e) => e.click());
  await s.run(2);
  if (fill) {
    const f = s.page;
    await f.getByLabel("Who it is for").fill(TO);
    await f.getByLabel("Who it is from").fill(FROM);
    await f.getByLabel("On the envelope").fill(NOTE);
    await f.getByLabel("The letter inside").fill(LETTER);
    await f.getByRole("button", { name: /^Burgundy/ }).evaluate((e) => e.click());
    await f.getByRole("button", { name: /^Heart|^A heart/ }).evaluate((e) => e.click());
    await s.run(0.6);
  }
}
/** The stage alone, large. A bigger window so the engine draws a bigger picture. */
const close = { width: 800, height: 1422, scale: 2.5 };
const stageClip = (s) => s.page.locator(".stage").evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });

const TAKES = {
  // Arriving: the picture finishing itself, then down to the invitation.
  async home(s) {
    await home(s);
    await s.run(11.6);
    const t = await s.open("home");
    await s.run(4.6);
    t.mark("scroll");
    await s.glide(220, 1.5);
    await s.run(2.2);
    t.mark("tap");
    await s.tap(s.page.getByRole("button", { name: "Choose a photo" }), 0.3);
    await s.run(0.4);
    await t.close();
  },

  async crop(s) {
    await home(s);
    await s.run(17);
    await s.page.evaluate(() => scrollTo(0, 220));
    await s.run(0.2);
    const t = await s.open("crop");
    await choose(s);
    t.mark("open");
    await s.run(1.5);
    const box = await s.page.locator(".crop").boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const slide = await s.page.locator(".slider").boundingBox();
    const at = (z) => slide.x + 9 + ((z - 1) / 3) * (slide.width - 18);
    t.mark("zoom");
    await s.press(at(1), slide.y + slide.height / 2);
    await s.run(1.5, { each: (p) => s.drag(at(1 + 0.62 * smooth(p)), slide.y + slide.height / 2) });
    await s.lift();
    await s.run(0.35);
    t.mark("drag");
    await s.press(cx + 10, cy - 30);
    await s.run(1.6, { each: (p) => s.drag(cx + 10 - 14 * smooth(p), cy - 30 + 74 * smooth(p)) });
    await s.lift();
    await s.run(0.7);
    t.mark("use");
    await s.tap(s.page.getByRole("button", { name: "Use this photo" }), 0.3);
    await s.run(1.6);
    await t.close();
  },

  // The engine at work, from the typed words to the photograph, then its own
  // tour through the picture. Twice the pace, every frame drawn for it.
  async mosaic(s) {
    await made(s);
    await s.run(0.5);
    const t = await s.open("mosaic", await stageClip(s));
    await s.run(8.4, { speed: 2 });
    t.mark("tour");
    await s.run(4.6, { speed: 2 });
    await t.close();
  },

  async colour(s) {
    await made(s);
    await s.run(16.6);
    const y = await s.centre(s.page.getByRole("button", { name: /^Full colour/ }));
    await s.page.evaluate((y) => scrollTo(0, y), Math.min(y, 190));
    await s.run(0.4);
    const t = await s.open("colour");
    await s.run(0.8);
    t.mark("tap");
    await s.tap(s.page.getByRole("button", { name: /^Full colour/ }), 0.25);
    await s.run(2);
    await t.close();
  },

  async hold(s) {
    await made(s);
    await s.page.getByRole("button", { name: /^Full colour/ }).evaluate((e) => e.click());
    await s.run(16.4);
    const c = await stageClip(s);
    const t = await s.open("hold", c);
    const at = (u, v) => [c.x + c.width * u, c.y + c.height * v];
    await s.run(0.4);
    t.mark("press");
    await s.press(...at(0.4, 0.62));
    await s.run(0.9);
    await s.run(3, { each: (p) => { const q = smooth(p); return s.drag(...at(0.4 + 0.2 * q + 0.05 * Math.sin(q * 6), 0.62 - 0.26 * q)); } });
    await s.run(0.5);
    await s.lift();
    await s.run(0.6);
    await t.close();
  },

  async write(s) {
    await wrap(s, { fill: false });
    await s.page.evaluate(() => scrollTo(0, 0));
    await s.run(0.4);
    const f = s.page;
    const top = await s.centre(f.getByLabel("Who it is from"));
    await s.page.evaluate((y) => scrollTo(0, y), top - 40);
    await s.run(0.3);
    const t = await s.open("write");
    await s.run(0.2);
    await s.write(f.getByLabel("Who it is for"), TO, 0.35);
    await s.write(f.getByLabel("Who it is from"), FROM, 0.3);
    t.mark("note");
    await s.write(f.getByLabel("On the envelope"), NOTE, 0.8);
    await s.write(f.getByLabel("The letter inside"), LETTER, 1.1);
    t.mark("down");
    await s.glide((await s.centre(f.locator(".env").first())) - 120, 0.95);
    await s.run(1.05);
    for (const name of [/^Burgundy/, /^Heart|^A heart/, /^Cream/, /^Ivory/]) {
      t.mark(String(name));
      await s.tap(f.getByRole("button", { name }), 0.2);
      await s.run(0.55);
    }
    await s.run(0.5);
    await t.close();
  },

  // The whole gift, in one take, from sealed to the last words.
  async gift(s) {
    await wrap(s);
    const p = s.page;
    await p.getByRole("button", { name: /Open it yourself/ }).evaluate((e) => e.click());
    await s.run(1 / 30);
    const t = await s.open("gift");
    await s.run(2);
    t.mark("tap");
    await s.tap(p.getByRole("button", { name: "Tap to open your letter" }), 0.25);
    await s.run(8.6);
    t.mark("letter");
    await s.run(3);
    t.mark("turn");
    await s.tap(p.getByRole("button", { name: /Turn to your portrait/ }), 0.25);
    await s.run(0.9);
    t.mark("portrait");
    await s.run(7.2, { speed: 2 });
    t.mark("end");
    await s.run(1.5);
    await t.close();
  },

  async download(s) {
    await wrap(s);
    const b = s.page.getByRole("button", { name: "Download video" });
    await s.page.evaluate((y) => scrollTo(0, y), await s.centre(b));
    await s.run(0.4);
    const t = await s.open("download");
    await s.run(0.7);
    t.mark("tap");
    await s.tap(b, 0.25);
    await s.run(3.2);
    await t.close();
  },

  async share(s) {
    await wrap(s);
    const p = s.page;
    const go = p.getByRole("button", { name: "Send the picture and make a link" });
    await p.evaluate((y) => scrollTo(0, y), await s.centre(go));
    await s.run(0.4);
    const t = await s.open("share");
    await s.run(0.5);
    await s.tap(go, 0.25);
    await s.until(() => document.body.innerText.includes("Your gift is ready"));
    const copy = p.getByRole("button", { name: "Copy link" }).last();
    // The card below this one is about taking a gift back. It stays out of frame.
    await s.glide(await copy.evaluate((el) => el.getBoundingClientRect().bottom + scrollY - innerHeight + 24), 0.8);
    t.mark("ready");
    await s.run(1.5);
    t.mark("copy");
    await s.tap(copy, 0.25);
    await s.run(3.6);
    await t.close();
    const shown = await p.evaluate(() => document.body.innerText + [...document.querySelectorAll("input,textarea")].map((i) => i.value).join(" "));
    if (/https?:|localhost|[\w-]{30,}/.test(shown)) throw new Error("something private is on screen");
  },

  async how(s) {
    await home(s);
    await s.run(17);
    const t = await s.open("how");
    await s.run(0.4);
    t.mark("tap");
    await s.tap(s.page.getByRole("button", { name: "How it works" }), 0.25);
    await s.run(4.5);
    await t.close();
  },
};

const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(TAKES)) {
  const s = await studio(["mosaic", "hold"].includes(name) ? close : {});
  try {
    await TAKES[name](s);
  } finally {
    await s.browser.close();
  }
}
