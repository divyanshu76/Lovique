import { test } from "node:test";
import assert from "node:assert/strict";
import { Governor } from "@/lib/render/governor";
import { sourceRectFor } from "@/lib/image-processing/sampler";
import { toneImage } from "@/lib/image-processing/tone";
import { pressWax } from "@/lib/envelope/wax";

const run = (g: Governor, ms: number, frames: number) => {
  for (let i = 0; i < frames; i++) g.note(ms);
};

test("a device that keeps up is never touched", () => {
  const g = new Governor();
  run(g, 16.7, 4000);
  assert.equal(g.scale, 1);
  assert.equal(g.fps, 60);
});

test("one bad moment changes nothing; a bad stretch does, and it comes back slowly", () => {
  const g = new Governor();
  run(g, 16.7, 100);
  run(g, 120, 6);
  run(g, 16.7, 200);
  assert.equal(g.scale, 1);
  run(g, 27, 80);
  assert.ok(g.scale < 1);
  const low = g.scale;
  run(g, 16.7, 100);
  assert.equal(g.scale, low);
  run(g, 16.7, 1200);
  assert.equal(g.scale, 1);
});

test("when fewer pixels do not help, sharpness is given back and the pace is halved", () => {
  const g = new Governor();
  run(g, 33.3, 600);
  assert.equal(g.fps, 30);
  assert.ok(g.scale >= 0.85);
});

test("the crop never reads outside the photograph", () => {
  for (const [w, h] of [[4000, 3000], [900, 2100]])
    for (const aspect of [0.8, 1, 4 / 3])
      for (const zoom of [1, 2.7, 6])
        for (const off of [-1, 0, 1]) {
          const r = Object.values(sourceRectFor(w, h, 1000 * aspect, 1000, { zoom, offsetX: off, offsetY: -off }));
          const [x, y, rw, rh] = r as number[];
          assert.ok(x >= -0.01 && y >= -0.01 && x + rw <= w + 0.01 && y + rh <= h + 0.01);
          assert.ok(Math.abs(rw / rh - aspect) < 0.01);
        }
});

test("a photograph is toned the same way every time, from darkest to lightest", () => {
  const w = 120, h = 150;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    px.fill((255 * (i % w)) / w, i * 4, i * 4 + 3);
    px[i * 4 + 3] = 255;
  }
  const a = toneImage(px.slice(), w, h, 0.8);
  assert.deepEqual(a.pixels, toneImage(px.slice(), w, h, 0.8).pixels);
  const row = Math.floor(a.height / 2) * a.width;
  assert.ok(a.pixels[(row + a.width - 8) * 4 + 3] > a.pixels[(row + 8) * 4 + 3]);
  assert.ok(a.spots.length >= 2);
});

test("the pieces of a broken seal are exactly the seal", () => {
  const n = 96;
  const wax = pressWax(n, new Float32Array(n * n), { body: [230, 150, 140], deep: [170, 90, 80], lit: [255, 210, 200] });
  for (let i = 0; i < n * n; i++) {
    const cover = wax.shards.reduce((sum, s) => sum + s[i * 4 + 3], 0);
    assert.equal(cover, wax.whole[i * 4 + 3]);
  }
  assert.equal(wax.whole[3], 0, "nothing in the corners");
});
