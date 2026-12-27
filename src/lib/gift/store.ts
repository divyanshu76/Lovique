/**
 * Reading and writing hosted gifts.
 *
 * A few kinds of object live in the bucket, and the difference between them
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
 *
 * A rule on the bucket deletes everything under p/ and g/ after a day, which
 * is right for a gift that is open for an hour and would be the end of
 * one that is waiting for a birthday. So a capsule is kept somewhere the rule
 * does not reach, in capsule/photo, capsule/voice and capsule/gift, and is
 * cleared out by `tidy.ts` instead. A recording in an ordinary gift goes in
 * p/voice, where the rule does reach it.
 *
 * A song that came with a gift is in music/gift, whichever kind of gift it is.
 * Nothing under music/ is touched by the rule, so an ordinary gift with a song
 * of its own leaves a slip for `tidy.ts` as well.
 */
import "server-only";
import { deleteObject, getObject, putObject } from "@/lib/storage/r2";
import { sanitiseGift } from "./types";
import { RECORD_VERSION, isCapsule, newObjectKey, safeToken, type GiftRecord } from "./record";
import { AUDIO_TYPES, MUSIC_TYPES } from "./audio";
import type { Capsule } from "./capsule";
import { VOICE, readPeaks, readSecret, tidyText } from "./extras";
import { entryOf } from "@/lib/music/catalogue";
import { readClip, readPart } from "@/lib/music/clip";
import { BEFORE, LONGEST_BEFORE, MUSIC } from "@/lib/music/song";
import { validZone } from "./when";
import { IDENTITY_CROP, type CropTransform } from "@/lib/image-processing/sampler";
import { DEFAULT_FRAMING, type FramingId } from "@/lib/framing";
import type { StyleMode } from "@/lib/typography-engine/types";

const recordKey = (token: string) => (isCapsule(token) ? `capsule/gift/${token}.json` : `g/${token}.json`);

/** Somewhere new to keep a file, on the right side of the bucket's rule. */
export const newFileKey = (what: "photo" | "voice", sealed: boolean) =>
  newObjectKey(sealed ? `capsule/${what}` : what === "photo" ? "p" : "p/voice");
export const newSongKey = () => newObjectKey("music/gift");
/** The only shapes a file of ours has. Nothing else is ever deleted. */
const FILE = /^(p|p\/voice|s|capsule\/photo|capsule\/voice|music\/gift)\/[0-9a-f]{40}$/;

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
      createdAt: str(raw.createdAt) ?? "",
      expiresAt: str(raw.expiresAt) ?? "",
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
      secret: secretOf(raw.secret),
      voice: voiceOf(raw.voice),
      music: musicOf(raw.music),
      capsule: capsuleOf(raw.capsule, token),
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
 * Closed first, and emptied second. The moment the record says `revoked`
 * nothing more is given out, and if the deleting then fails, what is left is a
 * file nobody can reach and not a gift that is still open. The record itself is
 * kept, without a word of what was in it, so that the token cannot come back to
 * life and so that asking again finishes the job.
 *
 * True when the files are really gone.
 */
export async function revokeGift(record: GiftRecord): Promise<boolean> {
  await writeGift({
    ...record,
    revoked: true,
    gift: sanitiseGift({}),
    secret: null,
    voice: record.voice && { ...record.voice, peaks: [] },
    music: record.music?.kind === "own" ? { ...record.music, title: "" } : null,
    capsule: record.capsule && { ...record.capsule, note: "" },
  });
  return removeFiles(filesOf(record));
}

export const filesOf = (record: GiftRecord): string[] =>
  [record.photo.key, record.voice?.key, songFile(record), record.preview?.key].filter((k): k is string => Boolean(k));

export const songFile = (record: GiftRecord) => (record.music?.kind === "own" ? record.music.key : null);

/**
 * Deletes files, and says whether all of them went. Deleting something that is
 * not there counts as done, so this can be repeated as often as it takes.
 */
export async function removeFiles(keys: string[]): Promise<boolean> {
  const results = await Promise.allSettled(keys.filter((k) => FILE.test(k)).map(deleteObject));
  const failed = results.filter((r) => r.status === "rejected");
  // How many and why. Never which: a key is nobody's business, a log least of all.
  if (failed.length) {
    console.error(JSON.stringify({ event: "gift.files.not_deleted", failed: failed.length, of: results.length, why: String((failed[0].reason as Error)?.name) }));
  }
  return failed.length === 0;
}

export const removeRecord = (token: string) => deleteObject(recordKey(token));

/** A secret that does not pass the rules it was let in by is not shown at all. */
function secretOf(raw: unknown): GiftRecord["secret"] {
  const read = raw ? readSecret(raw) : null;
  return typeof read === "string" ? null : read;
}

function voiceOf(raw: unknown): GiftRecord["voice"] {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const key = str(o.key);
  const type = AUDIO_TYPES.find((t) => t === o.type);
  if (!key || !type) return null;
  const seconds = typeof o.seconds === "number" && Number.isFinite(o.seconds) ? o.seconds : 0;
  return { key, type, seconds: Math.min(VOICE.seconds, Math.max(0, seconds)), peaks: readPeaks(o.peaks) };
}

/** The name of a song, as it will be kept. */
export const songTitle = (raw: unknown) =>
  (typeof raw === "string" ? tidyText(raw.slice(0, MUSIC.title * 2)).replace(/\s+/g, " ").slice(0, MUSIC.title).trim() : "") || "Our song";

const partOf = (raw: unknown) => {
  const { start, length, of } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return readPart(start, length, of);
};

function musicOf(raw: unknown): GiftRecord["music"] {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (o.kind === "track") {
    const id = String(o.id);
    if (Object.hasOwn(BEFORE, id)) return { kind: "track", id, start: 0, length: BEFORE[id].seconds };
    // How long the song is, and so whether this fits in it, is the library's to say.
    const clip = entryOf(id) && readClip(o.start, o.length, Infinity);
    return clip && { kind: "track", id, ...clip };
  }
  if (o.kind === "spotify") {
    const id = String(o.id), track = str(o.track);
    return entryOf(id) && track && /^[A-Za-z0-9]{22}$/.test(track) ? { kind: "spotify", id, track, part: partOf(o.part) } : null;
  }
  const key = str(o.key);
  const type = MUSIC_TYPES.find((t) => t === o.type);
  if (o.kind !== "own" || !key || !type) return null;
  const seconds = typeof o.seconds === "number" && Number.isFinite(o.seconds) ? o.seconds : 0;
  return { kind: "own", key, type, seconds: Math.min(LONGEST_BEFORE, Math.max(0, seconds)), title: songTitle(o.title) };
}

function capsuleOf(raw: unknown, token: string): Capsule | null {
  // The token says that it is one. If the record no longer does, that is not
  // permission to open it: an empty date is a gift that stays shut.
  if (!raw && !isCapsule(token)) return null;
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { opensAt: str(o.opensAt) ?? "", zone: validZone(o.zone) ? o.zone : "UTC", note: str(o.note) ?? "" };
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
