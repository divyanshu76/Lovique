/**
 * The songs: what may be played and what may not, what is kept of a file and
 * what is not, and that a song goes when its gift does.
 */
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { SONGS, openBucket } from "./bucket.mjs";
import { CATALOGUE, MOODS, entryOf, matches, standingOf } from "@/lib/music/catalogue";
import { MUSIC, songOf } from "@/lib/music/song";
import { AT_REST, DECK, armAngle, needleAt } from "@/lib/music/tonearm";
import { LARGEST, LARGEST_COVER, readLicence } from "@/lib/music/licence";
import { readTags, withoutTags } from "@/lib/music/tags";
import { FADE_OUT, fadesFor, levelFor } from "@/lib/video/score";
import { sniffMusic } from "@/lib/gift/audio";

const MINUTE = 60_000, DAY = 86_400_000;
const START = Date.parse("2026-12-25T10:00:00.000Z");
const bytesOf = (at: string) => new Uint8Array(readFileSync(new URL(at, import.meta.url)));
const sound = (name: string) => bytesOf(`./audio/${name}`);
const file = (name: string) => new Blob([sound(name)]);
const has = (bytes: Uint8Array, words: string) => Buffer.from(bytes).includes(words);

type Route = (token: string, headers?: Record<string, string>) => Promise<Response>;
let bucket: Awaited<ReturnType<typeof openBucket>>;
let create: (req: Request) => Promise<Response>;
let music: Route, sample: Route, sleeve: Route;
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
  sample = (id, headers) => heard.GET(req(headers), { params: Promise.resolve({ id }) });
  const art = await import("@/app/api/music/[id]/cover/route");
  sleeve = (id, headers) => art.GET(req(headers), { params: Promise.resolve({ id }) });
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
const MINE = { title: "Evening Walk", mine: true };

/* --- the catalogue ------------------------------------------------------------- */

test("the twenty songs are all there, under their own names and films", () => {
  const films = CATALOGUE.filter((e) => e.film);
  assert.deepEqual(films.map((e) => `${e.title} | ${e.film}`), [
    "Tum Hi Ho | Aashiqui 2", "Raabta | Agent Vinod", "Kesariya | Brahmāstra", "Shayad | Love Aaj Kal",
    "Hawayein | Jab Harry Met Sejal", "Apna Bana Le | Bhediya", "Ranjha | Shershaah", "Tera Ban Jaunga | Kabir Singh",
    "Agar Tum Saath Ho | Tamasha", "Jeene Laga Hoon | Ramaiya Vastavaiya", "Pehla Nasha | Jo Jeeta Wohi Sikandar",
    "Tujh Mein Rab Dikhta Hai | Rab Ne Bana Di Jodi", "Janam Janam | Dilwale", "Khairiyat | Chhichhore",
    "Kaise Hua | Kabir Singh", "Dil Diyan Gallan | Tiger Zinda Hai", "O Maahi | Dunki", "Ve Maahi | Kesari",
    "Mast Magan | 2 States", "Iktara | Wake Up Sid",
  ]);
  assert.equal(new Set(CATALOGUE.map((e) => e.id)).size, CATALOGUE.length);
  for (const e of films) {
    assert.ok(e.by && e.moods.length, e.title);
    assert.deepEqual(standingOf(e, {}), { can: "nothing" }, `${e.title} does not pretend`);
    assert.equal(e.cover.art, undefined, "nobody's artwork is borrowed");
  }
  for (const m of Object.keys(MOODS)) assert.ok(CATALOGUE.some((e) => e.moods.includes(m as never)), m);
});

test("the site's own songs are what the catalogue says they are", () => {
  const own = CATALOGUE.filter((e) => e.own);
  assert.equal(own.length, 3);
  for (const e of own) {
    const bytes = bytesOf(`../public${e.own!.src}`);
    const heard = sniffMusic(bytes);
    assert.equal(heard?.type, "audio/mp4", e.id);
    assert.ok(Math.abs(heard!.seconds! - e.own!.seconds) < 0.2, `${e.id}: ${heard!.seconds}`);
    const can = standingOf(e, {});
    assert.ok(can.can === "play" && can.sync && can.whose === "ours");
  }
});

