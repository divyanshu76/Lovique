/**
 * The site's own video, made by pressing its own button. Nothing is stepped
 * here: the site films in real time, so it is left alone to do it.
 */
import { chromium } from "playwright-core";
import path from "node:path";
import { BASE, HERE, PHOTO } from "./studio.mjs";

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
const page = await ctx.newPage();
await page.goto(BASE);
await page.locator("input[type=file]").first().setInputFiles(PHOTO);
await page.getByRole("button", { name: "Use this photo" }).click();
await page.getByRole("button", { name: /^Full colour/ }).click({ timeout: 60000 });
await page.getByRole("button", { name: /Wrap it as a gift/ }).click();
await page.getByLabel("Who it is for").fill("Mira");
await page.getByLabel("Who it is from").fill("Dev");
const wait = page.waitForEvent("download", { timeout: 120000 });
await page.getByRole("button", { name: "Download video" }).click();
await (await wait).saveAs(path.join(HERE, "recordings", "keepsake.mp4"));
await browser.close();
