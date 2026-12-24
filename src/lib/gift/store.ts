/**
 * Reading and writing hosted gifts.
 *
 * Three kinds of object live in the bucket, and the difference between them
 * is the whole privacy model:
 *
 *   p/…  the photograph. Never served directly, never public, reachable
 *        only through a signed URL that lasts about a minute and only
 *        after a route has checked the token, the expiry and the passcode.
 *   s/…  a derived preview, and only if the sender asked for one. This is
 *        the one object a social crawler can fetch without any check,
 *        because that is what a crawler is. It is a separate, smaller,
 *        deliberately generated image — never the original file.
 *   g/…  the record. Holds hashes, never the secrets themselves.
 */
import "server-only";
import { deleteObject, getObject, putObject } from "@/lib/storage/r2";
import { sanitiseGift } from "./types";
import { RECORD_VERSION, type GiftRecord } from "./record";
import { IDENTITY_CROP, type CropTransform } from "@/lib/image-processing/sampler";
import { DEFAULT_FRAMING, type FramingId } from "@/lib/framing";
import type { StyleMode } from "@/lib/typography-engine/types";

const recordKey = (token: string) => `g/${token}.json`;

export async function readGift(token: string): Promise<GiftRecord | null> {
  if (!safeToken(token)) return null;
  const bytes = await getObject(recordKey(token));
  if (!bytes) return null;
  try {
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    // The bucket is ours, but a record is still parsed as untrusted input:
    // a future version of this code, or a hand-edited object, should not be
    // able to put something unexpected into a page.
    return {
      v: RECORD_VERSION,
      token,
      created: str(raw.created) ?? new Date(0).toISOString(),
      expires: str(raw.expires),
      revoked: raw.revoked === true,
      manageHash: str(raw.manageHash) ?? "",
      passHash: str(raw.passHash),
      social: raw.social === true,
      photo: {
        key: str((raw.photo as Record<string, unknown>)?.key) ?? "",
        type: str((raw.photo as Record<string, unknown>)?.type) ?? "image/webp",
      },
      preview: str((raw.preview as Record<string, unknown>)?.key)
        ? { key: str((raw.preview as Record<string, unknown>)?.key)! }
        : null,
      crop: sanitiseCrop(raw.crop),
      framing: one(raw.framing, ["portrait", "square", "landscape"], DEFAULT_FRAMING),
      colour: one(raw.colour, ["warm", "colour"], "warm"),
      gift: sanitiseGift(raw.gift),
    };
  } catch {
    return null;
  }
}

export async function writeGift(record: GiftRecord): Promise<void> {
  await putObject(
    recordKey(record.token),
    new TextEncoder().encode(JSON.stringify(record)),
    "application/json",
  );
}

/**
 * Takes the gift away.
 *
 * The record is kept, with `revoked` set, so the link can say it was
 * withdrawn rather than that it never existed — and so a token cannot be
 * quietly reused. The photograph and the preview are deleted outright,
 * which is the part that matters: after this the bytes are gone from the
 * bucket, whoever holds the link.
 */
export async function revokeGift(record: GiftRecord): Promise<void> {
  await Promise.all([
    deleteObject(record.photo.key),
    record.preview ? deleteObject(record.preview.key) : Promise.resolve(),
  ]);
  await writeGift({ ...record, revoked: true, preview: null });
}

/** Tokens are base64url of 24 bytes; anything else never touches the bucket. */
export function safeToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{32}$/.test(token);
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

function one<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

export function sanitiseCrop(v: unknown): CropTransform {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number, d: number) =>
    typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
  return {
    zoom: num(o.zoom, 1, 6, IDENTITY_CROP.zoom),
    offsetX: num(o.offsetX, -1, 1, IDENTITY_CROP.offsetX),
    offsetY: num(o.offsetY, -1, 1, IDENTITY_CROP.offsetY),
  };
}

export type { FramingId, StyleMode };
