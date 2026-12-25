/**
 * The hidden message, the voice and the capsule, through the real routes and a
 * stand-in bucket. The clock is the test's own: a year passes by saying so.
 */
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openBucket } from "./bucket.mjs";
import { fieldsAt, leftOf, momentOf, validZone } from "@/lib/gift/when";
import { SECRET_LIMIT, readSecret } from "@/lib/gift/extras";
import { sniffAudio } from "@/lib/gift/audio";

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const START = Date.parse("2026-12-25T10:00:00.000Z");
const at = (ms: number) => mock.timers.setTime(ms);
const sound = (name: string) => new Uint8Array(readFileSync(new URL(`./audio/${name}`, import.meta.url)));

type Route = (token: string, headers?: Record<string, string>) => Promise<Response>;
let bucket: Awaited<ReturnType<typeof openBucket>>;
let create: (req: Request) => Promise<Response>;
let photo: Route, voice: Route, secret: Route, when: Route;
let withdraw: (token: string, key: string) => Promise<Response>;
let unlock: (token: string, passcode: string) => Promise<Response>;
let page: (token: string) => Promise<Response>;
let sweep: (headers?: Record<string, string>) => Promise<Response>;
let tidy: typeof import("@/lib/gift/tidy").tidy;

before(async () => {
  bucket = await openBucket();
  Object.assign(process.env, {
    R2_ACCOUNT_ID: "test", R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test",
    R2_BUCKET: "test", R2_ENDPOINT: bucket.url,
  });
  const ctx = (token: string) => ({ params: Promise.resolve({ token }) });
  const get = (route: { GET: (req: Request, c: ReturnType<typeof ctx>) => Promise<Response> }): Route =>
    (token, headers = {}) => route.GET(new Request("http://x/", { headers: { "x-forwarded-for": someone(), ...headers } }), ctx(token));
  create = (await import("@/app/api/gift/route")).POST;
  const gift = await import("@/app/api/gift/[token]/route");
  when = get(gift);
  withdraw = (token, key) => gift.DELETE(new Request("http://x/", { method: "DELETE", headers: { "x-manage-key": key, "x-forwarded-for": someone() } }), ctx(token));
  photo = get(await import("@/app/api/gift/[token]/photo/route"));
  voice = get(await import("@/app/api/gift/[token]/voice/route"));
  secret = get(await import("@/app/api/gift/[token]/secret/route"));
  const lock = await import("@/app/api/gift/[token]/unlock/route");
  unlock = (token, passcode) => {
    const body = new FormData();
    body.set("passcode", passcode);
    return lock.POST(new Request("http://x/", { method: "POST", body, headers: { "x-forwarded-for": someone() } }), ctx(token));
  };
  const { proxy } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  page = async (token) => proxy(new NextRequest(`http://x/gift/${token}`));
  const daily = await import("@/app/api/tidy/route");
  sweep = (headers = {}) => daily.GET(new Request("http://x/api/tidy", { headers }));
  ({ tidy } = await import("@/lib/gift/tidy"));
  mock.method(console, "error", () => {});
  mock.method(console, "info", () => {});
});
after(async () => {
  mock.reset();
  mock.timers.reset();
  await bucket.close();
});
beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: START });
  for (const k of ["CAPSULE_MAX_DAYS", "CAPSULE_OPEN_DAYS", "CRON_SECRET"]) delete process.env[k];
  bucket.kept.clear();
  bucket.fail(false);
  bucket.breakOn();
});

