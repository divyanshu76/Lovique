/** `npm run song`: that a file is only ever taken for the song it was matched to, and that what is laid out is what the site plays. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mp3Cut, sniffMusic } from "@/lib/gift/audio";
import { CATALOGUE } from "@/lib/music/catalogue";
import { readLicence } from "@/lib/music/licence";
import { wavOf } from "@/lib/music/make";
import { SONGS, UPLOADER, openBucket } from "./bucket.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const IDS = CATALOGUE.map((e) => e.id);
const print = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const skip = spawnSync("ffmpeg", ["-version"]).status !== 0 && "ffmpeg is not here";
let dir: string;
const at = (...parts: string[]) => path.join(dir, ...parts);
const ready = (id: string) => at("licensed", "ready", "songs", id);
const read = (...parts: string[]) => JSON.parse(readFileSync(at(...parts), "utf8"));

/** Fourteen seconds of a tone of its own, on two sides. */
async function master(i: number, sides = 2, rate = 44_100) {
  const side = Float32Array.from({ length: rate * 14 }, (_, k) => 0.4 * Math.sin((k / rate) * Math.PI * 2 * (200 + i * 40)));
  return Buffer.from(await wavOf(Array.from({ length: sides }, () => side), rate).arrayBuffer());
}
before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "lovique-songs-"));
  for (const d of ["songs", "records"]) mkdirSync(at(d));
  for (const [i, id] of IDS.entries()) {
    const bytes = await master(i);
    writeFileSync(at("songs", `Song ${i}.wav`), bytes);
    const known = JSON.parse(readFileSync(path.join(root, "production/music/songs", `${id}.json`), "utf8"));
    writeFileSync(at("records", `${id}.json`), JSON.stringify({ ...known, master: { ...known.master, file: `Song ${i}.wav`, sha256: print(bytes), use: i === 1 ? [1, 13] : null } }));
  }
});
after(() => rmSync(dir, { recursive: true, force: true }));

function song(...words: string[]) {
  const env = { ...process.env, LICENSED_DIR: at("licensed"), SONGS_DIR: at("songs"), RECORDS_DIR: at("records") };
  const run = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--import", "./tests/setup.mjs", "tools/song.mjs", ...words], { cwd: root, env, encoding: "utf8" });
  return { ok: run.status === 0, said: run.stdout + run.stderr };
}

test("each file becomes the song it was matched to, small enough to play, and is itself left alone", { skip }, () => {
  const were = IDS.map((_, i) => print(readFileSync(at("songs", `Song ${i}.wav`))));
  assert.match(song().said, /khat +not imported/);
  const { ok, said } = song("import");
  assert.ok(ok, said);
  assert.match(said, /11 of 11 imported\. Nobody has given leave/);
  for (const [i, id] of IDS.entries()) {
    const bytes = readFileSync(at("licensed", id, "audio.mp3"));
    const made = read("licensed", id, "song.json");
    const long = i === 1 ? 12 : 14;
    assert.deepEqual([made.master.file, made.master.sha256, made.audio.sha256, made.audio.bytes], [`Song ${i}.wav`, were[i], print(bytes), bytes.length], id);
    assert.equal(sniffMusic(bytes)?.type, "audio/mpeg");
    assert.ok(Math.abs(made.audio.seconds - long) < 0.15, `${id}: ${made.audio.seconds}`);
    assert.ok(!/ID3|TAG|Lavf|Lavc|Xing|Info|Song/.test(bytes.toString("latin1")), "nothing is written in it but the name of the encoder, in the padding");
    assert.ok(mp3Cut(bytes, 1.5, 10), "and a part can be cut out of it");
    assert.deepEqual([made.recording.status, made.upload.status, made.verification.status], ["not licensed", "not uploaded", "not verified"]);
  }
  assert.deepEqual(IDS.map((_, i) => print(readFileSync(at("songs", `Song ${i}.wav`)))), were, "the masters are as they were");
});