test("a song is found by its name, its film or whoever sings it, however it is typed", () => {
  const find = (s: string) => CATALOGUE.filter((e) => matches(e, s)).map((e) => e.id);
  assert.deepEqual(find("  TUM hi "), ["tum-hi-ho"]);
  assert.deepEqual(find("brahmastra"), ["kesariya"], "without its long a");
  assert.ok(find("arijit").length > 3);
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
    const { title, artist, art } = readTags(whole, type);
    assert.deepEqual([title, artist, art?.type], ["Evening Walk", "The Testers", "image/png"], name);
    assert.ok(has(whole, "buyer@example.com"));
    const bare = withoutTags(whole, type)!;
    for (const w of ["buyer@example.com", "Evening Walk", "The Testers", "PNG"]) assert.ok(!has(bare, w), `${name} still says ${w}`);
    assert.deepEqual(readTags(bare, type), { title: "", artist: "", art: null });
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

test("one of the site's own is kept by name alone", async () => {
  const { token } = await send({ music: { track: "first-rain" } });
  assert.deepEqual(recordOf(token).music, { kind: "track", id: "first-rain" });
  assert.deepEqual(bucket.keys("music/"), []);
  assert.deepEqual(bucket.keys("capsule/"), [], "and there is nothing to come back for");
  assert.equal((await music(token)).status, 404, "it is not behind the gift's door, being behind none");
});

test("a film's song cannot be sent while there is no leave to play it", async () => {
  await refused({ music: { track: "tum-hi-ho" } }, 409, /cannot be played/);
  for (const track of ["nothing", "", 7, null, "__proto__", "constructor"]) await refused({ music: { track } }, 400, /not one we know/);
  await refused({ music: "not json" }, 400, /not one we know/);
  assert.equal((await sample("tum-hi-ho")).status, 404);
  assert.deepEqual(await (await shelf()).json(), { licensed: {} });
});

test("a file is kept privately, bare, where the rule for ordinary gifts does not reach", async () => {
  const { token } = await send({ music: { ...MINE, title: " Evening\u202e\n  Walk " }, song: file("tagged.mp3") });
  const [key] = bucket.keys("music/gift/");
  assert.match(key, /^music\/gift\/[0-9a-f]{40}$/);
  const kept = bucket.kept.get(key)!.bytes;
  assert.ok(!has(kept, "buyer@example.com"));
  const { kind, type, seconds, title } = recordOf(token).music;
  assert.deepEqual([kind, type, Math.round(seconds), title], ["own", "audio/mpeg", 6, "Evening Walk"]);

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
  await refused({ music: { title: "x" }, song: file("tagged.mp3") }, 400, /yours to share/);
  await refused({ music: { title: "x", mine: "true" }, song: file("tagged.mp3") }, 400, /yours to share/);
  await refused({ song: file("tagged.mp3") }, 400, /yours to share/);
  await refused({ music: MINE, song: new Blob([]) }, 400, /empty/);
  await refused({ music: MINE, song: "words" }, 400, /empty/);
  await refused({ music: MINE, song: file("film.mp4") }, 415, /not one that can be played/);
  await refused({ music: MINE, song: new Blob(["<script>alert(1)</script>"], { type: "audio/mpeg" }) }, 415, /not one/);
  await refused({ music: MINE, song: file("long.mp3") }, 413, /90 seconds/);
  await refused({ music: MINE, song: new Blob([new Uint8Array(MUSIC.bytes + 1)]) }, 413, /too large/);
});

test("if anything fails on the way in, no song is left behind", async () => {
  bucket.breakOn((method, key) => method === "PUT" && key.startsWith("g/"));
  await assert.rejects(post({ music: MINE, song: file("tagged.mp3") }));
  bucket.breakOn();
  assert.deepEqual([...bucket.kept.keys()].filter((k) => !k.startsWith("capsule/due/")), []);
});

/* --- the same door as everything else ------------------------------------------------------ */

test("a song is behind the passcode, the day, the end and the withdrawal", async () => {
  const song = { music: MINE, song: file("tagged.m4a") };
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
  later(21 * MINUTE);
  assert.equal((await music(short.token)).status, 410);
  later(2 * DAY + 3 * 60 * MINUTE);
  assert.equal((await music(sealed.token)).status, 200, "and on its day it plays");
  assert.equal((await music("x".repeat(32))).status, 404);
});

test("a song that came with an ordinary gift is cleared away once the gift has closed", async () => {
  const { token } = await send({ music: MINE, song: file("tagged.mp3") });
  const plain = await send({ music: { track: "first-rain" } });
  assert.equal(bucket.keys("capsule/due/").length, 1, "one slip, for the one with a file");
  assert.deepEqual(await tidy(now), { looked: 0, cleared: 0, kept: 0, failed: 0 }, "not before its day is over");
  later(DAY);
  assert.deepEqual(await tidy(now), { looked: 1, cleared: 1, kept: 0, failed: 0 });
  assert.deepEqual(bucket.keys("music/gift/"), []);
  assert.deepEqual(bucket.keys("capsule/due/"), []);
  assert.ok(!bucket.kept.has(`g/${token}.json`));
  assert.ok(bucket.kept.has(`g/${plain.token}.json`), "others are left to the rule");
  // Whatever a slip says, it cannot reach the songs there is leave to play.
  place("kesariya");
  put(`capsule/due/${new Date(now - 2 * DAY).toISOString().slice(0, 10)}/${"A".repeat(32)}.json`, { files: ["songs/kesariya/audio", "songs/kesariya/song.json"] });
  await tidy(now);
  assert.equal(bucket.songs.size, 2);
  assert.deepEqual([bucket.asked, bucket.refused], [[], []]);
});

test("the daily clearing out leaves a sealed gift's song alone until the gift has closed", async () => {
  const day = new Date(now + 5 * DAY).toISOString().slice(0, 10);
  const { token } = await send({ music: MINE, song: file("tagged.mp3"), capsule: { date: day, time: "12:00", zone: "UTC" } });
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
  const { token } = await send({ music: { track: "first-rain" } });
  const { readGift } = await import("@/lib/gift/store");
  const old = recordOf(token);
  for (const music of [undefined, 7, { kind: "track", id: "gone" }, { kind: "own" }, { kind: "own", key: "p/x", type: "text/html" }]) {
    put(`g/${token}.json`, { ...old, version: 3, music });
    assert.equal((await readGift(token))?.music, null, JSON.stringify(music));
  }
});

/* --- where there is leave ------------------------------------------------------------------- */

const PLAY = ["host", "stream", "commercial"];
const FILM = [...PLAY, "sync"];
const print = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const CUT = sound("tagged.mp3");
const ART = new Uint8Array(400).fill(7);
ART.set([0xff, 0xd8, 0xff, 0xe0]);
/** An agreement with nobody, for a recording of a tone. */
const LEAVE = {
  id: "kesariya", title: "Kesariya", film: "Brahmāstra", singers: ["Arijit Singh"],
  isrc: "ZZTST2600001",
  file: { type: "audio/mpeg", seconds: 6, bytes: CUT.length, sha256: print(CUT) },
  recording: { holder: "Test Records", reference: "T-1", allows: PLAY },
  works: [{ holder: "Test Words", reference: "T-2", allows: PLAY }, { holder: "Test Tunes", reference: "T-3", allows: PLAY }],
  where: "world" as string | string[],
  from: "2026-01-01",
  until: "no end",
  checked: { by: "A test", on: "2026-12-25" },
};
const TO_FILM = { ...LEAVE, recording: { ...LEAVE.recording, allows: FILM }, works: LEAVE.works.map((w) => ({ ...w, allows: FILM })) };
const SLEEVE = { type: "image/jpeg", bytes: ART.length, sha256: print(ART), holder: "Test Pictures", reference: "T-4", allows: ["host", "show", "commercial"] };
const licensed = async (headers?: Record<string, string>) => (await (await shelf(headers)).json()).licensed;
/** Puts a song's folder in the bucket of songs, as somebody would by hand. */
function place(id: string, change: object = {}, files: { audio?: Uint8Array | null; cover?: Uint8Array } = {}) {
  const { title, film, by } = entryOf(id) ?? { title: "A", film: "B", by: "C" };
  const { audio = CUT, cover } = files;
  const lay = (name: string, bytes: Uint8Array) => bucket.songs.set(`songs/${id}/${name}`, { type: "application/octet-stream", bytes: Buffer.from(bytes) });
  if (audio) lay("audio", audio);
  if (cover) lay("cover", cover);
  lay("song.json", new TextEncoder().encode(JSON.stringify({ ...LEAVE, id, title, film: film ?? "B", singers: by.split(", "), ...change })));
}

test("with leave a film's song plays, and the page is not told what was agreed", async () => {
  place("kesariya");
  place("tum-hi-ho", { ...TO_FILM, id: "tum-hi-ho", title: "Tum Hi Ho (From the Film)", film: "Aashiqui 2", singers: ["Arijit Singh", "Mithoon"] });
  const said = await (await shelf()).text();
  assert.deepEqual(JSON.parse(said), { licensed: {
    kesariya: { title: "Kesariya", film: "Brahmāstra", by: "Arijit Singh", seconds: 6, sync: false },
    "tum-hi-ho": { title: "Tum Hi Ho (From the Film)", film: "Aashiqui 2", by: "Arijit Singh, Mithoon", seconds: 6, sync: true },
  } });
  assert.equal((await sample("kesariya", { range: "bytes=0-9" })).status, 206);
  const standing = standingOf(entryOf("kesariya")!, JSON.parse(said).licensed);
  assert.ok(standing.can === "play" && standing.whose === "licensed" && !standing.sync);
  assert.equal(songOf(entryOf("tum-hi-ho")!, JSON.parse(said).licensed)?.track.title, "Tum Hi Ho (From the Film)", "in the words of whoever owns it");
  const { token } = await send({ music: { track: "kesariya" } });
  assert.equal((await music(token)).status, 200);
});

test("the songs are in a bucket of their own, and it is only ever read", async () => {
  place("kesariya", { cover: SLEEVE }, { cover: ART });
  const { token } = await send({ music: { track: "kesariya" } });
  const mine = await send({ music: MINE, song: file("tagged.mp3") });
  for (const res of [await shelf(), await sample("kesariya"), await sleeve("kesariya"), await music(token), await music(mine.token)]) assert.equal(res.status, 200);
  later(2 * DAY);
  await tidy(now);
  assert.deepEqual(bucket.refused, [], "neither key was tried on the other's");
  assert.ok(bucket.asked.length > 4 && bucket.asked.every((a: string) => /^(GET|HEAD) /.test(a)), bucket.asked.join("\n"));
  assert.equal(bucket.songs.size, 3);

  // And what is in the gifts' bucket is never taken for one of them.
  for (const [k, v] of bucket.songs) bucket.kept.set(k, v);
  bucket.songs.clear();
  assert.deepEqual(await licensed(), {});
});

test("without a bucket for them, or with the gifts' given as theirs, no film's song plays", async () => {
  const kept = { ...process.env };
  const at = new URL("../src/lib/storage/r2.ts", import.meta.url).href;
  try {
    for (const [change, ready] of [[{}, true], [{ R2_MUSIC_BUCKET: "" }, false], [{ R2_MUSIC_ACCESS_KEY_ID: "" }, false], [{ R2_MUSIC_SECRET_ACCESS_KEY: "" }, false], [{ R2_MUSIC_BUCKET: "test" }, false]] as const) {
      Object.assign(process.env, SONGS, change);
      const { LIBRARY, storageReady, getObject } = (await import(`${at}?${++n}`)) as typeof import("@/lib/storage/r2");
      assert.deepEqual([storageReady(LIBRARY), storageReady()], [ready, true], JSON.stringify(change));
      if (!ready) await assert.rejects(getObject("songs/kesariya/song.json", LIBRARY), /not configured/);
    }
  } finally {
    Object.assign(process.env, kept);
  }
});

test("all twenty can be let in by what is in the bucket, one at a time or together", async () => {
  const films = CATALOGUE.filter((e) => e.film);
  assert.equal(films.length, 20);
  assert.deepEqual(await licensed(), {});
  films.forEach((e, i) => place(e.id, {}, { audio: i < 7 ? CUT : null }));
  later(MINUTE);
  assert.deepEqual(Object.keys(await licensed()).sort(), films.slice(0, 7).map((e) => e.id).sort(), "only those whose recording is there");
  for (const e of films) place(e.id);
  later(MINUTE);
  const all = await licensed();
  for (const e of films) {
    const standing = standingOf(e, all);
    assert.ok(standing.can === "play" && !standing.sync, e.id);
    const heard = await sample(e.id);
    assert.deepEqual([heard.status, heard.headers.get("content-type")], [200, "audio/mpeg"], e.id);
    assert.deepEqual(new Uint8Array(await heard.arrayBuffer()), CUT, e.id);
  }
});

test("one song's folder that is wrong is no other song's trouble", async () => {
  for (const id of ["kesariya", "raabta", "shayad", "iktara"]) place(id);
  place("raabta", { works: [] });
  place("shayad", { id: "kesariya" });
  bucket.songs.set("songs/iktara/song.json", { type: "x", bytes: Buffer.from("{ not json") });
  place("first-rain");
  place("a-song-nobody-listed");
  bucket.songs.set("songs/kesariya/", { type: "x", bytes: Buffer.from("") }); // what a folder made by hand leaves
  assert.deepEqual(Object.keys(await licensed()), ["kesariya"]);
  bucket.breakOn((_: string, key: string) => key === "songs/tum-hi-ho/song.json");
  place("tum-hi-ho");
  later(MINUTE);
  assert.deepEqual(Object.keys(await licensed()), ["kesariya"], "and one that cannot be fetched");
});

test("its artwork is shown only with leave of its own, and the song does not wait for it", async () => {
  place("kesariya", {}, { cover: ART });
  assert.equal((await sleeve("kesariya")).status, 404, "a picture, and nobody's leave to show it");
  assert.equal((await licensed()).kesariya.art, undefined);

  place("kesariya", { cover: SLEEVE });
  bucket.songs.delete("songs/kesariya/cover");
  later(MINUTE);
  assert.deepEqual([(await licensed()).kesariya.art, (await sleeve("kesariya")).status, (await sample("kesariya")).status], [undefined, 404, 200], "leave, and no picture");

  place("kesariya", { cover: SLEEVE }, { cover: ART });
  later(MINUTE);
  const { kesariya } = await licensed();
  assert.equal(kesariya.art, `/api/music/kesariya/cover?${print(ART).slice(0, 8)}`);
  assert.equal(songOf(entryOf("kesariya")!, { kesariya })?.track.cover.art, kesariya.art, "on the record's label as well");
  const shown = await sleeve("kesariya");
  assert.deepEqual([shown.status, shown.headers.get("content-type"), shown.headers.get("cache-control"), shown.headers.get("x-content-type-options")], [200, "image/jpeg", "private, no-store", "nosniff"]);
  assert.deepEqual(new Uint8Array(await shown.arrayBuffer()), ART);

  const other = ART.slice();
  other[200] ^= 1;
  place("kesariya", { cover: SLEEVE }, { cover: other });
  assert.equal((await sleeve("kesariya")).status, 404, "the same size and not the same");
  place("kesariya", { cover: SLEEVE, until: "2026-01-02" }, { cover: ART });
  later(MINUTE);
  assert.equal((await sleeve("kesariya")).status, 404, "it ends when the song does");
  for (const id of ["first-rain", "nothing", "__proto__"]) assert.equal((await sleeve(id)).status, 404);
});

test("a recording that is missing, or is not the one agreed on, is not played", async () => {
  place("kesariya", {}, { audio: null });
  assert.deepEqual(await licensed(), {}, "agreed, and not there yet");
  await refused({ music: { track: "kesariya" } }, 409, /cannot be played/);
  place("kesariya", {}, { audio: CUT.slice(0, -1) });
  later(MINUTE);
  assert.deepEqual(await licensed(), {}, "another size");
  const other = CUT.slice();
  other[other.length - 1] ^= 1;
  place("kesariya", {}, { audio: other });
  later(MINUTE);
  assert.equal((await sample("kesariya")).status, 404, "the same size and not the same");
  place("kesariya");
  assert.equal((await sample("kesariya")).status, 200);
});

test("leave that has not begun, or has ended, is none, in gifts already sent too", async () => {
  place("kesariya", { from: new Date(now + MINUTE).toISOString(), until: new Date(now + 6 * MINUTE).toISOString() });
  assert.deepEqual(await licensed(), {}, "not begun");
  later(MINUTE);
  const { token } = await send({ music: { track: "kesariya" } });
  assert.equal((await music(token)).status, 200);
  later(5 * MINUTE);
  assert.equal((await music(token)).status, 404);
  assert.equal((await sample("kesariya")).status, 404);
  assert.deepEqual(await licensed(), {});
  await refused({ music: { track: "kesariya" } }, 409, /cannot be played/);
});

test("leave for some countries is leave for those, and never for a video", async () => {
  place("kesariya", { ...TO_FILM, where: ["IN", "NP"], cover: SLEEVE }, { cover: ART });
  const from = (code: string) => ({ "x-vercel-ip-country": code });
  assert.deepEqual(await licensed(from("IN")), {}, "off Vercel that header is only the visitor's word");
  process.env.VERCEL = "1";
  try {
    const { kesariya } = await licensed(from("IN"));
    assert.deepEqual([kesariya.sync, kesariya.where], [false, ["IN", "NP"]]);
    const { token } = await send({ music: { track: "kesariya" } }, from("IN"));
    assert.equal((await sample("kesariya", from("IN"))).status, 200);
    assert.equal((await sleeve("kesariya", from("NP"))).status, 200);
    assert.equal((await music(token, from("NP"))).status, 200);
    for (const elsewhere of [from("US"), from(""), {}]) {
      assert.deepEqual(await licensed(elsewhere), {});
      assert.equal((await sample("kesariya", elsewhere)).status, 404);
      assert.equal((await sleeve("kesariya", elsewhere)).status, 404);
      assert.equal((await music(token, elsewhere)).status, 404);
    }
  } finally {
    delete process.env.VERCEL;
  }
});

test("an agreement that does not say enough is no agreement", async () => {
  const read = (raw: unknown) => readLicence("kesariya", raw);
  assert.ok(read(LEAVE).licence);
  assert.ok(read({ ...LEAVE, cover: SLEEVE }).licence?.cover);
  const { file, recording, works } = LEAVE;
  const short: [object, RegExp][] = [
    [{ id: "raabta" }, /id has to be "kesariya"/], [{ title: "" }, /title/], [{ film: undefined }, /film/], [{ singers: [] }, /singers/], [{ singers: "Arijit Singh" }, /singers/],
    [{ isrc: undefined }, /isrc/], [{ isrc: "kesariya" }, /isrc/],
    [{ file: { ...file, type: "text/html" } }, /type/], [{ file: { ...file, seconds: "6" } }, /seconds/], [{ file: { ...file, seconds: 0 } }, /seconds/],
    [{ file: { ...file, bytes: LARGEST + 1 } }, /bytes/], [{ file: { ...file, sha256: "abc" } }, /sha256/],
    [{ recording: undefined }, /recording\.holder/], [{ recording: { ...recording, reference: " " } }, /recording\.reference/],
    ...PLAY.map((use): [object, RegExp] => [{ recording: { ...recording, allows: FILM.filter((u) => u !== use) } }, new RegExp(use)]),
    [{ recording: { ...recording, allows: "host stream commercial" } }, /host/], [{ recording: { ...recording, allows: [...PLAY, "everything"] } }, /everything/],
    [{ works: undefined }, /words and the tune/], [{ works: [] }, /words and the tune/],
    [{ works: [works[0], { ...works[1], allows: ["host"] }] }, /works\[1\].*stream/], [{ works: [{ ...works[0], holder: "" }] }, /works\[0\]\.holder/],
    [{ where: undefined }, /where/], [{ where: [] }, /where/], [{ where: "India" }, /where/], [{ where: ["India"] }, /where/],
    [{ from: undefined }, /from/], [{ until: undefined }, /until/], [{ until: null }, /until/], [{ until: "soon" }, /until/], [{ until: "2025-01-01" }, /after/],
    [{ cover: "/music/covers/kesariya.webp" }, /cover\.holder/], [{ cover: { ...SLEEVE, reference: "" } }, /cover\.reference/], [{ cover: { ...SLEEVE, type: "image/svg+xml" } }, /cover\.type/],
    [{ cover: { ...SLEEVE, bytes: LARGEST_COVER + 1 } }, /cover\.bytes/], [{ cover: { ...SLEEVE, allows: PLAY } }, /cover.*show/], [{ cover: { ...SLEEVE, allows: [...SLEEVE.allows, "sync"] } }, /sync/],
    [{ checked: undefined }, /checked/], [{ checked: { by: "me" } }, /checked/],
  ];
  for (const [change, why] of short) {
    const { licence, wrong } = read({ ...LEAVE, ...change });
    assert.equal(licence, null, JSON.stringify(change));
    assert.match(wrong.join("\n"), why);
  }
  for (const nothing of [null, 7, "yes", [], {}]) assert.equal(read(nothing).licence, null);
});

test("a video takes leave from every one of them, and for everywhere", () => {
  const films = (change: object) => readLicence("kesariya", { ...TO_FILM, ...change }).licence?.sync;
  assert.equal(films({}), true);
  assert.equal(films({ recording: LEAVE.recording }), false, "the words and tune only");
  assert.equal(films({ works: LEAVE.works }), false, "the recording only");
  assert.equal(films({ works: [TO_FILM.works[0], LEAVE.works[1]] }), false, "the words and not the tune");
  assert.equal(films({ where: ["IN"] }), false);
  assert.equal(films({ sync: true, works: LEAVE.works }), false, "saying so by itself counts for nothing");
});

test("what was found out about the twenty is about these twenty, and says nobody has agreed", () => {
  const { songs } = JSON.parse(new TextDecoder().decode(bytesOf("../production/music/recordings.json")));
  assert.deepEqual(Object.keys(songs), CATALOGUE.filter((e) => e.film).map((e) => e.id));
  for (const e of CATALOGUE.filter((x) => x.film)) {
    const s = songs[e.id];
    assert.deepEqual([s.title, s.film, s.singers.join(", ")], [e.title, e.film, e.by]);
    assert.ok(s.isrc === null || /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(s.isrc), e.id);
    assert.equal(readLicence(e.id, { id: e.id, ...s }).licence, null, "a credit is not leave");
  }
});