let n = 0;
const someone = () => `10.1.${++n >> 8}.${n & 255}`;
function unique(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(400).map((_, i) => (i * 31 + n * 17) & 255);
  bytes.set(new TextEncoder().encode("RIFF\0\0\0\0WEBP"));
  bytes[20] = ++n;
  return bytes;
}
type Parts = Record<string, string | Blob | object>;
function post(parts: Parts = {}) {
  const body = new FormData();
  body.set("photo", new Blob([unique()], { type: "image/webp" }), "photo.webp");
  for (const [k, v] of Object.entries(parts)) {
    if (v instanceof Blob) body.set(k, v, k);
    else body.set(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  return create(new Request("http://x/api/gift", { method: "POST", body, headers: { "x-forwarded-for": someone() } }));
}
interface Sent { token: string; manageKey: string; lasts: number; opensAt: string | null }
async function send(parts: Parts = {}): Promise<Sent> {
  const res = await post(parts);
  assert.equal(res.status, 201, await res.clone().text());
  return (await res.json()) as Sent;
}
async function refused(parts: Parts, status: number, says?: RegExp) {
  const was = bucket.kept.size;
  const res = await post(parts);
  assert.equal(res.status, status);
  const { error } = (await res.json()) as { error: string };
  if (says) assert.match(error, says);
  assert.equal(bucket.kept.size, was, "and nothing was kept");
}
const blob = (name: string, type = "audio/webm") => new Blob([sound(name)], { type });
const SECRET = { message: "Look under\nthe old lamp 🌸", reveal: "scratch" };
/** Nine in the evening on new year's eve, in Kolkata: 15:30 UTC. */
const CAPSULE = { date: "2026-12-31", time: "21:00", zone: "Asia/Kolkata", note: "Not before midnight, nearly." };
const OPENS = Date.parse("2026-12-31T15:30:00.000Z");
const record = (token: string) => {
  const key = `${token.length === 33 ? "capsule/gift" : "g"}/${token}.json`;
  return JSON.parse(bucket.kept.get(key)!.bytes.toString());
};
const put = (key: string, value: unknown) => bucket.kept.set(key, { type: "application/json", bytes: Buffer.from(JSON.stringify(value)) });

/* --- the hidden message ------------------------------------------------------ */

test("a gift with no extras has none, and says so with nothing", async () => {
  const { token, opensAt } = await send();
  assert.equal(token.length, 32);
  assert.equal(opensAt, null);
  const r = record(token);
  assert.deepEqual([r.secret, r.voice, r.capsule], [null, null, null]);
  assert.equal((await secret(token)).status, 404);
  assert.equal((await voice(token)).status, 404);
});

test("the hidden message comes from its own address, and only while the gift is open", async () => {
  const { token } = await send({ secret: SECRET });
  const res = await secret(token);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control") ?? "", /private, no-store/);
  assert.deepEqual(await res.json(), { message: SECRET.message });
  assert.doesNotMatch(await (await when(token)).text(), /lamp/, "asking about the gift does not tell it");
  at(START + 20 * MINUTE);
  const late = await secret(token);
  assert.equal(late.status, 410);
  assert.equal(await late.text(), "");
});

test("a hidden message that is wrong is refused, not put right", async () => {
  await refused({ secret: { ...SECRET, message: "x".repeat(SECRET_LIMIT + 1) } }, 400, /240 characters/);
  await refused({ secret: { ...SECRET, message: "x".repeat(7000) } }, 400);
  await refused({ secret: { ...SECRET, message: "x".repeat(90_000) } }, 400);
  await refused({ secret: { ...SECRET, message: " \n\u0000 " } }, 400, /empty/);
  await refused({ secret: { ...SECRET, message: 12 } }, 400);
  await refused({ secret: { ...SECRET, reveal: "explode" } }, 400);
  await refused({ secret: "{not json" }, 400);
  await refused({ secret: "null" }, 400);
  await refused({ secret: { ...SECRET, message: "a\n".repeat(20) } }, 400, /lines/);
  assert.equal((await post({ secret: { ...SECRET, message: "x".repeat(SECRET_LIMIT) } })).status, 201);
});

test("text is kept as it was meant: one form, no control characters, markup as itself", () => {
  const read = (message: string) => (readSecret({ message, reveal: "hold" }) as { message: string }).message;
  assert.equal(read("  cafe\u0301\u0007\r\n\r\n\r\n\r\nyes  "), "café\n\nyes");
  assert.equal(read("<script>alert(1)</script>"), "<script>alert(1)</script>");
  assert.equal(read("safe\u202Eevil"), "safeevil");
  assert.equal(read("👩‍❤️‍👨 मेरी जान"), "👩‍❤️‍👨 मेरी जान");
});

test("a passcode guards the message and the voice as it does the photograph", async () => {
  const { token } = await send({ secret: SECRET, voice: blob("live.webm"), passcode: "velvet" });
  // Next's cookies need a request that this has not got; what matters is that
  // nothing is handed over on the way to asking for one.
  for (const route of [photo, secret, voice, when]) {
    const got = await route(token).then((r) => r.status, () => "threw");
    assert.notEqual(got, 200);
    assert.notEqual(got, 206);
  }
});

/* --- the voice --------------------------------------------------------------- */

test("a recording is known by what is in it", () => {
  for (const [file, type] of [["whole.mp4", "audio/mp4"], ["live.mp4", "audio/mp4"], ["live.webm", "audio/webm"], ["voice.ogg", "audio/ogg"]]) {
    const heard = sniffAudio(sound(file));
    assert.equal(heard?.type, type, file);
    assert.ok(Math.abs((heard?.seconds ?? 0) - 3) < 0.15, `${file}: ${heard?.seconds}`);
  }
  assert.ok((sniffAudio(sound("long.webm"))?.seconds ?? 0) > 99);
  for (const file of ["film.webm", "film.mp4"]) assert.equal(sniffAudio(sound(file)), null, `${file} has a picture in it`);
  assert.equal(sniffAudio(unique()), null);
  // Cut off anywhere, or full of noise, it is refused or read, and never throws.
  for (const file of ["whole.mp4", "live.mp4", "live.webm", "voice.ogg"]) {
    const all = sound(file);
    for (let i = 0; i < 400; i++) {
      sniffAudio(all.slice(0, i * 3));
      const noisy = all.slice();
      for (let k = 0; k < 12; k++) noisy[(i * 97 + k * 389) % noisy.length] = (i * 31 + k * 7) & 255;
      sniffAudio(noisy);
    }
  }
});

test("a recording cannot have the server count to a number it made up", () => {
  const quick = (bytes: Uint8Array) => {
    const from = performance.now();
    assert.equal(sniffAudio(bytes), null);
    assert.ok(performance.now() - from < 500, `${performance.now() - from} ms`);
  };
  // A WebM of sixteen bytes, with a number in it said to be seventeen billion long.
  for (const id of [[0xe7], [0x2a, 0xd7, 0xb1]]) quick(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80, ...id, 0x01, 0, 0, 4, 0, 0, 0, 0, 0, 0]));
  // An MP4 of many boxes, each of which claims all the rest of the file.
  const many = 60_000, long = 20, file = new Uint8Array(24 + many * long), view = new DataView(file.buffer);
  const word = (i: number, s: string) => file.set(new TextEncoder().encode(s), i);
  view.setUint32(0, 16);
  word(4, "ftyp");
  for (let i = 0, p = 16; i < many; i++, p += long) {
    view.setUint32(p, long);
    word(p + 4, "trun");
    view.setUint32(p + 8, 0x100);
    view.setUint32(p + 12, Math.floor((file.length - p - 16) / 4));
  }
  quick(file);
});

