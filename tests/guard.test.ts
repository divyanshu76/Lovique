import { test } from "node:test";
import assert from "node:assert/strict";
import { allow, boundedForm, caller, newGiftCeiling, refund, sniffImage, TooLarge } from "@/lib/gift/guard";

const form = (bytes: number) => {
  const f = new FormData();
  f.set("photo", new Blob([new Uint8Array(bytes)]), "p.webp");
  f.set("gift", "{}");
  return f;
};

test("a form inside the limit is read whole", async () => {
  const got = await boundedForm(new Request("http://x/", { method: "POST", body: form(5000) }), 20_000);
  assert.equal((got.get("photo") as Blob).size, 5000);
  assert.equal(got.get("gift"), "{}");
});

test("a body that lies about its size, or gives none, is still stopped", async () => {
  const whole = new Response(form(400_000));
  const type = whole.headers.get("content-type")!;
  const bytes = new Uint8Array(await whole.arrayBuffer());
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= bytes.length) return c.close();
      c.enqueue(bytes.slice(sent, (sent += 10_000)));
    },
  });
  const req = new Request("http://x/", {
    method: "POST", body: stream, headers: { "content-type": type }, duplex: "half",
  } as RequestInit);
  assert.equal(req.headers.get("content-length"), null);
  await assert.rejects(boundedForm(req, 50_000), TooLarge);
  assert.ok(sent < 200_000, `kept reading for ${sent} bytes`);
});

test("a declared length over the limit is refused unread", async () => {
  const req = new Request("http://x/", { method: "POST", body: "x", headers: { "content-length": "999999" } });
  await assert.rejects(boundedForm(req, 1000), TooLarge);
});

test("limits count, run out, and can be given back", () => {
  for (let i = 0; i < 3; i++) assert.ok(allow("t:a", 3, 60_000));
  assert.ok(!allow("t:a", 3, 60_000));
  refund("t:a");
  assert.ok(allow("t:a", 3, 60_000));
  assert.ok(!allow("t:a", 3, 60_000));
});

test("a flood of invented callers does not reset a shared limit", () => {
  assert.ok(allow("pass:gift:tok", 1, 3_600_000));
  assert.ok(allow("new:all", 1, 3_600_000));
  for (let i = 0; i < 45_000; i++) allow(`new:forged-${i}`, 10, 3_600_000);
  assert.ok(!allow("pass:gift:tok", 1, 3_600_000));
  assert.ok(!allow("new:all", 1, 3_600_000));
});

test("the hourly ceiling is a sane number whatever the environment says", () => {
  for (const [v, want] of [["", 200], ["-3", 200], ["lots", 200], ["50", 50]] as const) {
    process.env.GIFT_MAX_PER_HOUR = v;
    assert.equal(newGiftCeiling(), want);
  }
  delete process.env.GIFT_MAX_PER_HOUR;
});

test("the caller is read from where the deployment says", () => {
  const req = new Request("http://x/", {
    headers: { "x-forwarded-for": "9.9.9.9, 1.1.1.1, 2.2.2.2", "cf-connecting-ip": "3.3.3.3" },
  });
  assert.equal(caller(req), "2.2.2.2");
  process.env.TRUST_PROXY = "2";
  assert.equal(caller(req), "1.1.1.1");
  process.env.TRUST_PROXY = "cloudflare";
  assert.equal(caller(req), "3.3.3.3");
  delete process.env.TRUST_PROXY;
});

test("only real pictures are pictures", () => {
  assert.equal(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>")), null);
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
});
