import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import baked from "@/lib/typography-engine/atlas-words.json" with { type: "json" };
import { LANGUAGES } from "@/lib/language-library/languages";

const words = baked.words as unknown as [string, string, string, number[], number][];
const AGAIN = "run: node tools/bake-atlas.mjs";

test("every language is in the baked atlas, with a phrase it still has", () => {
  assert.equal(baked.kept, LANGUAGES.length, AGAIN);
  for (const lang of LANGUAGES) {
    const mine = words.filter((w) => w[0] === lang.name);
    assert.ok(mine.length > 0, `${lang.name} is missing. ${AGAIN}`);
    assert.equal(mine[0][1], lang.phrases[0], AGAIN);
    for (const w of mine) assert.ok(lang.phrases.includes(w[1]), `${w[1]}. ${AGAIN}`);
  }
});

test("the baked atlas is well formed", () => {
  assert.equal(words[0][1], "I love you");
  for (const [, text, , [u0, v0, u1, v1], w] of words) {
    assert.ok(u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1 && u1 > u0 && v1 > v0, text);
    assert.ok(Math.abs((u1 - u0) * baked.w - w) < 0.01, text);
  }
  assert.ok(existsSync("public/atlas/sharp.webp") && existsSync("public/atlas/glow.webp"));
});