test("a voice is kept privately and given back whole, or in the part asked for", async () => {
  const mine = sound("live.webm");
  const { token } = await send({ voice: blob("live.webm"), voicePeaks: [0, 50, 100], voiceSeconds: "999" });
  const kept = record(token).voice;
  assert.match(kept.key, /^p\/voice\/[0-9a-f]{40}$/, "where the one-day rule reaches it");
  assert.ok(Math.abs(kept.seconds - 3) < 0.15, "its own length and not the one claimed");
  assert.deepEqual(kept.peaks, [0, 50, 100]);

  const all = await voice(token);
  assert.equal(all.status, 200);
  assert.equal(all.headers.get("content-type"), "audio/webm");
  assert.equal(all.headers.get("accept-ranges"), "bytes");
  assert.match(all.headers.get("cache-control") ?? "", /private, no-store/);
  assert.deepEqual(Buffer.from(await all.arrayBuffer()), Buffer.from(mine));

  for (const [range, from, to] of [["bytes=0-1", 0, 1], ["bytes=100-", 100, mine.length - 1], ["bytes=-50", mine.length - 50, mine.length - 1], ["bytes=10-9999999", 10, mine.length - 1]] as const) {
    const part = await voice(token, { range });
    assert.equal(part.status, 206, range);
    assert.equal(part.headers.get("content-range"), `bytes ${from}-${to}/${mine.length}`);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), Buffer.from(mine.slice(from, to + 1)), range);
  }
  assert.equal((await voice(token, { range: "bytes=9999999-" })).status, 416);
  at(START + 20 * MINUTE);
  assert.equal((await voice(token)).status, 410);
});

