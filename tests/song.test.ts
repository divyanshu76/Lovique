/** `npm run song`: that what it lays out is what the site plays, and that it lays out nothing else. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readLicence } from "@/lib/music/licence";

const root = fileURLToPath(new URL("..", import.meta.url));
let dir: string;
before(() => { dir = mkdtempSync(path.join(tmpdir(), "lovique-songs-")); });
after(() => rmSync(dir, { recursive: true, force: true }));

function song(...words: string[]) {
  const run = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--import", "./tests/setup.mjs", "tools/song.mjs", ...words], { cwd: root, env: { ...process.env, LICENSED_DIR: dir }, encoding: "utf8" });
  return { ok: run.status === 0, said: run.stdout + run.stderr };
}
const at = (...parts: string[]) => path.join(dir, ...parts);
const ready = (id: string) => at("ready", "songs", id);
const PLAY = ["host", "stream", "commercial"];

test("a song is begun with what is known, and with nobody's leave", () => {
  assert.match(song("new", "first-rain").said, /not one of the twenty/);
  assert.match(song("new", "../elsewhere").said, /not one of the twenty/);
  assert.ok(song("new", "kesariya").ok);
  const begun = JSON.parse(readFileSync(at("kesariya", "song.json"), "utf8"));
  assert.deepEqual([begun.title, begun.film, begun.singers, begun.isrc], ["Kesariya", "Brahmāstra", ["Arijit Singh"], "INS172203702"]);
  assert.deepEqual([begun.recording.allows, begun.works[0].allows, begun.where, begun.cover], [[], [], [], null]);
  const again = song("new", "kesariya");
  assert.ok(!again.ok && /left as it is/.test(again.said), "it is never begun over what is there");

  const { ok, said } = song("check", "kesariya");
  assert.ok(!ok);
  for (const why of [/no recording/, /recording\.holder/, /recording\.allows does not have "host"/, /works\[0\]/, /where/, /from/, /checked/]) assert.match(said, why);
  assert.ok(!existsSync(ready("kesariya")));
});

test("filled in, it is laid out as the bucket has it, and taken back when it no longer holds", () => {
  const to = at("kesariya", "song.json");
  const leave = { holder: "Test", reference: "T", allows: PLAY };
  const said = {
    ...JSON.parse(readFileSync(to, "utf8")),
    recording: leave, works: [leave], where: "world", from: "2026-01-01", until: "2090-01-01", checked: { by: "A test", on: "2026-12-25" },
  };
  const write = (change: object = {}) => writeFileSync(to, JSON.stringify({ ...said, ...change }));
  write();
  writeFileSync(at("kesariya", "recording.mp3"), "not a recording");
  assert.match(song("check", "kesariya").said, /not an MP3/);
  const sound = readFileSync(new URL("./audio/tagged.mp3", import.meta.url));
  writeFileSync(at("kesariya", "recording.mp3"), sound);
  const first = song("check", "kesariya");
  assert.ok(first.ok, first.said);
  assert.match(first.said, /cover +the one drawn[^]*video +no/);
  assert.deepEqual(readdirSync(ready("kesariya")).sort(), ["audio", "song.json"]);
  assert.match(song().said, /kesariya +ready to upload[^]*raabta|raabta +not begun[^]*kesariya +ready to upload/);

  // A picture by itself is not leave to show it, and what was laid out before goes.
  const art = Buffer.alloc(300, 5);
  art.set([0xff, 0xd8, 0xff, 0xe0]);
  writeFileSync(at("kesariya", "cover.jpg"), art);
  assert.match(song("check", "kesariya").said, /nothing under "cover"/);
  assert.deepEqual(readdirSync(ready("kesariya")), []);

  write({ isrc: "INS170000001", cover: { holder: "Test", reference: "T", allows: ["host", "show", "commercial"] } });
  const { ok, said: words } = song("check", "kesariya");
  assert.ok(ok, words);
  assert.match(words, /another recording[^]*isrc is "INS170000001"[^]*cover +its own artwork/);
  const { licence, wrong } = readLicence("kesariya", JSON.parse(readFileSync(path.join(ready("kesariya"), "song.json"), "utf8")));
  assert.deepEqual(wrong, []);
  assert.deepEqual([licence?.audio.bytes, licence?.cover?.bytes], [sound.length, 300], "the site reads the same record as good");
  assert.deepEqual([readFileSync(path.join(ready("kesariya"), "audio")), readFileSync(path.join(ready("kesariya"), "cover"))], [sound, art]);

  unlinkSync(at("kesariya", "cover.jpg"));
  assert.match(song("check", "kesariya").said, /may show its artwork, and there is none/);
});
