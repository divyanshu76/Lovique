/**
 * The songs that somebody has given leave to play.
 *
 * They are in a private bucket of their own, a folder for each:
 *
 *   songs/<id>/audio.mp3    the recording, made small enough to play
 *   songs/<id>/cover.webp   the picture drawn for it here
 *   songs/<id>/song.json    what it is, and what was agreed. See `licence.ts`
 *
 * None has given leave, as this is written, and so none plays. When somebody
 * does, the folder is put there and nothing here has to be changed or deployed.
 * One folder that is wrong is one song that does not play, and no other.
 *
 * A song is on the shelf while three things hold: the agreement says enough and
 * is in its time, it covers the country that is asking, and the file that was
 * agreed on is really there. Every one is asked again when the song is sent.
 * What is sent is never the song. It is the part somebody asked to hear.
 *
 * What a sender brings on their own device is no part of this. It is kept with
 * their gift, in the other bucket, and goes when the gift does.
 */
import "server-only";
import { createHash } from "node:crypto";
import { LIBRARY, getObject, listKeys, sizeOf, storageReady } from "@/lib/storage/r2";
import { mp3Cut } from "@/lib/gift/audio";
import { entryOf, type Terms } from "./catalogue";
import { readClip } from "./clip";
import { audioKey, readLicence, recordKey, type Licence } from "./licence";

const RECORD = /^songs\/([a-z0-9-]+)\/song\.json$/;
const FRESH = 30_000;

/**
 * The country a request comes from, or null where that is not known.
 *
 * Vercel writes this header itself, over whatever was sent. Anywhere else it
 * would be the visitor's own word, and leave for some places is then for none.
 */
export const placeOf = (headers: Headers): string | null =>
  process.env.VERCEL ? headers.get("x-vercel-ip-country") : null;

let last: { at: number; all: Promise<Record<string, Licence>> } | null = null;

/** Everything that may be played now, in the place that is asking. */
async function licences(place: string | null, now = Date.now()): Promise<Record<string, Licence>> {
  if (!storageReady(LIBRARY)) return {};
  if (!last || Math.abs(now - last.at) > FRESH) last = { at: now, all: read().catch(unread) };
  const here = (l: Licence) => !l.where || (place !== null && l.where.includes(place));
  return Object.fromEntries(Object.entries(await last.all).filter(([, l]) => l.from <= now && now < l.until && here(l)));
}

/** Not one song plays then, and nobody would know why. What went wrong is named, and nothing of the bucket is. */
function unread(err: unknown): Record<string, Licence> {
  console.error(`music: no song is played, because the bucket of songs could not be read (${err instanceof Error ? err.name : "unknown"})`);
  return {};
}

async function read(): Promise<Record<string, Licence>> {
  const ids = (await listKeys("songs/", 1000, undefined, LIBRARY)).flatMap((k) => RECORD.exec(k)?.[1] ?? []);
  const found = await Promise.all(
    ids.map(async (id) => {
      if (!entryOf(id)) return off(id, "it is not one of the catalogue's");
      const licence = await one(id).catch(() => off(id, "it could not be read"));
      return licence ? ([[id, licence]] as const) : [];
    }),
  );
  return Object.fromEntries(found.flatMap((f) => f ?? []));
}

async function one(id: string): Promise<Licence | null> {
  const bytes = await getObject(recordKey(id), LIBRARY);
  const said = bytes && JSON.parse(new TextDecoder().decode(bytes));
  // Only what is known of it, with no recording: most of them, and nothing is the matter.
  if (said?.upload?.status === "not uploaded") return null;
  const { licence, wrong } = readLicence(id, said);
  if (!licence) return off(id, `${wrong.length} things are missing or wrong in its song.json`);
  const size = await sizeOf(audioKey(id), LIBRARY);
  return size === licence.bytes ? licence : off(id, size === null ? "its recording is not there" : "its recording is another size");
}

/** Said in the log, for whoever put it there and is waiting. Never what was agreed. */
function off(id: string, why: string): null {
  console.error(`music: ${id} is not played, because ${why}`);
  return null;
}

/* Several parts of one song are asked for in a row while somebody chooses, and
   it is a few megabytes. Kept under its fingerprint, and only while there is
   leave is it ever looked for here. */
const near = new Map<string, Uint8Array>();
const NEAR = 3;

async function recording(id: string, { sha256 }: Licence): Promise<Uint8Array | null> {
  const known = near.get(sha256);
  if (known) return known;
  const bytes = await getObject(audioKey(id), LIBRARY);
  if (!bytes) return null;
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
    console.error(`music: ${id} is not sent, because its recording is not the one that was agreed on`);
    return null;
  }
  for (const old of near.keys()) if (near.size >= NEAR) near.delete(old);
  near.set(sha256, bytes);
  return bytes;
}

/** That part of the song, if it may be had here. */
export async function licensedPart(id: string, start: unknown, length: unknown, place: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
  const all = await licences(place);
  const licence = Object.hasOwn(all, id) ? all[id] : null;
  const clip = licence && readClip(start, length, licence.seconds);
  if (!clip) return null;
  const bytes = await recording(id, licence);
  const cut = bytes && mp3Cut(bytes, clip.start, clip.length);
  return cut && { bytes: cut, type: "audio/mpeg" };
}

/** What the page may know: that it can be played, and never what was agreed. */
export async function openTerms(place: string | null): Promise<Record<string, Terms>> {
  return Object.fromEntries(
    Object.entries(await licences(place)).map(([id, { seconds, heights, sync, where }]) => [id, { seconds, heights, sync, ...(where ? { where } : {}) }]),
  );
}