test("what is not a recording, or too much of one, is refused", async () => {
  await refused({ voice: new Blob([], { type: "audio/webm" }) }, 400, /empty/);
  await refused({ voice: "words" }, 400);
  await refused({ voice: new Blob([unique()], { type: "audio/mp4" }) }, 415);
  await refused({ voice: blob("film.webm") }, 415);
  await refused({ voice: blob("film.mp4", "audio/mp4") }, 415);
  await refused({ voice: blob("long.webm") }, 413, /90 seconds/);
  await refused({ voice: new Blob([new Uint8Array(2.6 * 1024 * 1024)], { type: "audio/webm" }) }, 413);
  // A picture's worth of nonsense for the waveform costs the waveform, no more.
  const { token } = await send({ voice: blob("voice.ogg", "text/html"), voicePeaks: ["<b>", 9e9] });
  assert.deepEqual(record(token).voice.peaks, []);
  assert.equal((await voice(token)).headers.get("content-type"), "audio/ogg");
});

test("if anything fails on the way in, nothing is left behind", async () => {
  for (const broken of ["p/voice/", "g/"]) {
    bucket.breakOn((method, key) => method === "PUT" && key.startsWith(broken));
    await assert.rejects(post({ voice: blob("live.webm") }));
    assert.deepEqual([...bucket.kept.keys()], [], broken);
  }
  bucket.breakOn((method, key) => method === "PUT" && key.startsWith("capsule/voice/"));
  await assert.rejects(post({ voice: blob("live.webm"), capsule: CAPSULE }));
  assert.deepEqual(bucket.keys("capsule/photo"), []);
  // Only the slip that says to look, which finds nothing and goes too.
  bucket.breakOn();
  await tidy(START + 2 * DAY);
  assert.equal(bucket.kept.size, 0);
});

/* --- taking it back ------------------------------------------------------------ */

test("withdrawing closes everything at once and leaves no words behind", async () => {
  for (const capsule of [undefined, CAPSULE]) {
    const { token, manageKey } = await send({ secret: SECRET, voice: blob("live.webm"), gift: { recipient: "Mira", letterMessage: "Dearest" }, ...(capsule && { capsule }) });
    assert.equal((await withdraw(token, "wrong")).status, 404);
    assert.deepEqual(await (await withdraw(token, manageKey)).json(), { ok: true, deleted: true });
    for (const route of [photo, voice, secret, when]) assert.equal((await route(token)).status, 404);
    assert.equal(bucket.keys("p/").length + bucket.keys("capsule/photo").length + bucket.keys("capsule/voice").length, 0);
    assert.doesNotMatch(JSON.stringify(record(token)), /Mira|Dearest|lamp|midnight/);
    if (capsule) {
      at(OPENS + 1);
      assert.equal((await photo(token)).status, 404, "nor does its day bring it back");
      at(START);
    }
  }
});

test("if the files will not go, the gift is closed all the same, and asking again finishes it", async () => {
  const { token, manageKey } = await send({ voice: blob("live.webm") });
  const other = await send({ voice: blob("voice.ogg") });
  bucket.breakOn((method, key) => method === "DELETE" && key.startsWith("p/voice"));
  assert.deepEqual(await (await withdraw(token, manageKey)).json(), { ok: true, deleted: false });
  assert.equal((await voice(token)).status, 404);
  bucket.breakOn();
  assert.deepEqual(await (await withdraw(token, manageKey)).json(), { ok: true, deleted: true });
  assert.deepEqual(await (await withdraw(token, manageKey)).json(), { ok: true, deleted: true }, "a third time does no harm");
  assert.equal((await voice(other.token)).status, 200, "nobody else's was touched");
});

/* --- the capsule ------------------------------------------------------------------ */

