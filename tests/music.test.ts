/**
 * The songs: what may be played and what may not, what is kept of a file and
 * what is not, and that a song goes when its gift does.
 */
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { SONGS, openBucket } from "./bucket.mjs";
import { CATALOGUE, MOODS, matches, partOf, providersOf, termsOf } from "@/lib/music/catalogue";
import { CLIP, exactly, heightsOf, isAll, isHeights, moved, readClip, readPart, readHeights, usualClip } from "@/lib/music/clip";
import { m4aOf, wavOf } from "@/lib/music/make";
import { BEFORE, MUSIC } from "@/lib/music/song";
import { AT_REST, DECK, RESTING, TAKES, armAngle, needleAt, reachOf, swung } from "@/lib/music/tonearm";
import { LARGEST, readLicence } from "@/lib/music/licence";
import { nameFrom, readTags, withoutTags } from "@/lib/music/tags";
import { FADE_OUT, fadesFor, levelFor } from "@/lib/video/score";
import { mp3Cut, sniffMusic } from "@/lib/gift/audio";

const MINUTE = 60_000, DAY = 86_400_000;
const START = Date.parse("2026-12-25T10:00:00.000Z");
const bytesOf = (at: string) => new Uint8Array(readFileSync(new URL(at, import.meta.url)));
const sound = (name: string) => bytesOf(`./audio/${name}`);
const file = (name: string) => new Blob([sound(name)]);
/** Ninety seconds of one tone, rising. */
const RAMP = bytesOf("./audio/ramp.mp3");
const print = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const has = (bytes: Uint8Array, words: string) => Buffer.from(bytes).includes(words);

type Route = (token: string, headers?: Record<string, string>) => Promise<Response>;
let bucket: Awaited<ReturnType<typeof openBucket>>;
let create: (req: Request) => Promise<Response>;
let music: Route, sample: Route;
let shelf: (headers?: Record<string, string>) => Promise<Response>;
let withdraw: (token: string, key: string) => Promise<Response>;
let tidy: typeof import("@/lib/gift/tidy").tidy;

let now = START;
/** Each test on a day of its own, so that nothing remembered from the last one is fresh. */
const later = (ms: number) => mock.timers.setTime((now += ms));
let n = 0;
const someone = () => `10.4.${++n >> 8}.${n & 255}`;

