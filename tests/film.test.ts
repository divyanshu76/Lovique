import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACCENT_LIFE, FILM_FPS, FILM_FRAMES, FILM_SECONDS, LEAN, accentAt, chooseAccents, shotAt, type Seat,
} from "@/lib/video/storyboard";

const at = (t: number, focus: [number, number] = [0.1, 0.2], worldW = 0.8) =>
  shotAt({ t, start: { zoom: 26, y: 0.002 }, focus, worldW });

test("the same moment is always the same shot", () => {
  for (let i = 0; i <= FILM_FRAMES; i += 7) assert.deepEqual(at(i / FILM_FPS), at(i / FILM_FPS));
});

test("the first frame already has words in it, and the brand is nowhere but the end", () => {
  assert.ok(at(0).frame.reveal > 0.2);
  assert.ok(at(0).frame.typed > 50);
  for (let t = 0; t < 15; t += 0.1) assert.equal(at(t).card, 0);
  assert.equal(at(FILM_SECONDS).card, 1);
});

test("the camera never jumps from one frame to the next", () => {
  for (const focus of [[0.3, 0.4], [-0.4, -0.5], [0, 0]] as [number, number][]) {
    let was = at(0, focus);
    for (let i = 1; i <= FILM_FRAMES; i++) {
      const now = at(i / FILM_FPS, focus);
      assert.ok(Math.abs(Math.log(now.frame.zoom / was.frame.zoom)) < 0.035, `zoom at frame ${i}`);
      assert.ok(Math.abs(now.frame.x - was.frame.x) * now.frame.zoom < 0.02, `x at frame ${i}`);
      assert.ok(Math.abs(now.print - was.print) < 0.05);
      was = now;
    }
  }
});

test("once the photograph is there, the camera stays inside it and close to whole", () => {
  for (const worldW of [0.8, 1, 4 / 3])
    for (let t = 8.8; t <= FILM_SECONDS; t += 0.05) {
      const { zoom, x, y } = at(t, [worldW / 2, -0.5], worldW).frame;
      assert.ok(zoom >= 0.999 && zoom <= LEAN + 0.001);
      assert.ok(Math.abs(x) <= (worldW / 2) * (1 - 1 / zoom) + 1e-6);
      assert.ok(Math.abs(y) <= 0.5 * (1 - 1 / zoom) + 1e-6);
    }
});

const seats: Seat[] = Array.from({ length: 3000 }, (_, i) => ({
  word: i % 97,
  x: ((i * 37) % 800) / 1000 - 0.4,
  y: ((i * 91) % 1000) / 1000 - 0.5,
  half: 0.006 + ((i * 13) % 14) / 1000,
}));

test("raised words are chosen the same way every time, apart, in shot and off what matters", () => {
  const face = (x: number, y: number) => (Math.hypot(x, y - 0.1) < 0.2 ? 0 : 1);
  const pick = () => chooseAccents(seats, 0.8, [0.1, 0.2], face);
  const chosen = pick();
  assert.deepEqual(chosen, pick());
  assert.ok(chosen.length >= 5, `only ${chosen.length}`);
  assert.equal(new Set(chosen.map((c) => c.word)).size, chosen.length);
  for (const c of chosen) {
    assert.ok(face(c.x, c.y) > 0);
    assert.ok(c.at + ACCENT_LIFE < 12.8, "everything has gone back before the print is made");
    const cam = at(c.at + 0.8).frame;
    const edge = (Math.abs(c.x - cam.x) + c.half * c.grow) * cam.zoom;
    assert.ok(edge < 0.4, `word runs out of the frame: ${edge}`);
  }
});

test("a raised word goes up, comes down, and leaves nothing behind", () => {
  const a = { word: 0, x: 0, y: 0, half: 0.01, grow: 10, at: 10, tone: 0 };
  assert.equal(accentAt(a, 10), 0);
  assert.ok(accentAt(a, 10.8) > 0.99);
  assert.equal(accentAt(a, 10 + ACCENT_LIFE), 0);
});
