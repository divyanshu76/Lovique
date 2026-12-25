import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Playback } from "@/lib/typography-engine/playback";
import { TIMELINE_END, TIMING, type Frame } from "@/lib/typography-engine/timeline";
import { CARD_AT, FILM_FPS, FILM_FRAMES, FILM_FROM, FILM_SECONDS, cutAt } from "@/lib/video/cut";

const SPOTS: [number, number][] = [[-0.2, 0.25], [0.18, 0.05], [-0.05, -0.3]];
const engine = {
  atlas: { words: [{ text: "I love you" }] },
  layout: { start: { zoom: 26, y: 0.002 } },
  tourSpots: SPOTS,
} as unknown as ConstructorParameters<typeof Playback>[0];

/** What the film shows, frame by frame, up to the closing card. */
const playback = new Playback(engine);
const frames: { t: number; f: Frame }[] = [];
for (let i = 0; i / FILM_FPS < CARD_AT; i++) {
  const { t } = cutAt(i / FILM_FPS);
  frames.push({ t, f: playback.at(t) });
}
const near = (t: number) => frames[Math.round((t - FILM_FROM) * FILM_FPS)].f;

test("the same moment is always the same frame", () => {
  const again = new Playback(engine);
  for (const { t, f } of frames) assert.deepEqual(again.at(t), f);
});

test("the film runs at the page's own speed, from the first letter to the last", () => {
  assert.ok(cutAt(0).t > TIMING.typeStart && cutAt(0).t < TIMING.typeStart + TIMING.perChar);
  assert.ok(Math.abs(cutAt(10).t - cutAt(0).t - 10) < 1e-9);
  assert.ok(cutAt(CARD_AT).t >= TIMELINE_END + 3, "time to look at the finished picture");
  assert.equal(FILM_FRAMES, FILM_SECONDS * FILM_FPS);
});

test("it tells the whole story, in order", () => {
  // Letters typed, one after another, with nothing else there yet.
  assert.ok(near(1.2).typed < 2.5 && near(3).typed > 5 && near(3).reveal === 0);
  // Words gathering, and not a photograph yet.
  assert.ok(near(7).reveal > 0.3 && near(7).reveal < 0.9 && near(7).photo === 0);
  // The photograph arriving, and then arrived and seen whole.
  assert.ok(near(12).photo > 0.2 && near(12).photo < 0.8);
  assert.ok(near(16.5).photo === 1 && near(16.5).zoom < 1.01);
  // In among the letters, with the magnifier on them.
  for (const t of [22, 24, 26, 27.5]) assert.ok(near(t).zoom > 2.6 && near(t).spot === 1, `close at ${t}`);
  // And out again, to stay.
  for (const { t, f } of frames) {
    if (t < TIMELINE_END) continue;
    assert.ok(Math.abs(f.zoom - 1) < 1e-6 && f.spot === 0 && f.photo === 1 && f.line2 === 1);
  }
});

test("up close, the camera visits more than one place", () => {
  const close = frames.filter(({ f }) => f.zoom > 2.6).map(({ f }) => f);
  const visited = SPOTS.map(([x, y]) => Math.min(...close.map((f) => Math.hypot(f.spotX - x, f.spotY - y))));
  assert.ok(visited.filter((d) => d < 0.03).length >= 2, visited.join(" "));
});

test("the camera never jumps", () => {
  for (let i = 1; i < frames.length; i++) {
    const [a, b] = [frames[i - 1].f, frames[i].f];
    assert.ok(Math.abs(Math.log(b.zoom / a.zoom)) < 0.035, `zoom at frame ${i}`);
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) * b.zoom < 0.035, `move at frame ${i}`);
  }
});

test("the brand is the last thing in it and appears nowhere else", () => {
  for (const { t } of frames) assert.equal(cutAt(t - FILM_FROM).card, 0);
  assert.equal(cutAt(FILM_SECONDS).card, 1);
});

test("page and film ask the same playback, and neither has a camera of its own", () => {
  const read = (p: string) => readFileSync(new URL(`../src/lib/${p}`, import.meta.url), "utf8");
  for (const file of ["typography-engine/scene.ts", "video/film.ts"]) {
    assert.match(read(file), /new Playback\(/, file);
    assert.doesNotMatch(read(file), /frameAt|zoom:/, file);
  }
});
