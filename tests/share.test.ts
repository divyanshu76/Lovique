/**
 * The life of a shared gift, through the real routes and a stand-in bucket.
 *
 * The clock is the test's own: an hour passes by saying so.
 */
import { after, before, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openBucket } from "./bucket.mjs";

const MINUTE = 60_000;
const TWO = Date.parse("2026-02-14T14:00:00.000Z");
const at = (minutes: number) => mock.timers.setTime(TWO + minutes * MINUTE);

let bucket: Awaited<ReturnType<typeof openBucket>>;
let create: (req: Request) => Promise<Response>;
let photo: (token: string) => Promise<Response>;
let unlock: (token: string, passcode: string) => Promise<Response>;
let page: (token: string) => Promise<Response>;

before(async () => {
  bucket = await openBucket();
  Object.assign(process.env, {
    R2_ACCOUNT_ID: "test", R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test",
    R2_BUCKET: "test", R2_ENDPOINT: bucket.url,
  });
  // Only after the environment is set: storage reads it once, as it loads.
  const made = await import("@/app/api/gift/route");
  const shot = await import("@/app/api/gift/[token]/photo/route");
  const lock = await import("@/app/api/gift/[token]/unlock/route");
  const { proxy } = await import("@/proxy");
  const { NextRequest } = await import("next/server");
  const ctx = (token: string) => ({ params: Promise.resolve({ token }) });
  create = made.POST;
  photo = (token) => shot.GET(new Request("http://x/"), ctx(token));
  unlock = (token, passcode) => {
    const body = new FormData();
    body.set("passcode", passcode);
    return lock.POST(new Request("http://x/", { method: "POST", body }), ctx(token));
  };
  page = async (token) => proxy(new NextRequest(`http://x/gift/${token}`));
});
after(async () => {
  mock.timers.reset();
  await bucket.close();
});
beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: TWO });
  bucket.kept.clear();
  bucket.fail(false);
});

let n = 0;
/** Something that is a WebP by its first bytes, and like no other. */
function unique(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(400).map((_, i) => (i * 31 + n * 17) & 255);
  bytes.set(new TextEncoder().encode("RIFF\0\0\0\0WEBP"));
  bytes[20] = ++n;
  return bytes;
}
async function send(bytes: Uint8Array<ArrayBuffer>, extra: Record<string, string> = {}) {
  const body = new FormData();
  body.set("photo", new Blob([bytes], { type: "image/webp" }), "photo.webp");
  for (const [k, v] of Object.entries(extra)) body.set(k, v);
  // Everyone is somebody else, or the limit on one caller would end the tests.
  const headers = { "x-forwarded-for": `10.0.${n >> 8}.${n & 255}` };
  const res = await create(new Request("http://x/api/gift", { method: "POST", body, headers }));
  assert.equal(res.status, 201);
  return (await res.json()) as { token: string; manageKey: string; lasts: number };
}
const bytesOf = async (res: Response) => Buffer.from(await res.arrayBuffer());
const record = (token: string) => JSON.parse(bucket.kept.get(`g/${token}.json`)!.bytes.toString());

test("the same photograph comes back every time, for an hour and not one moment more", async () => {
  const mine = unique();
  const { token, lasts } = await send(mine);
  assert.equal(lasts, 60 * MINUTE);
  for (const minute of [0, 5, 20, 45, 59, 59.999]) {
    at(minute);
    for (let again = 0; again < 3; again++) {
      const res = await photo(token);
      assert.equal(res.status, 200, `minute ${minute}`);
      assert.deepEqual(await bytesOf(res), Buffer.from(mine), `minute ${minute}`);
    }
    assert.equal((await page(token)).headers.get("x-middleware-next"), "1", `page, minute ${minute}`);
  }
  for (const minute of [60, 60.001, 61, 60 * 24 * 400]) {
    at(minute);
    const res = await photo(token);
    assert.equal(res.status, 410, `minute ${minute}`);
    assert.equal((await bytesOf(res)).length, 0);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  }
});

