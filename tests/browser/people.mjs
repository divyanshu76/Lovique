/** What both sides of the extras tests need: visitors, and a note of all that goes wrong. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PHONE, ROOT } from "./harness.mjs";

export const LOOK = process.env.TEST_LOOK; // a folder to leave pictures in, for looking at
export const keep = (name, png) => {
  if (LOOK) { mkdirSync(LOOK, { recursive: true }); writeFileSync(path.join(LOOK, `${name}.png`), png); }
};
export const sound = (name) => readFileSync(path.join(ROOT, "tests/audio", name));

/** Somebody with a browser of their own. `asked` is every address it went to. */
export function crowd(chrome) {
  const all = new Set();
  return {
    async visitor(shape = PHONE, more = {}) {
      const ctx = await chrome().newContext({ ...shape, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write", "microphone"], ...more });
      all.add(ctx);
      const asked = [], wrong = [];
      ctx.on("request", (r) => asked.push(new URL(r.url()).pathname));
      ctx.on("weberror", (e) => wrong.push(String(e.error())));
      ctx.on("console", (m) => m.type() === "error" && wrong.push(m.text()));
      return { ctx, asked, wrong, page: await ctx.newPage() };
    },
    async leave() {
      await Promise.all([...all].map((ctx) => ctx.close()));
      all.clear();
    },
  };
}

/** Choose a day, "2027-01-03", on the calendar, turning as many months as it takes. */
export async function pickDay(page, day) {
  const of = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(Date.parse(`${day}T00:00:00Z`));
  await page.locator("#gift-day").click();
  const sheet = page.getByRole("dialog", { name: "Calendar" });
  const month = of({ month: "long", year: "numeric" });
  for (let i = 0; i < 14 && (await sheet.getByRole("heading").textContent()) !== month; i++) await sheet.getByRole("button", { name: "Next month" }).click();
  await sheet.getByRole("button", { name: of({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), exact: true }).click();
  await sheet.waitFor({ state: "detached" });
}
/** Choose a time, "21:30", on the wheels. */
export async function pickTime(page, time) {
  const [h, m] = time.split(":").map(Number);
  await page.locator("#gift-time").click();
  const sheet = page.getByRole("dialog", { name: "Clock" });
  await sheet.getByRole("listbox", { name: "Hour" }).getByRole("option", { name: String(h % 12 || 12), exact: true }).click();
  await sheet.getByRole("listbox", { name: "Minute" }).getByRole("option", { name: String(m).padStart(2, "0"), exact: true }).click();
  await sheet.getByRole("button", { name: h < 12 ? "AM" : "PM" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await sheet.waitFor({ state: "detached" });
}

/** Nothing sticks out of the side of the page. */
export const overflow = (page) =>
  page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth > w ? document.documentElement.scrollWidth - w : 0;
  });

/** Move over this box as somebody would who wants to see all of it. */
export async function rub(page, box, how, { rows = 7, from = 0.12, to = 0.8, stop = () => false } = {}) {
  const spots = [];
  for (let r = 0; r < rows; r++) {
    const y = box.y + box.height * (from + ((to - from) * r) / (rows - 1));
    for (let i = 0; i <= 8; i++) spots.push([box.x + box.width * (0.06 + 0.88 * ((r % 2 ? 8 - i : i) / 8)), y]);
  }
  if (how === "touch") {
    const cdp = await page.context().newCDPSession(page);
    const send = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
    await send("touchStart", spots[0]);
    for (const p of spots) { if (await stop()) break; await send("touchMove", p); }
    await send("touchEnd");
    await cdp.detach();
  } else {
    await page.mouse.move(...spots[0]);
    if (how === "mouse") await page.mouse.down();
    for (const p of spots) { if (await stop()) break; await page.mouse.move(...p, { steps: 3 }); }
    if (how === "mouse") await page.mouse.up();
  }
}
