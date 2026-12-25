import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeGift, encodeGift } from "@/lib/gift/share";
import { GIFT_DEFAULT, LIMITS, sanitiseGift } from "@/lib/gift/types";
import { readWithdrawalKey, withdrawalKey } from "@/lib/gift/upload";
import { giftState, hashManageKey, hashPasscode, newToken, passcodeMatches, secretMatches, type GiftRecord } from "@/lib/gift/record";

test("a gift survives its link, in any script", () => {
  const gift = { ...GIFT_DEFAULT, recipient: "मेरी जान 🌸", letterMessage: "पहला\n\nدوسرا\n\n第三" };
  assert.deepEqual(decodeGift(encodeGift(gift)), gift);
});

test("a link cannot say what the editor could not", () => {
  const got = sanitiseGift({ recipient: "x".repeat(500), wax: "url(evil)", stamp: 7, letterMessage: null });
  assert.equal(got.recipient.length, LIMITS.recipient);
  assert.equal(got.wax, GIFT_DEFAULT.wax);
  assert.equal(got.stamp, GIFT_DEFAULT.stamp);
  assert.equal(decodeGift("not a gift"), null);
});

test("a withdrawal key can be read back, and nothing else passes for one", () => {
  const sent = { token: newToken(), manageKey: newToken() };
  assert.deepEqual(readWithdrawalKey(`  ${withdrawalKey(sent)}\n`), sent);
  for (const junk of ["", ".", "abc", `${sent.token}`, `${sent.token}.`, "https://x.y/gift/abc"]) {
    assert.equal(readWithdrawalKey(junk), null, junk);
  }
});

test("passcodes and keys match only themselves", () => {
  // Not digits alone: what is stored is random hex, which can hold "1234" by chance.
  const stored = hashPasscode("velvet-1234");
  assert.ok(!stored.includes("velvet"));
  assert.ok(passcodeMatches("velvet-1234", stored));
  assert.ok(!passcodeMatches("velvet-1235", stored));
  assert.ok(secretMatches("k", hashManageKey("k")));
  assert.ok(!secretMatches("j", hashManageKey("k")));
});

test("expired and withdrawn gifts are closed", () => {
  const base = { revoked: false, expiresAt: "2026-01-01T14:20:00.000Z" } as GiftRecord;
  const end = Date.parse(base.expiresAt);
  assert.equal(giftState(base, end - 1), "ok");
  assert.equal(giftState(base, end), "expired");
  assert.equal(giftState({ ...base, revoked: true }, end - 1), "revoked");
  // A record that cannot say when it ends has ended.
  assert.equal(giftState({ ...base, expiresAt: "" }, end - 1), "expired");
  assert.equal(giftState(null), "missing");
});