test("opening a gift changes nothing about it", async () => {
  const { token } = await send(unique());
  const all = () => [...bucket.kept].map(([key, { bytes }]) => [key, bytes.toString("hex")]);
  const was = all();
  for (const minute of [1, 20, 59]) {
    at(minute);
    await Promise.all(Array.from({ length: 8 }, () => photo(token)));
    await page(token);
  }
  assert.deepEqual(all(), was, "nothing was written, marked or deleted");
  assert.equal(record(token).createdAt, "2026-02-14T14:00:00.000Z");
  assert.equal(record(token).expiresAt, "2026-02-14T15:00:00.000Z");
});

test("two gifts never answer with each other's photograph", async () => {
  const [a, b] = [unique(), unique()];
  const [first, second] = [await send(a), await send(b)];
  assert.notEqual(first.token, second.token);
  assert.deepEqual(await bytesOf(await photo(first.token)), Buffer.from(a));
  assert.deepEqual(await bytesOf(await photo(second.token)), Buffer.from(b));
});

test("an expired link is answered with 410 and a page that says so", async () => {
  const { token } = await send(unique(), { passcode: "velvet", gift: JSON.stringify({ recipient: "Mira" }) });
  at(60);
  const res = await page(token);
  assert.equal(res.status, 410);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  const html = await res.text();
  assert.match(html, /This gift link has expired/);
  assert.match(html, /href="\/"/);
  assert.doesNotMatch(html, /sample|Mira/);
  assert.equal((await unlock(token, "velvet")).status, 410, "the right passcode does not reopen it");
});

test("the sender cannot ask for longer", async () => {
  const { token, lasts } = await send(unique(), { expiresDays: "365", expiresAt: "2099-01-01", lasts: "99999999" });
  assert.equal(lasts, 60 * MINUTE);
  const { createdAt, expiresAt } = record(token);
  assert.equal(Date.parse(expiresAt) - Date.parse(createdAt), 60 * MINUTE);
});

test("a gift from when it was twenty minutes ends when it said it would, and does not come back", async () => {
  const { token } = await send(unique());
  const key = `g/${token}.json`;
  bucket.kept.set(key, { type: "application/json", bytes: Buffer.from(JSON.stringify({ ...record(token), expiresAt: new Date(TWO + 20 * MINUTE).toISOString() })) });
  at(19.999);
  assert.equal((await photo(token)).status, 200);
  for (const minute of [20, 30, 59]) {
    at(minute);
    assert.equal((await photo(token)).status, 410, `minute ${minute}`);
    assert.equal((await page(token)).status, 410, `minute ${minute}`);
  }
});

test("a photograph missing from storage is refused, never replaced", async () => {
  const { token } = await send(unique());
  for (const key of bucket.keys("p/")) bucket.kept.delete(key);
  const res = await photo(token);
  assert.equal(res.status, 404);
  assert.equal((await bytesOf(res)).length, 0);
  assert.equal((await photo("A".repeat(32))).status, 404, "a gift that never was");
});

test("a record that cannot say when it ends is closed", async () => {
  const { token } = await send(unique());
  const key = `g/${token}.json`;
  const { expiresAt: _gone, ...rest } = record(token);
  void _gone;
  for (const bad of [rest, { ...rest, expiresAt: "never" }, { ...rest, expires: null }]) {
    bucket.kept.set(key, { type: "application/json", bytes: Buffer.from(JSON.stringify(bad)) });
    assert.equal((await photo(token)).status, 410);
  }
});

test("a withdrawn gift is gone at once, photograph and all", async () => {
  const { DELETE } = await import("@/app/api/gift/[token]/route");
  const { token, manageKey } = await send(unique());
  const ask = (key: string) =>
    DELETE(new Request("http://x/", { method: "DELETE", headers: { "x-manage-key": key } }), {
      params: Promise.resolve({ token }),
    });
  assert.equal((await ask("wrong")).status, 404);
  assert.equal((await photo(token)).status, 200);
  assert.equal((await ask(manageKey)).status, 200);
  assert.equal((await photo(token)).status, 404);
  assert.equal(bucket.keys("p/").length, 0);
});

test("only the site's own example ever asks for the sample photograph", () => {
  const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
  for (const file of ["components/gift/HostedGift.tsx", "components/gift/GiftClosed.tsx", "components/gift/GiftExperience.tsx", "app/gift/[token]/page.tsx", "proxy.ts"]) {
    assert.doesNotMatch(read(file), /loadSamplePhoto|sample\.(webp|jpg|png)/, file);
  }
});