test("a file that is missing, changed, broken or nobody's is said to be, and is no song", { skip }, async () => {
  const bytes = await master(3);
  const at3 = at("songs", "Song 3.wav"), at4 = at("songs", "Song 4.wav"), four = readFileSync(at4);
  writeFileSync(at3, readFileSync(at("songs", "Song 5.wav"))); // another song under this one's name
  unlinkSync(at4);
  writeFileSync(at("songs", "Something else.wav"), "x");
  const { ok, said } = song("import");
  assert.ok(!ok);
  assert.match(said, /arz-kiya-hai: NOT IMPORTED\n +- it is not the file that was matched/);
  assert.match(said, /bairan: NOT IMPORTED\n +- Song 4\.wav is not there/);
  assert.match(said, /belonging to none of the eleven:\n +- Something else\.wav/);
  assert.match(said, /9 of 11 imported/);
  writeFileSync(at3, bytes);
  writeFileSync(at4, four);
  for (const [name, what, why] of [["words.wav", Buffer.from("not a song"), /not a WAV/], ["mono.wav", await master(1, 1), /1 channels/], ["low.wav", await master(1, 2, 22_050), /22050 Hz/]] as const) {
    writeFileSync(at(name), what);
    const one = song("import", "khat", at(name));
    assert.ok(!one.ok);
    assert.match(one.said, why);
  }
  assert.match(song("import", "khat", at("nowhere.wav")).said, /nowhere\.wav is not there/);
  assert.match(song("import", "first-rain", at("mono.wav")).said, /not one of the eleven/);
  assert.match(song("check", "../elsewhere").said, /not one of the eleven/);
});

test("with nobody's leave nothing is laid out, and what is missing is said", { skip }, () => {
  const { ok, said } = song("check", "khat");
  assert.ok(!ok);
  for (const why of [/version\.sources\[0\]\.status/, /recording\.status has to be "licensed" or "own", and it is "not licensed"/, /recording\.allows does not have "host"/, /composition\[0\]/, /territory/, /from/, /verification/]) assert.match(said, why);
  assert.ok(!existsSync(ready("khat")));
});

test("filled in, it is laid out as the bucket has it, and taken back when it no longer holds", { skip }, () => {
  const leave = { status: "licensed", holder: "Test", reference: "T", allows: ["host", "stream", "commercial"] };
  const begun = read("licensed", "khat", "song.json");
  const said = { ...begun, isrc: "ZZTST2600001", version: { kind: "published" }, recording: leave, composition: [leave], territory: "world", from: "2026-01-01", until: "2090-01-01", verification: { status: "verified", by: "A test", on: "2026-12-25" } };
  const write = (change: object = {}) => writeFileSync(at("licensed", "khat", "song.json"), JSON.stringify({ ...said, ...change }));
  write({ master: { ...said.master, match: "unsure" } });
  assert.match(song("check", "khat").said, /Listen to the file/, "one that nobody is sure of has to be listened to");
  write();
  const good = song("check", "khat");
  assert.ok(good.ok, good.said);
  assert.match(good.said, /where +everywhere[^]*video +no/);
  assert.deepEqual(readdirSync(ready("khat")).sort(), ["audio.mp3", "cover.webp", "song.json"]);
  const { licence, wrong } = readLicence("khat", read("licensed", "ready", "songs", "khat", "song.json"));
  assert.deepEqual(wrong, []);
  assert.equal(licence?.sha256, print(readFileSync(path.join(ready("khat"), "audio.mp3"))), "the site reads the same record as good");
  assert.equal(read("licensed", "khat", "song.json").upload.status, "not uploaded", "it is only the copy that says it is up");
  assert.deepEqual(readFileSync(path.join(ready("khat"), "cover.webp")), readFileSync(path.join(root, "public/covers/khat.webp")));
  assert.match(song().said, /khat +ready to check/);

  write({ recording: { ...leave, allows: ["host"] } });
  assert.ok(!song("check", "khat").ok);
  assert.deepEqual(readdirSync(ready("khat")), [], "and what was laid out before is gone");
  write();
  writeFileSync(at("licensed", "khat", "audio.mp3"), "another");
  assert.match(song("check", "khat").said, /not the one that was imported/);
});