before(async () => {
  bucket = await openBucket();
  Object.assign(process.env, { R2_ACCOUNT_ID: "test", R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test", R2_BUCKET: "test", R2_ENDPOINT: bucket.url, ...SONGS });
  const req = (headers = {}, method = "GET") => new Request("http://x/", { method, headers: { "x-forwarded-for": someone(), ...headers } });
  create = (await import("@/app/api/gift/route")).POST;
  const song = await import("@/app/api/gift/[token]/music/route");
  const heard = await import("@/app/api/music/[id]/route");
  const gift = await import("@/app/api/gift/[token]/route");
  music = (token, headers) => song.GET(req(headers), { params: Promise.resolve({ token }) });
  // "khat" is its usual part, and "khat?start=…" is whatever is asked for.
  sample = (id, headers) => {
    const at = new URL(id.includes("?") ? id : `${id}?start=0&length=25`, "http://x/api/music/");
    return heard.GET(new Request(at, { headers: { "x-forwarded-for": someone(), ...headers } }), { params: Promise.resolve({ id: id.split("?")[0] }) });
  };
  const all = await import("@/app/api/music/route");
  shelf = (headers) => all.GET(req(headers));
  withdraw = (token, key) => gift.DELETE(req({ "x-manage-key": key }, "DELETE"), { params: Promise.resolve({ token }) });
  ({ tidy } = await import("@/lib/gift/tidy"));
  mock.method(console, "error", () => {});
  mock.method(console, "info", () => {});
  mock.timers.enable({ apis: ["Date"], now });
});
after(async () => {
  mock.reset();
  mock.timers.reset();
  await bucket.close();
});
beforeEach(() => {
  later(10 * DAY);
  bucket.kept.clear();
  bucket.songs.clear();
  bucket.asked.length = bucket.refused.length = 0;
  bucket.breakOn();
});

type Parts = Record<string, string | Blob | object>;
function post(parts: Parts, headers: Record<string, string> = {}) {
  const body = new FormData();
  const photo = new Uint8Array(300).map((_, i) => (i * 31 + n) & 255);
  photo.set(new TextEncoder().encode("RIFF\0\0\0\0WEBP"));
  photo[20] = ++n;
  body.set("photo", new Blob([photo]), "photo");
  for (const [k, v] of Object.entries(parts)) {
    if (v instanceof Blob) body.set(k, v, k);
    else body.set(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  return create(new Request("http://x/api/gift", { method: "POST", body, headers: { "x-forwarded-for": someone(), ...headers } }));
}
async function send(parts: Parts, headers?: Record<string, string>) {
  const res = await post(parts, headers);
  assert.equal(res.status, 201, await res.clone().text());
  return (await res.json()) as { token: string; manageKey: string };
}
async function refused(parts: Parts, status: number, says: RegExp) {
  const was = bucket.kept.size;
  const res = await post(parts);
  assert.equal(res.status, status);
  assert.match(((await res.json()) as { error: string }).error, says);
  assert.equal(bucket.kept.size, was, "and nothing was kept");
}
const put = (key: string, body: Uint8Array | object) =>
  bucket.kept.set(key, { bytes: Buffer.from(body instanceof Uint8Array ? body : JSON.stringify(body)), type: "x" });
const recordOf = (token: string) => JSON.parse(String(bucket.kept.get(`g/${token}.json`)!.bytes));
/** Twelve seconds, with somebody's name on them, as it might come from a browser that tidied nothing. */
const part = () => new Blob([bytesOf("./audio/tagged.mp3").slice(0, 2000), mp3Cut(RAMP, 20, 12)!]);
const MINE = { title: "Evening Walk", mine: true };

/* --- the catalogue ------------------------------------------------------------- */

test("the eleven songs are all there, under their own names, and there is no twelfth", () => {
  assert.deepEqual(CATALOGUE.map((e) => `${e.title} | ${e.by}`), [
    "Dilruba Dilnasheen | Rito Riba", "Barsaat | Banjaare", "Alfaaz | Hamza Malik, Zain Zohaib", "Arz Kiya Hai | Anuv Jain",
    "Bairan | Banjaare", "Gehra Hua | Arijit Singh", "Khat | Navjot Ahuja", "Jo Tum Mere Ho | Anuv Jain", "Guzarish | Satinder Sartaaj",
    "Tu Mil Jaaye | Arijit Singh, Sachin-Jigar", "KALYANI (with Shreya Ghoshal) | ARJN",
  ]);
  assert.equal(new Set(CATALOGUE.map((e) => e.id)).size, 11);
  for (const e of CATALOGUE) {
    assert.ok(e.moods.length, e.title);
    assert.equal(termsOf(e, {}), null, `${e.title} does not pretend`);
  }
  for (const m of Object.keys(MOODS)) assert.ok(CATALOGUE.some((e) => e.moods.includes(m as never)), m);
});

test("every song has a picture of its own, and so has one from somebody's device", () => {
  const seen = new Set<string>();
  for (const id of [...CATALOGUE.map((e) => e.id), "yours"]) {
    const art = bytesOf(`../public/covers/${id}.webp`);
    assert.ok(has(art.subarray(0, 12), "WEBP") && art.length > 5000 && art.length < 60_000, id);
    seen.add(print(art));
  }
  assert.equal(seen.size, 12);
  for (const e of CATALOGUE) assert.equal(e.cover.art, `/covers/${e.id}.webp`);
});

/* --- the part ------------------------------------------------------------------- */

test("a part is a minute at the most, thirty seconds to begin with, as short as anybody likes, and never leaves its song", () => {
  assert.deepEqual(CLIP, { least: 0.1, usual: 30, most: 60 });
  assert.deepEqual(usualClip(240), { start: 0, length: 30 });
  assert.deepEqual(usualClip(6.57), { start: 0, length: 6.5 }, "all of a short one");
  assert.deepEqual(usualClip(12.37), { start: 0, length: 12.3 }, "all of a short one, and not a moment more");
  const from = { start: 100, length: 25 };
  assert.deepEqual(moved(from, "all", 60.04, 240), { start: 60, length: 25 });
  assert.deepEqual(moved(from, "all", -5, 240), { start: 0, length: 25 });
  assert.deepEqual(moved(from, "all", 999, 240), { start: 215, length: 25 });
  // Spotify begins at whole seconds.
  assert.deepEqual(moved(from, "all", 60.6, 240, 1), { start: 61, length: 25 });
  assert.deepEqual(moved({ start: 0, length: 12.5 }, "all", 99, 28.2, 1), { start: 15, length: 12.5 }, "and not so late that it runs out");
  assert.deepEqual(moved({ start: 3, length: 9.5 }, "start", 99, 28.2, 1), { start: 12, length: 0.5 });
  assert.deepEqual(moved({ start: 30, length: 45.5 }, "start", 0, 240, 1), { start: 16, length: 59.5 }, "sixty at the most");
  assert.deepEqual(readPart(5, 10, 28.233), { start: 5, length: 10, of: 28.233 });
  for (const [start, length, of] of [[5, 10, 0], [5, 10, 14], [0, 60.1, 200], [-1, 5, 28], [0, 5, NaN], [0, 5, "28"], [0, 5, 1e9], [undefined, 5, 28]]) assert.equal(readPart(start, length, of), null, `${start} ${length} ${of}`);
  assert.deepEqual([isAll({ ...usualClip(28.233), of: 28.233 }), isAll({ start: 0, length: 28, of: 28.233 }), isAll({ start: 0, length: 30, of: 200 })], [true, false, false]);
  assert.deepEqual(moved(from, "start", 0, 240), { start: 65, length: 60 }, "sixty at the most");
  assert.deepEqual(moved(from, "start", 124, 240), { start: 124, length: 1 }, "one second is a part");
  assert.deepEqual(moved(from, "start", 200, 240), { start: 124.9, length: 0.1 }, "and nothing is not");
  assert.deepEqual(moved(from, "end", 200, 240), { start: 100, length: 60 });
  assert.deepEqual(moved(from, "end", 101, 240), { start: 100, length: 1 });
  assert.deepEqual(moved(from, "end", 0, 240), { start: 100, length: 0.1 });
  assert.deepEqual(moved({ start: 220, length: 10 }, "end", 260, 240), { start: 220, length: 20 }, "to the end of the song");
  // Whatever is done to it, by however odd an amount, it is still one that may be sent.
  let clip = usualClip(181.27);
  for (let i = 0; i < 4000; i++) {
    clip = moved(clip, (["start", "end", "all"] as const)[i % 3], ((i * 7919) % 26000) / 100 - 40, 181.27);
    assert.deepEqual(readClip(clip.start, clip.length, 181.27), clip, JSON.stringify(clip));
  }
});

test("a part that somebody else asks for is one that could be chosen, or is none", () => {
  for (const [start, length] of [[0, 0.1], [0, 10], [0, 30], [0, 60], [30, 60], [65, 25], [89.9, 0.1]]) assert.deepEqual(readClip(start, length, 90), { start, length });
  for (const [start, length] of [[0, 0], [0, 0.04], [0, -5], [0, 60.1], [0, 90], [31, 60], [-1, 25], [66, 25], [90, 10], [NaN, 25], [0, NaN], [0, Infinity], ["0", 25], [0, "25"], [null, null], [undefined, 25]] as [unknown, unknown][]) {
    assert.equal(readClip(start, length, 90), null, `${start} ${length}`);
  }
  assert.equal(partOf("khat", { start: 72.5, length: 25 }), "/api/music/khat?start=72.5&length=25");
  assert.deepEqual([exactly(0), exactly(72.5), exactly(59.96), exactly(245)], ["0:00.0", "1:12.5", "1:00.0", "4:05.0"]);
});

test("how loud a song is all the way along is written in six hundred letters, and read back", () => {
  const side = Float32Array.from({ length: 48_000 }, (_, i) => (i < 24_000 ? 0.25 : 0.5) * (i % 2 ? 1 : -1));
  const said = heightsOf([side]);
  assert.ok(isHeights(said));
  const [quiet, loud] = readHeights(said, 2);
  assert.ok(Math.abs(quiet - 0.5) < 0.02 && loud === 1, `${quiet} ${loud}`);
  assert.equal(readHeights(said, 92).length, 92);
  assert.ok(isHeights(heightsOf([new Float32Array(9000)])), "silence too");
  for (const no of [undefined, "", "A".repeat(599), "<".repeat(600)]) assert.equal(isHeights(no), false);
});

test("a part is cut out of an MP3 at the right place, to the frame, and out of the end of it", () => {
  const frame = 1152 / 44_100;
  for (const [start, length] of [[0, 25], [32.5, 25], [0, 60], [30, 60], [80, 10], [47.3, 0.1], [89, 1]]) {
    const part = mp3Cut(RAMP, start, length)!;
    assert.ok(Math.abs(sniffMusic(part)!.seconds! - length) <= frame, `${start} ${length}`);
    const at = Buffer.from(RAMP).indexOf(Buffer.from(part));
    assert.ok(at >= 0, "the very same bytes");
    assert.ok(Math.abs((at / RAMP.length) * 90 - start) <= frame + 0.03, `${start}: ${(at / RAMP.length) * 90}`);
  }
  assert.equal(mp3Cut(RAMP, 75, 25), null, "there is not that much left");
  assert.equal(mp3Cut(new Uint8Array(400), 0, 10), null);
});

test("a part made small on somebody's device is a file that says how long it is, and nothing else", () => {
  const side = Float32Array.from({ length: 32_000 * 12 }, (_, i) => Math.sin(i / 9) * 1.2);
  return wavOf([side, side], 32_000).arrayBuffer().then((b) => {
    const wav = new Uint8Array(b);
    assert.deepEqual(sniffMusic(wav), { type: "audio/wav", seconds: 12 });
    assert.deepEqual(withoutTags(wav, "audio/wav"), wav, "it is already bare");
    const said = bytes(wav.subarray(0, 36), "LIST", [NAME.length + 1, 0, 0, 0], NAME, [0], wav.subarray(36), "id3 ", [NAME.length + 1, 0, 0, 0], NAME, [0]);
    assert.deepEqual(sniffMusic(said), { type: "audio/wav", seconds: 12 });
    assert.deepEqual(withoutTags(said, "audio/wav"), wav, "and what was written round it goes");
    for (let cut = 0; cut < 90; cut++) assert.doesNotThrow(() => withoutTags(said.slice(0, cut), "audio/wav"));
    const packets = Array.from({ length: 431 }, (_, i) => new Uint8Array(300 + (i % 7)).fill(i));
    const m4a = m4aOf(packets, new Uint8Array([0x12, 0x10]), 44_100, 2);
    const heard = sniffMusic(m4a)!;
    assert.equal(heard.type, "audio/mp4");
    assert.ok(Math.abs(heard.seconds! - (431 * 1024) / 44_100) < 0.01);
    assert.deepEqual(withoutTags(m4a, "audio/mp4"), m4a, "there is nothing in it to leave out");
  });
});

test("a song is found by its name or by whoever sings it, however it is typed", () => {
  const find = (s: string) => CATALOGUE.filter((e) => matches(e, s)).map((e) => e.id);
  assert.deepEqual(find("  DIL dilna "), ["dilruba-dilnasheen"]);
  assert.deepEqual(find("banjaare"), ["barsaat", "bairan"]);
  assert.deepEqual(find("K\u0101lyani"), ["kalyani"], "with a long a that it does not have");
  assert.equal(find("").length, CATALOGUE.length);
  assert.deepEqual(find("no such song"), []);
});

/* --- the player ------------------------------------------------------------------ */

test("the needle is in the grooves from the first note to the last, and off the record at rest", () => {
  const from = (angle: number) => {
    const p = needleAt(angle);
    return Math.hypot(p.x - DECK.disc.x, p.y - DECK.disc.y);
  };
  let last = Infinity;
  for (let i = 0; i <= 50; i++) {
    const r = from(armAngle(i / 50));
    assert.ok(r < last && r < DECK.disc.r - 2 && r > DECK.label + 2, `${i}: ${r}`);
    last = r;
  }
  assert.ok(Math.abs(from(armAngle(0)) - DECK.outer) < 0.1 && Math.abs(last - DECK.inner) < 0.1);
  assert.ok(from(AT_REST) > DECK.disc.r + 10);
  const p = needleAt(AT_REST);
  assert.ok(p.x < DECK.width && p.y < DECK.height && p.x > 0 && p.y > 0, "and still on the deck");
});

test("the arm is over the record in well under half a second, is lifted on the way, and never jumps", () => {
  assert.ok(TAKES.groove <= 500 && TAKES.rest <= 600 && TAKES.hop <= 250);
  const start = { angle: armAngle(0), down: 1 };
  for (const [from, to] of [[RESTING, start], [start, RESTING], [start, { angle: armAngle(1), down: 1 }]] as const) {
    assert.deepEqual(swung(from, to, 0).angle, from.angle);
    assert.deepEqual([swung(from, to, 1), swung(from, to, 7)], [to, to]);
    const way = Array.from({ length: 61 }, (_, i) => swung(from, to, i / 60));
    const whole = Math.abs(to.angle - from.angle), towards = Math.sign(to.angle - from.angle);
    way.slice(1).forEach((a, i) => {
      const step = (a.angle - way[i].angle) * towards;
      assert.ok(step >= -1e-9 && step < whole * 0.04, `one way only, and smoothly: ${step} of ${whole}`);
    });
    assert.equal(way[30].down, 0, "off the record while it crosses");
  }
  assert.equal(reachOf(RESTING, start), 1);
  assert.ok(reachOf(start, { angle: armAngle(0.1), down: 1 }) < 0.5, "less of a way takes less time");
});

test("a very short part of an MP3 is still something that can be played, and a whole minute is a minute", () => {
  for (const length of [0.1, 0.5, 1, 60]) {
    const cut = mp3Cut(RAMP, 20, length)!, heard = sniffMusic(cut);
    assert.ok(heard?.type === "audio/mpeg" && Math.abs(heard.seconds! - length) < 0.06, `${length}: ${heard?.seconds}`);
  }
  assert.equal(mp3Cut(RAMP, 20, 0), null);
});

test("under a film a song comes in, goes out, and is never too loud", () => {
  assert.equal(levelFor(0.5), 1);
  assert.ok(levelFor(1.4) * 1.4 <= 0.85 + 1e-9);
  const long = fadesFor(68, 36.5);
  assert.equal(long.gone, 36.5);
  assert.equal(long.from, 36.5 - FADE_OUT);
  for (const s of [0.4, 2, 5, 20, 36.5]) {
    const f = fadesFor(s, 36.5);
    assert.ok(0 < f.full && f.full <= f.from && f.from < f.gone && f.gone === s, String(s));
  }
});

/* --- files --------------------------------------------------------------------------- */

test("a song is known by what is in it, and by nothing else", () => {
  const kind = (b: Uint8Array) => { const h = sniffMusic(b); return h && [h.type, h.seconds === null ? null : Math.round(h.seconds)]; };
  assert.deepEqual(kind(sound("tagged.mp3")), ["audio/mpeg", 6]);
  assert.deepEqual(kind(sound("long.mp3")), ["audio/mpeg", 95]);
  assert.deepEqual(kind(sound("tagged.m4a")), ["audio/mp4", 6]);
  assert.deepEqual(kind(sound("vorbis.ogg")), ["audio/ogg", 4]);
  assert.equal(kind(sound("whole.mp4"))?.[0], "audio/mp4");
  assert.equal(sniffMusic(sound("film.mp4")), null, "a film is not a song");
  assert.equal(sniffMusic(sound("film.webm")), null);
  for (const junk of ["", "hello", "<html><script>", "ID3", "ID3\x03\0\0\0\0\0\x20", "\xff\xfb\x90\x00"]) {
    assert.equal(sniffMusic(new Uint8Array(Buffer.from(junk, "latin1"))), null, JSON.stringify(junk));
  }
  assert.equal(sniffMusic(new Uint8Array(4000).fill(255)), null);
});

test("what is written in a file is shown to its owner and left out of what is sent", () => {
  for (const [name, type] of [["tagged.mp3", "audio/mpeg"], ["tagged.m4a", "audio/mp4"]] as const) {
    const whole = sound(name);
    assert.deepEqual(readTags(whole, type), { title: "Evening Walk", artist: "The Testers" }, name);
    assert.ok(has(whole, "buyer@example.com"));
    const bare = withoutTags(whole, type)!;
    for (const w of ["buyer@example.com", "Evening Walk", "The Testers", "PNG"]) assert.ok(!has(bare, w), `${name} still says ${w}`);
    assert.deepEqual(readTags(bare, type), { title: "", artist: "" });
    assert.deepEqual(sniffMusic(bare)?.type, type);
    assert.ok(Math.abs(sniffMusic(bare)!.seconds! - sniffMusic(whole)!.seconds!) < 0.1, "and it is as long as it was");
  }
  // Cut short anywhere, it is read as far as it goes and no further.
  const mp3 = sound("tagged.mp3"), m4a = sound("tagged.m4a");
  for (let cut = 0; cut < 400; cut += 7) {
    assert.doesNotThrow(() => (readTags(mp3.slice(0, cut), "audio/mpeg"), withoutTags(mp3.slice(0, cut), "audio/mpeg")));
    assert.doesNotThrow(() => (readTags(m4a.slice(0, cut), "audio/mp4"), withoutTags(m4a.slice(0, cut), "audio/mp4")));
  }
  for (const [name, type] of [["tagged.ogg", "audio/ogg"], ["vorbis.webm", "audio/webm"], ["tagged.m4a", "audio/mp4"], ["tagged.mp3", "audio/mpeg"]] as const) {
    const whole = sound(name);
    for (let cut = 0; cut < whole.length; cut += 211) {
      const bare = withoutTags(whole.slice(0, cut), type);
      assert.ok(!bare || !has(bare, NAME), `${name} cut at ${cut}`);
    }
  }
});

const bytes = (...parts: (string | number[] | Uint8Array)[]) => new Uint8Array(Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p)))));
const be = (n: number, wide = 4) => Array.from({ length: wide }, (_, i) => Math.floor(n / 256 ** (wide - 1 - i)) % 256);
const NAME = "buyer@example.com";

