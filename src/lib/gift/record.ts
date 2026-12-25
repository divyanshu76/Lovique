/**
 * What a hosted gift is, and the secrets attached to it.
 *
 * There is no database. That is a decision, not an omission: a gift is only
 * ever fetched by its own token, which is a key lookup and nothing more —
 * no joins, no queries, no listing. A JSON object in the same bucket as the
 * photograph answers that perfectly, and it means this feature adds one
 * service instead of two. What it gives up is everything a database is
 * actually for, and the README says so: no point-in-time restore unless
 * bucket versioning is turned on, no way to ask "which gifts expire today"
 * without walking every key, and no transactions, so a crash between
 * writing a photo and writing its record leaves an orphaned photo. The
 * lifecycle rule in the README is what cleans those up.
 */
import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { GiftConfig } from "./types";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { FramingId } from "@/lib/framing";
import type { StyleMode } from "@/lib/typography-engine/types";

export const RECORD_VERSION = 2;

export interface GiftRecord {
  v: number;
  token: string;
  /** ISO dates, both the server's own. The second is fixed when the first is. */
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
  /** SHA-256 of the sender's manage key. The key itself is never stored. */
  manageHash: string;
  /** scrypt of the optional passcode, as `salt:derived`. */
  passHash: string | null;
  /** Whether the sender allowed a photo-derived social preview. */
  social: boolean;
  photo: { key: string; type: string };
  preview: { key: string } | null;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  gift: GiftConfig;
}

/**
 * A token nobody can walk.
 *
 * 24 random bytes, so guessing one is not a thing that happens. Explicitly
 * not a counter, a row id or anything derived from the sender, because a
 * guessable token would make every gift on the deployment readable by
 * anyone willing to count.
 */
export function newToken(): string {
  return randomBytes(24).toString("base64url");
}

/** An opaque object key, so a bucket listing tells you nothing about anyone. */
export function newObjectKey(prefix: string): string {
  return `${prefix}/${randomBytes(20).toString("hex")}`;
}

export function hashManageKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * The passcode gets scrypt, not SHA-256.
 *
 * A manage key is 24 random bytes and a fast hash is fine for it. A
 * passcode is something a person typed, which means it is short and
 * probably guessable, so the only defence is making each guess cost
 * something.
 */
export function hashPasscode(pass: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(pass.normalize("NFKC"), salt, 32);
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function passcodeMatches(pass: string, stored: string): boolean {
  const [saltHex, wantHex] = stored.split(":");
  if (!saltHex || !wantHex) return false;
  const got = scryptSync(pass.normalize("NFKC"), Buffer.from(saltHex, "hex"), 32);
  const want = Buffer.from(wantHex, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

export function secretMatches(given: string, storedHash: string): boolean {
  const a = Buffer.from(hashManageKey(given), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type GiftState = "ok" | "missing" | "revoked" | "expired";

/**
 * Whether a gift may be opened, asked afresh on every request.
 *
 * Written so that anything other than a date still to come means expired. A
 * record whose end is missing or unreadable must not turn out to last for ever.
 */
export function giftState(record: GiftRecord | null, now = Date.now()): GiftState {
  if (!record) return "missing";
  if (record.revoked) return "revoked";
  return now < Date.parse(record.expiresAt) ? "ok" : "expired";
}