/** The same, with a bucket to reach. That is in this process, so nothing here may stand still meanwhile. */
function reach(bucket: { url: string }, change: Record<string, string>, ...words: string[]) {
  const env = { ...process.env, LICENSED_DIR: at("licensed"), SONGS_DIR: at("songs"), RECORDS_DIR: at("records"), R2_ACCOUNT_ID: "test", R2_ENDPOINT: bucket.url, R2_BUCKET: "gifts", ...SONGS, ...UPLOADER, ...change };
  return new Promise<{ ok: boolean; said: string }>((done) =>
    execFile(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--import", "./tests/setup.mjs", "tools/song.mjs", ...words], { cwd: root, env }, (err, out, wrong) => done({ ok: !err, said: out + wrong })));
}

test("sent straight to the bucket: every cover and record, and only the recording there is leave for", { skip }, async () => {
  assert.ok(song("import", "khat", at("songs", "Song 6.wav")).ok);
  const leave = { status: "licensed", holder: "Test", reference: "T", allows: ["host", "stream", "commercial"] };
  const mine = () => read("licensed", "khat", "song.json");
  const write = (change: object = {}) => writeFileSync(at("licensed", "khat", "song.json"), JSON.stringify({ ...mine(), isrc: "ZZTST2600001", version: { kind: "published" }, recording: leave, composition: [leave], territory: "world", from: "2026-01-01", until: "2090-01-01", verification: { status: "verified", by: "A test", on: "2026-12-25" }, ...change }));
  write();
  const bucket = await openBucket();
  try {
    const none = await reach(bucket, { R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY: "" }, "upload");
    assert.ok(!none.ok);
    assert.match(none.said, /- R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY\n/);
    const wrong = await reach(bucket, { R2_MUSIC_BUCKET: "gifts" }, "upload");
    assert.ok(!wrong.ok);
    assert.match(wrong.said, /the bucket the gifts are in/);
    assert.deepEqual([bucket.kept.size, bucket.songs.size, bucket.asked.length], [0, 0, 0]);

    const { ok, said } = await reach(bucket, {}, "upload");
    assert.ok(ok, said);
    assert.equal(said.match(/NOT its recording/g)?.length, 10);
    assert.match(said, /khat +cover, record and recording are there/);
    assert.deepEqual([...bucket.songs.keys()].sort(), [...IDS.flatMap((id) => [`songs/${id}/cover.webp`, `songs/${id}/song.json`]), "songs/khat/audio.mp3"].sort());
    assert.equal(bucket.kept.size, 0, "and nothing went where the gifts are");
    const puts = bucket.asked.filter((a: string) => a.startsWith("PUT songs/khat"));
    assert.deepEqual(puts, ["PUT songs/khat/cover.webp", "PUT songs/khat/audio.mp3", "PUT songs/khat/song.json"], "the record last");
    const there = JSON.parse(String(bucket.songs.get("songs/bairan/song.json")!.bytes));
    assert.deepEqual([there.title, there.recording.status, there.upload.status], ["Bairan", "not licensed", "not uploaded"]);

    // And the site's own code plays that one, and none of the others.
    Object.assign(process.env, { R2_ACCOUNT_ID: "test", R2_ENDPOINT: bucket.url, R2_BUCKET: "gifts", ...SONGS });
    const { licensedPart, openTerms } = await import("@/lib/music/library");
    assert.deepEqual(Object.keys(await openTerms(null)), ["khat"]);
    const part = await licensedPart("khat", 2, 10, null);
    assert.ok(part && Math.abs((sniffMusic(part.bytes)?.seconds ?? 0) - 10) < 0.1);
    assert.equal(await licensedPart("bairan", 2, 10, null), null);

    // Sent again, nothing is sent.
    const before = bucket.asked.length;
    assert.ok((await reach(bucket, {}, "upload")).ok);
    assert.deepEqual(bucket.asked.slice(before).filter((a: string) => a.startsWith("PUT")), []);
    assert.match((await reach(bucket, {}, "bucket")).said, /khat +cover +record +recording, [\d.]+ MB +PLAYS\n/);

    // Leave that has run out is no leave.
    write({ from: "2020-01-01", until: "2021-01-01" });
    assert.match((await reach(bucket, {}, "upload", "khat")).said, /NOT its recording[^]*last day/);
    assert.match((await reach(bucket, {}, "bucket")).said, /khat +cover +record +recording, [\d.]+ MB +does not play/);
    assert.ok((await reach(bucket, {}, "remove", "khat")).ok);
    assert.ok(!bucket.songs.has("songs/khat/audio.mp3") && bucket.songs.has("songs/khat/cover.webp"));
  } finally {
    await bucket.close();
  }
});

test("trying the bucket says so when a key can do more than it should", { skip }, async () => {
  const bucket = await openBucket();
  try {
    const good = await reach(bucket, {}, "try");
    assert.ok(good.ok, good.said);
    assert.equal(good.said.match(/✔/g)?.length, 9);
    // The key for uploading, given to the site by mistake.
    const wide = await reach(bucket, { R2_MUSIC_ACCESS_KEY_ID: "writer", R2_MUSIC_SECRET_ACCESS_KEY: "writer" }, "try");
    assert.ok(!wide.ok);
    assert.match(wide.said, /✖ the site's key cannot write/);
    assert.match(wide.said, /✖ the site's key cannot delete/);
    assert.deepEqual([bucket.songs.size, bucket.kept.size], [0, 0], "and it leaves nothing behind");
  } finally {
    await bucket.close();
  }
});