test("nothing is left written in any kind of file that is taken", () => {
  for (const [name, type] of [["tagged.ogg", "audio/ogg"], ["tagged.opus", "audio/ogg"], ["tagged.webm", "audio/webm"], ["vorbis.webm", "audio/webm"]] as const) {
    const whole = sound(name);
    assert.ok(has(whole, NAME), `${name} says it to begin with`);
    const bare = withoutTags(whole, type)!;
    for (const w of [NAME, "Evening Walk", "The Testers", "Lavf", "Lavc"]) assert.ok(!has(bare, w), `${name} still says ${w}`);
    assert.deepEqual(sniffMusic(bare), sniffMusic(whole), name);
  }
});

test("wherever in an MP3 it is written, it is left out", () => {
  const mp3 = withoutTags(sound("tagged.mp3"), "audio/mpeg")!;
  const id3 = (body: string) => bytes("ID3\x03\0\0", [0, 0, body.length >> 7, body.length & 127], body);
  const v1 = bytes("TAG", NAME.padEnd(125));
  const ape = bytes("APETAGEX", NAME, new Uint8Array(30), "APETAGEX", [208, 7, 0, 0, 79, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], new Uint8Array(8));
  const half = mp3.length >> 1;
  for (const [what, file] of Object.entries({
    "two at the front": bytes(id3(NAME), id3(NAME), mp3),
    "ape at the front": bytes(ape, mp3),
    "three at the back": bytes(mp3, ape, v1, id3(NAME)),
    "lyrics at the back": bytes(mp3, "LYRICSBEGIN", NAME, "000028LYRICS200", v1),
    "in the middle": bytes(mp3.slice(0, half), id3(NAME), mp3.slice(half)),
    "after a frame cut short": bytes(mp3.slice(0, -40), v1),
  })) {
    const bare = withoutTags(file, "audio/mpeg")!;
    assert.ok(!has(bare, NAME) && !has(bare, "TAG"), what);
    assert.ok(bare.length > mp3.length - 1500, `${what}: ${mp3.length - bare.length} bytes of the song went too`);
  }
  assert.deepEqual(withoutTags(bytes(id3(NAME), mp3, v1), "audio/mpeg"), mp3, "to the last byte");
});