test("a date in a place is the right moment, summer and winter", () => {
  const ms = (d: string, t: string, z: string) => {
    const m = momentOf(d, t, z);
    return m.ok ? new Date(m.ms).toISOString() : m.why;
  };
  assert.equal(ms("2026-12-31", "21:00", "Asia/Kolkata"), "2026-12-31T15:30:00.000Z");
  assert.equal(ms("2027-01-15", "09:00", "America/New_York"), "2027-01-15T14:00:00.000Z");
  assert.equal(ms("2027-07-15", "09:00", "America/New_York"), "2027-07-15T13:00:00.000Z");
  assert.equal(ms("2027-02-14", "00:00", "Pacific/Kiritimati"), "2027-02-13T10:00:00.000Z");
  assert.equal(ms("2027-02-14", "00:00", "Pacific/Pago_Pago"), "2027-02-14T11:00:00.000Z");
  assert.equal(ms("2028-02-29", "12:00", "UTC"), "2028-02-29T12:00:00.000Z");
  // The hour that never happens, and the one that happens twice.
  assert.equal(ms("2027-03-14", "02:30", "America/New_York"), "skipped");
  assert.equal(ms("2027-11-07", "01:30", "America/New_York"), "2027-11-07T05:30:00.000Z");
  assert.equal(ms("2027-03-28", "01:30", "Europe/London"), "skipped");
  for (const [d, t] of [["2027-02-31", "09:00"], ["2027-13-01", "09:00"], ["2027-1-1", "09:00"], ["2027-01-01", "24:00"], ["2027-01-01", "9:00"], ["", ""], ["2027-01-01T00:00", "09:00"]]) {
    assert.equal(ms(d, t, "UTC"), "malformed", `${d} ${t}`);
  }
  for (const z of ["Mars/Base", "", "+05:30", "../etc", null, "x".repeat(80)]) assert.equal(validZone(z), false, String(z));
  assert.deepEqual(fieldsAt(OPENS, "Asia/Kolkata"), { date: "2026-12-31", time: "21:00" });
  assert.deepEqual(leftOf(-5000), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.deepEqual(leftOf(DAY + 2 * HOUR + 3 * MINUTE + 4000), { days: 1, hours: 2, minutes: 3, seconds: 4 });
});

test("days that cannot be waited for are refused", async () => {
  await refused({ capsule: { ...CAPSULE, date: "2026-12-24" } }, 400, /still to come/);
  await refused({ capsule: { ...CAPSULE, date: "2026-12-25", time: "15:30" } }, 400, /still to come/);
  await refused({ capsule: { ...CAPSULE, date: "2028-12-31" } }, 400, /366 days/);
  await refused({ capsule: { ...CAPSULE, date: "soon" } }, 400, /not a date/);
  await refused({ capsule: { ...CAPSULE, time: "25:00" } }, 400);
  await refused({ capsule: { ...CAPSULE, zone: "Mars/Base" } }, 400, /time zone/);
  await refused({ capsule: { ...CAPSULE, zone: "Europe/London", date: "2027-03-28", time: "01:30" } }, 400, /never happens/);
  await refused({ capsule: { ...CAPSULE, note: "x".repeat(121) } }, 400, /120/);
  await refused({ capsule: "[]" }, 400);
  process.env.CAPSULE_MAX_DAYS = "3";
  await refused({ capsule: CAPSULE }, 400, /3 days/);
});

test("a capsule stays shut until its moment, and nothing in it is given out", async () => {
  // What the sender's own browser believes about any of this is not asked.
  const sent = await send({ capsule: { ...CAPSULE, opensAt: "2020-01-01T00:00:00Z", expiresAt: "2099-01-01" }, secret: SECRET, voice: blob("live.webm"), opensAt: "2020-01-01", expiresAt: "2099-01-01" });
  const { token } = sent;
  assert.equal(token.length, 33);
  assert.equal(sent.opensAt, new Date(OPENS).toISOString());
  assert.equal(sent.lasts, OPENS + 30 * DAY - START);
  assert.deepEqual(record(token).capsule, { opensAt: new Date(OPENS).toISOString(), zone: "Asia/Kolkata", note: CAPSULE.note });

  // Long after twenty minutes, and until the last millisecond.
  for (const ms of [START, START + 21 * MINUTE, START + 2 * DAY, OPENS - 1]) {
    at(ms);
    for (const route of [photo, voice, secret]) {
      const res = await route(token);
      assert.equal(res.status, 423, new Date(ms).toISOString());
      assert.equal(await res.text(), "");
    }
    const asked = (await (await when(token)).json()) as object;
    assert.deepEqual(asked, { open: false, now: ms, opensAt: sent.opensAt });
    assert.equal((await page(token)).headers.get("x-middleware-next"), "1");
  }
  // A device that says it is next year changes nothing: no route reads a time.
  assert.equal((await photo(token, { date: "Fri, 31 Dec 2027 00:00:00 GMT", "x-now": "9e15" })).status, 423);

  for (const ms of [OPENS, OPENS + 21 * MINUTE, OPENS + 30 * DAY - 1]) {
    at(ms);
    for (const route of [photo, voice, secret]) assert.equal((await route(token)).status, 200, new Date(ms).toISOString());
    assert.equal(((await (await when(token)).json()) as { open: boolean }).open, true);
  }
  at(OPENS + 30 * DAY);
  for (const route of [photo, voice, secret, when]) assert.equal((await route(token)).status, 410);
  assert.equal((await page(token)).status, 410);
});

test("a capsule keeps out of the way of the rule that clears ordinary gifts", async () => {
  await send({ capsule: CAPSULE, voice: blob("live.webm") });
  assert.deepEqual([...bucket.kept.keys()].filter((k) => /^(p|g)\//.test(k)), []);
  assert.deepEqual([...bucket.kept.keys()].map((k) => k.split("/").slice(0, 2).join("/")).sort(), ["capsule/due", "capsule/gift", "capsule/photo", "capsule/voice"]);
});

test("a capsule whose record has been spoiled stays shut", async () => {
  const { token } = await send({ capsule: CAPSULE });
  const good = record(token);
  at(OPENS + 1);
  for (const capsule of [null, undefined, {}, "open", { ...good.capsule, opensAt: "soon" }, { ...good.capsule, opensAt: 0 }, { ...good.capsule, opensAt: "2099-01-01" }]) {
    put(`capsule/gift/${token}.json`, { ...good, capsule });
    assert.equal((await photo(token)).status, 410, JSON.stringify(capsule));
  }
  put(`capsule/gift/${token}.json`, good);
  assert.equal((await photo(token)).status, 200);
});

test("a passcode can be given before the day, and opens nothing early", async () => {
  const { token } = await send({ capsule: CAPSULE, passcode: "velvet" });
  assert.equal((await unlock(token, "velour")).status, 403);
  // Right, so it goes on to set a cookie, which needs a real request to do.
  await assert.rejects(unlock(token, "velvet"), /cookies/);
});

test("a capsule's passcode cannot be walked by waiting, or by asking many servers", async () => {
  const { token } = await send({ capsule: CAPSULE, passcode: "velvet" });
  const tries = () => bucket.keys(`capsule/tries/${token}/`).length;
  // A right one costs nothing.
  await assert.rejects(unlock(token, "velvet"), /cookies/);
  assert.equal(tries(), 0);
  const got = await Promise.all(Array.from({ length: 25 }, () => unlock(token, "wrong")));
  assert.ok(got.filter((r) => r.status === 403).length <= 20);
  assert.equal(got.filter((r) => r.status === 429).length, 25 - got.filter((r) => r.status === 403).length);
  // The hour in memory is over. What is written down is not.
  while (tries() < 20) put(`capsule/tries/${token}/2026-12-25/${tries()}`, {});
  at(START + 2 * HOUR);
  assert.equal((await unlock(token, "velvet")).status, 429);
  assert.equal(tries(), 20, "and being turned away is not written down");
  at(START + DAY);
  assert.equal((await unlock(token, "wrong")).status, 403, "tomorrow there are more");
  for (let i = 0; tries() < 200; i++) put(`capsule/tries/${token}/2026-12-20/${i}`, {});
  at(START + 5 * DAY);
  assert.equal((await unlock(token, "velvet")).status, 429, "but not for ever");
  at(OPENS + 40 * DAY);
  await tidy();
  await tidy();
  assert.equal(bucket.kept.size, 0, "and they go with the gift");
});

test("gifts made before there were extras still open, for as long as they said", async () => {
  const { token } = await send();
  const { secret: _s, voice: _v, capsule: _c, ...old } = record(token);
  void [_s, _v, _c];
  put(`g/${token}.json`, { ...old, v: 2 });
  assert.equal((await photo(token)).status, 200);
  assert.equal((await secret(token)).status, 404);
  assert.equal((await voice(token)).status, 404);
  at(START + 20 * MINUTE);
  assert.equal((await photo(token)).status, 410);
});

/* --- the clearing out ------------------------------------------------------------- */

test("a capsule is cleared away after it has closed, and not a day before", async () => {
  const mine = await send({ capsule: CAPSULE, voice: blob("live.webm"), secret: SECRET });
  const later = await send({ capsule: { ...CAPSULE, date: "2027-12-01" } });
  const plain = await send();

  assert.deepEqual(await tidy(START), { looked: 0, cleared: 0, kept: 0, failed: 0 });
  for (let day = 1; day <= 35; day++) {
    at(START + day * DAY);
    await tidy();
    if (START + day * DAY >= OPENS) assert.equal((await photo(mine.token)).status, 200, `day ${day}`);
    assert.equal(bucket.keys("capsule/due/").length, 2, "one slip each, always");
  }
  at(OPENS + 32 * DAY);
  assert.deepEqual(await tidy(), { looked: 1, cleared: 1, kept: 0, failed: 0 });
  assert.deepEqual([...bucket.kept.keys()].filter((k) => k.includes(mine.token)), []);
  assert.equal(bucket.keys("capsule/photo").length, 1);
  assert.equal(bucket.keys("capsule/voice").length, 0);
  assert.equal((await when(mine.token)).status, 404);
  assert.equal((await when(later.token)).status, 200, "the other one is still waiting");
  assert.equal(bucket.keys("p/").length, 1, "and ordinary gifts are none of its business");
  assert.ok(plain.token);
  assert.deepEqual(await tidy(), { looked: 0, cleared: 0, kept: 0, failed: 0 }, "a second time finds nothing");
});

test("what was never finished is found and cleared; what will not go is tried again", async () => {
  const lost = await send({ capsule: CAPSULE, voice: blob("live.webm") });
  bucket.kept.delete(`capsule/gift/${lost.token}.json`); // as if it had stopped before the last step
  const safe = await send({ capsule: CAPSULE });
  // A slip that names somebody else's file, or something that is not a file of ours.
  put(`capsule/due/2026-12-25/c${"A".repeat(32)}.json`, { files: ["g/x.json", `capsule/gift/${safe.token}.json`, 7, "../p/a"] });

  bucket.breakOn((method, key) => method === "DELETE" && key.startsWith("capsule/voice"));
  at(START + 2 * DAY);
  assert.deepEqual(await tidy(), { looked: 3, cleared: 1, kept: 1, failed: 1 });
  assert.equal((await when(safe.token)).status, 200);
  bucket.breakOn();
  assert.deepEqual(await tidy(), { looked: 1, cleared: 1, kept: 0, failed: 0 });
  assert.equal(bucket.keys("capsule/photo").length, 1);
  assert.equal(bucket.keys("capsule/voice").length, 0);
});

test("more than a page of slips is worked through, past any that will not go", async () => {
  const token = (i: number) => `c${String(i).padStart(32, "0")}`;
  const stuck = "a".repeat(40);
  for (let i = 0; i < 450; i++) put(`capsule/due/2026-12-20/${token(i)}.json`, { files: i < 210 ? [`capsule/photo/${stuck}`] : [] });
  bucket.breakOn((method, key) => method === "DELETE" && key.endsWith(stuck));
  assert.deepEqual(await tidy(), { looked: 450, cleared: 240, kept: 0, failed: 210 });
  bucket.breakOn();
  assert.deepEqual(await tidy(), { looked: 210, cleared: 210, kept: 0, failed: 0 });
});

test("a withdrawn capsule's record is cleared too", async () => {
  const { token, manageKey } = await send({ capsule: CAPSULE });
  await withdraw(token, manageKey);
  at(START + 2 * DAY);
  await tidy();
  assert.equal(bucket.kept.size, 0);
});

test("the daily job obeys its password where there is one, and says little where there is not", async () => {
  process.env.CRON_SECRET = "a-long-word";
  assert.equal((await sweep()).status, 404);
  assert.equal((await sweep({ authorization: "Bearer another" })).status, 404);
  const res = await sweep({ authorization: "Bearer a-long-word" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { looked: 0, cleared: 0, kept: 0, failed: 0 });
  delete process.env.CRON_SECRET;
  assert.deepEqual(await (await sweep()).json(), { ok: true });
  for (let i = 0; i < 4; i++) await sweep();
  assert.equal((await sweep()).status, 429);
});