test("an MP4 that hides something in an odd way has it painted over, or is refused", () => {
  const m4a = sound("tagged.m4a");
  const wide = bytes(m4a, be(1), "uuid", be(16 + 16 + NAME.length, 8), new Uint8Array(16), NAME);
  const old = bytes(m4a, be(8 + NAME.length), "free", NAME, be(8 + NAME.length), "abcd", NAME, be(0), "skip", NAME);
  for (const file of [wide, old]) {
    const bare = withoutTags(file, "audio/mp4")!;
    assert.ok(!has(bare, NAME));
    assert.equal(bare.length, file.length);
    assert.equal(sniffMusic(bare)!.type, "audio/mp4");
  }
  // A shop's box can be inside the one that older files keep beside the sound.
  const at = Buffer.from(m4a).indexOf("esds") - 4;
  const inner = bytes(be(12), "frma", "mp4a", be(8 + NAME.length), "pinf", NAME);
  const nested = bytes(m4a.slice(0, at), be(8 + inner.length), "wave", inner, m4a.slice(at));
  for (const name of ["mp4a", "stsd", "stbl", "minf", "mdia", "trak", "moov"]) {
    const box = Buffer.from(nested).lastIndexOf(name, at) - 4;
    assert.ok(box > 0, name);
    nested.set(be(Buffer.from(nested).readUInt32BE(box) + 8 + inner.length), box);
  }
  assert.ok(has(nested, NAME) && !has(withoutTags(nested, "audio/mp4")!, NAME), "in a wave");
  const stuffed = m4a.slice();
  stuffed.set(Buffer.from("esds"), Buffer.from(m4a).indexOf("udta"));
  assert.ok(!has(withoutTags(stuffed, "audio/mp4")!, NAME), "under a name that is allowed");
  // What follows cannot be followed, so none of it can be vouched for.
  assert.equal(withoutTags(bytes(m4a, be(5), "uuid", NAME), "audio/mp4"), null);
  // Half of something is not sent.
  assert.ok(!has(withoutTags(bytes(m4a, be(900), "uuid", NAME), "audio/mp4")!, NAME));
  const words = m4a.slice();
  words.set(Buffer.from("text"), Buffer.from(m4a).indexOf("soun"));
  assert.equal(withoutTags(words, "audio/mp4"), null, "a track of words is not a song");
});

/* --- sending one ------------------------------------------------------------------------ */

test("a song and which part of it are kept with the gift, by name alone", async () => {
  place("khat");
  const { token } = await send({ music: { track: "khat", start: 41.5, length: 25 } });
  assert.deepEqual(recordOf(token).music, { kind: "track", id: "khat", start: 41.5, length: 25 });
  assert.deepEqual(bucket.keys("music/"), []);
  assert.deepEqual(bucket.keys("capsule/"), [], "and there is nothing to come back for");
  const heard = await music(token);
  assert.equal(heard.status, 200);
  assert.deepEqual(new Uint8Array(await heard.arrayBuffer()), mp3Cut(RAMP, 41.5, 25), "that part, and not a second of the rest");
  // The part has to be said, and has to be one that there is.
  for (const part of [{}, { start: 0 }, { start: 0, length: 0 }, { start: 0, length: 60.1 }, { start: 70, length: 25 }, { start: -1, length: 25 }, { start: "0", length: "25" }]) {
    await refused({ music: { track: "khat", ...part } }, 400, /up to 60 seconds/);
  }
});

test("a song that Spotify plays is kept as its name there, with nothing of it here", async () => {
  const { token } = await send({ music: { track: "khat", provider: "spotify" } });
  assert.deepEqual(recordOf(token).music, { kind: "spotify", id: "khat", track: "3gixnmepHSsyAuho34rprN", part: null });
  assert.deepEqual([bucket.keys("music/"), bucket.keys("capsule/")], [[], []]);
  assert.equal((await music(token)).status, 404);
  // Which of Spotify's songs it is, is not for the page to say.
  const { token: other } = await send({ music: { track: "khat", provider: "spotify", spotify: "0000000000000000000000", start: 5, length: 10 } });
  assert.deepEqual(recordOf(other).music, recordOf(token).music);
  await refused({ music: { track: "tum-hi-ho", provider: "spotify" } }, 400, /not one we know/);
  // Which part of it, and of how much, or all there is.
  const { token: some } = await send({ music: { track: "khat", provider: "spotify", part: { start: 5, length: 10.5, of: 21.333, id: "x" } } });
  assert.deepEqual(recordOf(some).music, { kind: "spotify", id: "khat", track: "3gixnmepHSsyAuho34rprN", part: { start: 5, length: 10.5, of: 21.333 } });
  for (const part of [null, "5", {}, { start: 5, length: 61, of: 200 }, { start: 15, length: 10, of: 21 }, { start: 5, length: 10 }]) await refused({ music: { track: "khat", provider: "spotify", part } }, 400, /up to 60 seconds/);
  for (const provider of ["youtube", "", null, 7, "__proto__"]) await refused({ music: { track: "khat", provider, start: 0, length: 25 } }, 400, /played from/);
  // One that has been spoiled is no song, and the rest of the gift is as it was.
  const { readGift } = await import("@/lib/gift/store");
  for (const track of ["", "short", "3gixnmepHSsyAuho34rpr/", 7]) {
    put(`g/${token}.json`, { ...recordOf(token), music: { kind: "spotify", id: "khat", track } });
    const read = await readGift(token);
    assert.deepEqual([read!.token, read!.music], [token, null], String(track));
  }
});

test("each of the eleven is on Spotify, and ours goes first where there is leave to play it", async () => {
  const all = CATALOGUE.map((e) => e.spotify);
  assert.ok(all.every((id) => /^[A-Za-z0-9]{22}$/.test(id!)));
  assert.equal(new Set(all).size, 11);
  for (const e of CATALOGUE) assert.deepEqual(providersOf(e, {}), ["spotify"]);
  place("khat");
  const { licensed } = await (await shelf()).json();
  assert.deepEqual(providersOf(CATALOGUE.find((e) => e.id === "khat")!, licensed), ["library", "spotify"]);
});

test("nobody can hear or be sent the whole of a song", async () => {
  place("khat");
  for (const [start, length] of [[0, 0.1], [0, 10], [30, 60], [60, 30]]) {
    const res = await sample(`khat?start=${start}&length=${length}`);
    assert.deepEqual([res.status, res.headers.get("content-type")], [200, "audio/mpeg"]);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), mp3Cut(RAMP, start, length));
  }
  for (const asked of ["khat?", "khat?start=0", "khat?length=25", "khat?start=0&length=90", "khat?start=0&length=0", "khat?start=0&length=60.1", "khat?start=66&length=25", "khat?start=x&length=25", "khat?start=&length="]) assert.equal((await sample(asked)).status, 404, asked);
});

test("a song cannot be sent while there is no leave to play it, nor one that is not of the eleven", async () => {
  await refused({ music: { track: "khat", start: 0, length: 25 } }, 409, /cannot be played/);
  for (const track of ["tum-hi-ho", "first-rain", "nothing", "", 7, null, "__proto__", "constructor"]) await refused({ music: { track, start: 0, length: 25 } }, 400, /not one we know/);
  await refused({ music: "not json" }, 400, /not one we know/);
  assert.equal((await sample("khat")).status, 404);
  assert.deepEqual(await (await shelf()).json(), { licensed: {} });
});

test("a file is kept privately, bare, where the rule for ordinary gifts does not reach", async () => {
  const { token } = await send({ music: { ...MINE, title: " Evening\u202e\n  Walk " }, song: part() });
  const [key] = bucket.keys("music/gift/");
  assert.match(key, /^music\/gift\/[0-9a-f]{40}$/);
  const kept = bucket.kept.get(key)!.bytes;
  assert.ok(!has(kept, "buyer@example.com"));
  const { kind, type, seconds, title } = recordOf(token).music;
  assert.deepEqual([kind, type, Math.round(seconds), title], ["own", "audio/mpeg", 12, "Evening Walk"]);

  const all = await music(token);
  assert.equal(all.status, 200);
  assert.equal(all.headers.get("content-type"), "audio/mpeg");
  assert.equal(all.headers.get("x-content-type-options"), "nosniff");
  assert.match(all.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(Buffer.from(await all.arrayBuffer()), Buffer.from(kept));
  const some = await music(token, { range: "bytes=0-1" });
  assert.equal(some.status, 206);
  assert.equal(some.headers.get("content-range"), `bytes 0-1/${kept.length}`);
  assert.equal((await music(token, { range: "bytes=99999999-" })).status, 416);
});

test("what is not a song, is too much of one, or is nobody's to share, is refused", async () => {
  await refused({ music: { title: "x" }, song: part() }, 400, /yours to share/);
  await refused({ music: { title: "x", mine: "true" }, song: part() }, 400, /yours to share/);
  await refused({ song: part() }, 400, /yours to share/);
  await refused({ music: MINE, song: new Blob([]) }, 400, /empty/);
  await refused({ music: MINE, song: "words" }, 400, /empty/);
  await refused({ music: MINE, song: file("film.mp4") }, 415, /not one that can be played/);
  await refused({ music: MINE, song: new Blob(["<script>alert(1)</script>"], { type: "audio/mpeg" }) }, 415, /not one/);
  await refused({ music: MINE, song: file("long.mp3") }, 413, /60 seconds at most/);
  await refused({ music: MINE, song: new Blob([new Uint8Array(MUSIC.bytes + 1)]) }, 413, /too large/);
});

test("if anything fails on the way in, no song is left behind", async () => {
  bucket.breakOn((method, key) => method === "PUT" && key.startsWith("g/"));
  await assert.rejects(post({ music: MINE, song: part() }));
  bucket.breakOn();
  assert.deepEqual([...bucket.kept.keys()].filter((k) => !k.startsWith("capsule/due/")), []);
});

/* --- the same door as everything else ------------------------------------------------------ */

test("a song is behind the passcode, the day, the end and the withdrawal", async () => {
  const song = { music: MINE, song: part() };
  const locked = await send({ ...song, passcode: "petal" });
  // It gets as far as asking for the cookie, and there is none to be had here.
  // What a browser is told is in the browser tests.
  await assert.rejects(music(locked.token), /cookies/);

  const day = new Date(now + 2 * DAY).toISOString().slice(0, 10);
  const sealed = await send({ ...song, capsule: { date: day, time: "12:00", zone: "UTC" } });
  assert.equal((await music(sealed.token)).status, 423);

  const mine = await send(song);
  assert.equal((await music(mine.token)).status, 200);
  const { key } = recordOf(mine.token).music;
  assert.equal((await withdraw(mine.token, mine.manageKey)).status, 200);
  assert.equal((await music(mine.token)).status, 404);
  assert.ok(!bucket.kept.has(key), "and the file is gone at once");
  assert.equal(recordOf(mine.token).music.title, "");

  const short = await send(song);
  later(61 * MINUTE);
  assert.equal((await music(short.token)).status, 410);
  later(2 * DAY + 3 * 60 * MINUTE);
  assert.equal((await music(sealed.token)).status, 200, "and on its day it plays");
  assert.equal((await music("x".repeat(32))).status, 404);
});

test("a song that came with an ordinary gift is cleared away once the gift has closed", async () => {
  place("khat");
  const { token } = await send({ music: MINE, song: part() });
  const plain = await send({ music: { track: "khat", start: 0, length: 25 } });
  assert.equal(bucket.keys("capsule/due/").length, 1, "one slip, for the one with a file");
  assert.deepEqual(await tidy(now), { looked: 0, cleared: 0, kept: 0, failed: 0 }, "not before its day is over");
  later(DAY);
  assert.deepEqual(await tidy(now), { looked: 1, cleared: 1, kept: 0, failed: 0 });
  assert.deepEqual(bucket.keys("music/gift/"), []);
  assert.deepEqual(bucket.keys("capsule/due/"), []);
  assert.ok(!bucket.kept.has(`g/${token}.json`));
  assert.ok(bucket.kept.has(`g/${plain.token}.json`), "others are left to the rule");
  // Whatever a slip says, it cannot reach the songs there is leave to play.
  put(`capsule/due/${new Date(now - 2 * DAY).toISOString().slice(0, 10)}/${"A".repeat(32)}.json`, { files: ["songs/khat/audio.mp3", "songs/khat/song.json"] });
  await tidy(now);
  assert.equal(bucket.songs.size, 2);
  assert.deepEqual([bucket.asked.filter((a: string) => !/^(GET|HEAD) /.test(a)), bucket.refused], [[], []]);
});

test("the daily clearing out leaves a sealed gift's song alone until the gift has closed", async () => {
  const day = new Date(now + 5 * DAY).toISOString().slice(0, 10);
  const { token } = await send({ music: MINE, song: part(), capsule: { date: day, time: "12:00", zone: "UTC" } });
  const [key] = bucket.keys("music/gift/");
  const { expiresAt } = JSON.parse(String(bucket.kept.get(`capsule/gift/${token}.json`)!.bytes));
  const ends = Date.parse(expiresAt);
  let open = 0;
  for (let i = 0; now + DAY < ends; i++) {
    later(DAY);
    assert.equal((await tidy(now)).failed, 0);
    assert.ok(bucket.kept.has(key), `there on day ${i + 1}`);
    if ((await music(token)).status === 200) open++;
  }
  assert.ok(open > 25, `open on ${open} days`);
  later(3 * DAY);
  await tidy(now);
  assert.deepEqual([bucket.keys("music/"), bucket.keys("capsule/")], [[], []]);
});

test("a gift from before there were songs has none, and one spoiled has none", async () => {
  place("khat");
  const { token } = await send({ music: { track: "khat", start: 0, length: 25 } });
  const { readGift } = await import("@/lib/gift/store");
  const old = recordOf(token);
  for (const music of [undefined, 7, { kind: "track", id: "gone", start: 0, length: 25 }, { kind: "track", id: "khat" }, { kind: "track", id: "khat", start: 0, length: 200 }, { kind: "own" }, { kind: "own", key: "p/x", type: "text/html" }]) {
    put(`g/${token}.json`, { ...old, version: 3, music });
    assert.equal((await readGift(token))?.music, null, JSON.stringify(music));
  }
});

test("a gift sealed before there were the eleven still has the song it was sealed with", async () => {
  place("khat");
  const { token } = await send({ music: { track: "khat", start: 0, length: 25 } });
  const { readGift } = await import("@/lib/gift/store");
  for (const [id, { src, seconds }] of Object.entries(BEFORE)) {
    put(`g/${token}.json`, { ...recordOf(token), version: 4, music: { kind: "track", id } });
    const kept = (await readGift(token))?.music;
    assert.ok(kept?.kind === "track" && kept.id === id, id);
    assert.ok(Math.abs(sniffMusic(bytesOf(`../public${src}`))!.seconds! - seconds) < 0.2, `${id} is still there to play`);
  }
  // And one with a file as long as they could be then.
  put(`g/${token}.json`, { ...recordOf(token), version: 4, music: { kind: "own", key: `music/gift/${"a".repeat(40)}`, type: "audio/mp4", seconds: 88, title: "Ours" } });
  const own = (await readGift(token))?.music;
  assert.ok(own?.kind === "own" && own.seconds === 88);
});

/* --- where there is leave ------------------------------------------------------------------- */

const PLAY = ["host", "stream", "commercial"];
const FILM = [...PLAY, "sync"];
/** An agreement with nobody, for a recording of a tone. */
const LEAVE = {
  id: "khat", title: "Khat", artist: "Navjot Ahuja", isrc: "ZZTST2600001", version: { kind: "published" },
  audio: { key: "songs/khat/audio.mp3", type: "audio/mpeg", seconds: 90, bytes: RAMP.length, sha256: print(RAMP), heights: "Q".repeat(600) },
  artwork: { key: "songs/khat/cover.webp", type: "image/webp" },
  recording: { status: "licensed", holder: "Test Records", reference: "T-1", allows: PLAY },
  composition: [{ status: "licensed", holder: "Test Words", reference: "T-2", allows: PLAY }, { status: "licensed", holder: "Test Tunes", reference: "T-3", allows: PLAY }],
  synchronization: { status: "not licensed" },
  territory: "world" as string | string[],
  from: "2026-01-01",
  until: "no end",
  upload: { status: "uploaded", on: "2026-12-25" },
  verification: { status: "verified", by: "A test", on: "2026-12-25" },
};
const TO_FILM = { ...LEAVE, synchronization: { status: "licensed" }, recording: { ...LEAVE.recording, allows: FILM }, composition: LEAVE.composition.map((w) => ({ ...w, allows: FILM })) };
const licensed = async (headers?: Record<string, string>) => (await (await shelf(headers)).json()).licensed;
/** Puts a song's folder in the bucket of songs, as somebody would by hand. */
function place(id: string, change: object = {}, audio: Uint8Array | null = RAMP) {
  const lay = (name: string, bytes: Uint8Array) => bucket.songs.set(`songs/${id}/${name}`, { type: "application/octet-stream", bytes: Buffer.from(bytes) });
  if (audio) lay("audio.mp3", audio);
  lay("song.json", new TextEncoder().encode(JSON.stringify({ ...LEAVE, id, audio: { ...LEAVE.audio, key: `songs/${id}/audio.mp3` }, artwork: { ...LEAVE.artwork, key: `songs/${id}/cover.webp` }, ...change })));
}

test("with leave a song plays, and the page is not told what was agreed", async () => {
  place("khat");
  const { synchronization, recording, composition } = TO_FILM;
  place("guzarish", { synchronization, recording, composition });
  const said = await (await shelf()).text();
  const heights = LEAVE.audio.heights;
  assert.deepEqual(JSON.parse(said), { licensed: { khat: { seconds: 90, heights, sync: false }, guzarish: { seconds: 90, heights, sync: true } } });
  assert.equal((await sample("khat", { range: "bytes=0-9" })).status, 206);
  const { token } = await send({ music: { track: "khat", start: 0, length: 25 } });
  assert.equal((await music(token)).status, 200);
});

test("the songs are in a bucket of their own, and it is only ever read", async () => {
  place("khat");
  const { token } = await send({ music: { track: "khat", start: 0, length: 25 } });
  const mine = await send({ music: MINE, song: part() });
  for (const res of [await shelf(), await sample("khat"), await music(token), await music(mine.token)]) assert.equal(res.status, 200);
  later(2 * DAY);
  await tidy(now);
  assert.deepEqual(bucket.refused, [], "neither key was tried on the other's");
  assert.ok(bucket.asked.length > 2 && bucket.asked.every((a: string) => /^(GET|HEAD) /.test(a)), bucket.asked.join("\n"));
  assert.equal(bucket.songs.size, 2);

  // And what is in the gifts' bucket is never taken for one of them.
  for (const [k, v] of bucket.songs) bucket.kept.set(k, v);
  bucket.songs.clear();
  assert.deepEqual(await licensed(), {});
});

test("without a bucket for them, or with the gifts' given as theirs, no song plays", async () => {
  const kept = { ...process.env };
  const at = new URL("../src/lib/storage/r2.ts", import.meta.url).href;
  try {
    for (const [change, ready] of [[{}, true], [{ R2_MUSIC_BUCKET: "" }, false], [{ R2_MUSIC_ACCESS_KEY_ID: "" }, false], [{ R2_MUSIC_SECRET_ACCESS_KEY: "" }, false], [{ R2_MUSIC_BUCKET: "test" }, false]] as const) {
      Object.assign(process.env, SONGS, change);
      const { LIBRARY, storageReady, getObject } = (await import(`${at}?${++n}`)) as typeof import("@/lib/storage/r2");
      assert.deepEqual([storageReady(LIBRARY), storageReady()], [ready, true], JSON.stringify(change));
      if (!ready) await assert.rejects(getObject("songs/khat/song.json", LIBRARY), /not configured/);
    }
  } finally {
    Object.assign(process.env, kept);
  }
});

test("all eleven can be let in by what is in the bucket, one at a time or together", async () => {
  assert.deepEqual(await licensed(), {});
  CATALOGUE.forEach((e, i) => place(e.id, {}, i < 7 ? RAMP : null));
  later(MINUTE);
  assert.deepEqual(Object.keys(await licensed()).sort(), CATALOGUE.slice(0, 7).map((e) => e.id).sort(), "only those whose recording is there");
  for (const e of CATALOGUE) place(e.id);
  later(MINUTE);
  const all = await licensed();
  for (const e of CATALOGUE) {
    assert.equal(termsOf(e, all)?.sync, false, e.id);
    const heard = await sample(e.id);
    assert.deepEqual([heard.status, heard.headers.get("content-type")], [200, "audio/mpeg"], e.id);
    assert.deepEqual(new Uint8Array(await heard.arrayBuffer()), mp3Cut(RAMP, 0, 25), e.id);
  }
});

test("one song's folder that is wrong is no other song's trouble", async () => {
  for (const id of ["khat", "barsaat", "bairan", "alfaaz"]) place(id);
  place("barsaat", { composition: [] });
  place("bairan", { id: "khat" });
  bucket.songs.set("songs/alfaaz/song.json", { type: "x", bytes: Buffer.from("{ not json") });
  place("first-rain");
  place("a-song-nobody-listed");
  bucket.songs.set("songs/khat/", { type: "x", bytes: Buffer.from("") }); // what a folder made by hand leaves
  assert.deepEqual(Object.keys(await licensed()), ["khat"]);
  bucket.breakOn((_: string, key: string) => key === "songs/guzarish/song.json");
  place("guzarish");
  later(MINUTE);
  assert.deepEqual(Object.keys(await licensed()), ["khat"], "and one that cannot be fetched");
});

test("a recording that is missing, or is not the one agreed on, is not played", async () => {
  place("khat", {}, null);
  assert.deepEqual(await licensed(), {}, "agreed, and not there yet");
  await refused({ music: { track: "khat", start: 0, length: 25 } }, 409, /cannot be played/);
  place("khat", {}, RAMP.slice(0, -1));
  later(MINUTE);
  assert.deepEqual(await licensed(), {}, "another size");
  const other = RAMP.slice();
  other[other.length - 1] ^= 1;
  place("khat", { audio: { ...LEAVE.audio, sha256: print(other) } });
  later(MINUTE);
  assert.equal((await sample("khat")).status, 404, "the same size and not the same");
  place("khat");
  later(MINUTE);
  assert.equal((await sample("khat")).status, 200);
});

test("leave that has not begun, or has ended, is none, in gifts already sent too", async () => {
  place("khat", { from: new Date(now + MINUTE).toISOString(), until: new Date(now + 6 * MINUTE).toISOString() });
  assert.deepEqual(await licensed(), {}, "not begun");
  later(MINUTE);
  const { token } = await send({ music: { track: "khat", start: 0, length: 25 } });
  assert.equal((await music(token)).status, 200);
  later(5 * MINUTE);
  assert.equal((await music(token)).status, 404);
  assert.equal((await sample("khat")).status, 404);
  assert.deepEqual(await licensed(), {});
  await refused({ music: { track: "khat", start: 0, length: 25 } }, 409, /cannot be played/);
});

test("leave for some countries is leave for those, and never for a video", async () => {
  place("khat", { ...TO_FILM, territory: ["IN", "NP"] });
  const from = (code: string) => ({ "x-vercel-ip-country": code });
  assert.deepEqual(await licensed(from("IN")), {}, "off Vercel that header is only the visitor's word");
  process.env.VERCEL = "1";
  try {
    const { khat } = await licensed(from("IN"));
    assert.deepEqual([khat.sync, khat.where], [false, ["IN", "NP"]]);
    const { token } = await send({ music: { track: "khat", start: 0, length: 25 } }, from("IN"));
    assert.equal((await sample("khat", from("IN"))).status, 200);
    assert.equal((await music(token, from("NP"))).status, 200);
    for (const elsewhere of [from("US"), from(""), {}]) {
      assert.deepEqual(await licensed(elsewhere), {});
      assert.equal((await sample("khat", elsewhere)).status, 404);
      assert.equal((await music(token, elsewhere)).status, 404);
    }
  } finally {
    delete process.env.VERCEL;
  }
});

test("an agreement that does not say enough is no agreement", async () => {
  const read = (raw: unknown) => readLicence("khat", raw);
  assert.ok(read(LEAVE).licence);
  const { audio, recording, composition, verification } = LEAVE;
  const short: [object, RegExp][] = [
    [{ id: "barsaat" }, /id has to be "khat"/], [{ title: "" }, /title/], [{ artist: undefined }, /artist/], [{ artist: ["Navjot Ahuja"] }, /artist/],
    [{ version: undefined }, /version\.kind/], [{ version: { kind: "mine" } }, /version\.kind/],
    [{ recording: { ...recording, status: "own" } }, /recording\.status/], [{ composition: [{ ...composition[0], status: "own" }] }, /composition\[0\]\.status/],
    [{ isrc: undefined }, /isrc/], [{ isrc: null }, /isrc/], [{ isrc: "khat" }, /isrc/],
    [{ audio: undefined }, /audio\.key/], [{ audio: { ...audio, key: "songs/barsaat/audio.mp3" } }, /audio\.key/], [{ audio: { ...audio, type: "audio/wav" } }, /audio\.type/],
    [{ audio: { ...audio, seconds: "90" } }, /seconds/], [{ audio: { ...audio, seconds: 0 } }, /seconds/],
    [{ audio: { ...audio, bytes: LARGEST + 1 } }, /bytes/], [{ audio: { ...audio, sha256: "abc" } }, /sha256/], [{ audio: { ...audio, heights: "<b>" } }, /heights/],
    [{ artwork: { key: "https://example.com/sleeve.jpg" } }, /artwork\.key/],
    [{ recording: undefined }, /recording\.holder/], [{ recording: { ...recording, reference: " " } }, /recording\.reference/],
    [{ recording: { ...recording, status: "not licensed" } }, /recording\.status/], [{ recording: { ...recording, status: "requested" } }, /recording\.status/],
    ...PLAY.map((use): [object, RegExp] => [{ recording: { ...recording, allows: FILM.filter((u) => u !== use) } }, new RegExp(use)]),
    [{ recording: { ...recording, allows: "host stream commercial" } }, /host/], [{ recording: { ...recording, allows: [...PLAY, "everything"] } }, /everything/],
    [{ composition: undefined }, /words and the tune/], [{ composition: [] }, /words and the tune/],
    [{ composition: [composition[0], { ...composition[1], allows: ["host"] }] }, /composition\[1\].*stream/], [{ composition: [{ ...composition[0], holder: "" }] }, /composition\[0\]\.holder/],
    [{ composition: [composition[0], { ...composition[1], status: "not licensed" }] }, /composition\[1\]\.status/],
    [{ synchronization: undefined }, /synchronization/], [{ synchronization: { status: "yes" } }, /synchronization/],
    [{ territory: undefined }, /territory/], [{ territory: [] }, /territory/], [{ territory: "India" }, /territory/], [{ territory: ["India"] }, /territory/],
    [{ from: undefined }, /from/], [{ from: null }, /from/], [{ until: undefined }, /until/], [{ until: null }, /until/], [{ until: "soon" }, /until/], [{ until: "2025-01-01" }, /after/],
    [{ upload: undefined }, /upload/], [{ upload: { status: "not uploaded", on: null } }, /upload/],
    [{ verification: undefined }, /verification/], [{ verification: { ...verification, status: "not verified" } }, /verification/], [{ verification: { ...verification, by: "" } }, /verification/], [{ verification: { ...verification, on: null } }, /verification/],
  ];
  for (const [change, why] of short) {
    const { licence, wrong } = read({ ...LEAVE, ...change });
    assert.equal(licence, null, JSON.stringify(change));
    assert.match(wrong.join("\n"), why);
  }
  for (const nothing of [null, 7, "yes", [], {}]) assert.equal(read(nothing).licence, null);
});

test("one's own song needs nobody's leave, and one's own remix needs that of everybody in it", () => {
  const read = (change: object) => readLicence("khat", { ...LEAVE, isrc: null, ...change });
  const mine = { status: "own", holder: "Whoever runs the site", reference: "Written and recorded by them, 2026", allows: PLAY };
  const changed = { ...LEAVE.composition[0], allows: [...PLAY, "adapt"] };
  const source = { ...LEAVE.recording, allows: [...PLAY, "adapt"] };

  assert.ok(read({ version: { kind: "original" }, recording: mine, composition: [mine] }).licence);
  const remix = { version: { kind: "remix", sources: [source] }, recording: mine, composition: [changed] };
  assert.ok(read(remix).licence);

  const refused: [object, RegExp][] = [
    // Saying nothing of where it came from, or that it is one's own because one worked on it.
    [{ version: { kind: "remix" } }, /version\.sources/], [{ version: { kind: "remix", sources: [] } }, /version\.sources/],
    [{ version: { kind: "remix", sources: [{ ...source, status: "own" }] } }, /sources\[0\]\.status/],
    [{ version: { kind: "remix", sources: [source, { ...source, status: "not licensed" }] } }, /sources\[1\]\.status/],
    // Leave to play it is not leave to change it.
    [{ version: { kind: "remix", sources: [LEAVE.recording] } }, /sources\[0\]\.allows does not have "adapt"/],
    [{ composition: [LEAVE.composition[0]] }, /composition\[0\]\.allows does not have "adapt"/],
    [{ composition: [{ ...mine, allows: [...PLAY, "adapt"] }] }, /composition\[0\]\.status/],
  ];
  for (const [change, why] of refused) {
    const { licence, wrong } = read({ ...remix, ...change });
    assert.equal(licence, null, JSON.stringify(change));
    assert.match(wrong.join("\n"), why);
  }
  const film = [...PLAY, "adapt", "sync"];
  const all = { synchronization: { status: "licensed" }, recording: { ...mine, allows: film }, composition: [{ ...changed, allows: film }] };
  assert.equal(read({ ...all, version: { kind: "remix", sources: [{ ...source, allows: film }] } }).licence?.sync, true);
  assert.equal(read({ ...all, version: { kind: "remix", sources: [source] } }).licence?.sync, false, "whoever has the first recording did not agree to a video");
});

test("a video takes leave from every one of them, said to be for one, and for everywhere", () => {
  const films = (change: object) => readLicence("khat", { ...TO_FILM, ...change }).licence?.sync;
  assert.equal(films({}), true);
  assert.equal(films({ synchronization: LEAVE.synchronization }), false, "allowed, and not said to be settled");
  assert.equal(films({ recording: LEAVE.recording }), false, "the words and tune only");
  assert.equal(films({ composition: LEAVE.composition }), false, "the recording only");
  assert.equal(films({ composition: [TO_FILM.composition[0], LEAVE.composition[1]] }), false, "the words and not the tune");
  assert.equal(films({ territory: ["IN"] }), false);
});

test("what is written down about each of the eleven is all there, and says that nobody has agreed", () => {
  const folder = new URL("../production/music/songs/", import.meta.url);
  assert.deepEqual(readdirSync(folder).sort(), CATALOGUE.map((e) => `${e.id}.json`).sort());
  const files = new Set<string>();
  for (const e of CATALOGUE) {
    const s = JSON.parse(readFileSync(new URL(`${e.id}.json`, folder), "utf8"));
    assert.deepEqual([s.id, s.title, s.artist], [e.id, e.title, e.by]);
    assert.deepEqual([s.audio.key, s.artwork.key], [`songs/${e.id}/audio.mp3`, `songs/${e.id}/cover.webp`]);
    assert.ok(s.audio.seconds > 100 && s.audio.type === "audio/mpeg", e.id);
    assert.deepEqual([s.recording.status, s.composition[0].status, s.synchronization.status, s.upload.status, s.verification.status], ["not licensed", "not licensed", "not licensed", "not uploaded", "not verified"], e.id);
    assert.deepEqual([s.territory, s.from, s.until], [[], null, null]);
    assert.equal(s.version.kind, "remix");
    assert.ok(s.version.sources.length && s.version.sources.every((v: { of: string; ask: string; status: string }) => v.of && v.ask && v.status === "not licensed"), "a remix says whose recording is in it");
    assert.equal(readLicence(e.id, s).licence, null, "a credit is not leave");
    files.add(s.master.sha256);
  }
  assert.equal(files.size, 11, "no file is two songs");
});

test("a file's name becomes a song's name, without what the download said, and not cut inside a word", () => {
  for (const [file, name] of [
    ["Barsaat_-_Banjaare_(Official_Video).wav", "Barsaat - Banjaare"],
    ["Navjot_Ahuja_-_Khat_(Official_Audio).wav", "Navjot Ahuja - Khat"],
    ["Our song [320kbps].mp3", "Our song"],
    ["KALYANI (with Shreya Ghoshal).m4a", "KALYANI (with Shreya Ghoshal)"],
    ["(Official Video).mp3", "(Official Video)"],
    ["गुज़ारिश.ogg", "गुज़ारिश"],
    ["_.mp3", "Our song"],
    ["voice", "voice"],
  ]) assert.equal(nameFrom(file, 80), name);
  assert.equal(nameFrom("Gehra_Hua_(Lyrical)_Dhurandhar_Ranveer_Singh,_Sara_A,_Shashwat_Sachdev.wav", 40), "Gehra Hua Dhurandhar Ranveer Singh, Sara");
  assert.equal(nameFrom(`${"x".repeat(90)}.mp3`, 80).length, 80, "one word that is too long is cut where it has to be");
});
