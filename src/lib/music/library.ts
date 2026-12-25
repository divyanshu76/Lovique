/**
 * The films' songs that somebody has given leave to play.
 *
 * They are in a private bucket of their own, a folder for each:
 *
 *   songs/<id>/song.json   what it is, and what was agreed. See `licence.ts`
 *   songs/<id>/audio       the recording
 *   songs/<id>/cover       its artwork, where there is leave for that as well
 *
 * None has given leave, as this is written, and so none plays. When somebody
 * does, the folder is put there and nothing here has to be changed or deployed.
 * One folder that is wrong is one song that does not play, and no other.
 *
 * A song is on the shelf while three things hold: the agreement says enough and
 * is in its time, it covers the country that is asking, and the file that was
 * agreed on is really there. Every one is asked again when the song is sent.
 *
 * What a sender brings on their own device is no part of this. It is kept with
 * their gift, in the other bucket, and goes when the gift does.
 */
import "server-only";
import { createHash } from "node:crypto";
import { LIBRARY, getObject, listKeys, sizeOf, storageReady } from "@/lib/storage/r2";
import { entryOf, type Terms } from "./catalogue";
import { readLicence, type Licence } from "./licence";

const RECORD = /^songs\/([a-z0-9-]+)\/song\.json$/;
const keyOf = (id: string, what: "audio" | "cover") => `songs/${id}/${what}`;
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
  if (!last || Math.abs(now - last.at) > FRESH) last = { at: now, all: read().catch(() => ({})) };
  const here = (l: Licence) => !l.where || (place !== null && l.where.includes(place));
  return Object.fromEntries(Object.entries(await last.all).filter(([, l]) => l.from <= now && now < l.until && here(l)));
}

async function read(): Promise<Record<string, Licence>> {
  const ids = (await listKeys("songs/", 1000, undefined, LIBRARY)).flatMap((k) => RECORD.exec(k)?.[1] ?? []);
  const found = await Promise.all(
    ids.map(async (id) => {
      if (!entryOf(id)?.film) return off(id, "it is not one of the catalogue's");
      const licence = await one(id).catch(() => off(id, "it could not be read"));
      return licence ? ([[id, licence]] as const) : [];
    }),
  );
  return Object.fromEntries(found.flatMap((f) => f ?? []));
}

async function one(id: string): Promise<Licence | null> {
  const bytes = await getObject(`songs/${id}/song.json`, LIBRARY);
  const { licence, wrong } = readLicence(id, bytes && JSON.parse(new TextDecoder().decode(bytes)));
  if (!licence) return off(id, `${wrong.length} things are missing or wrong in its song.json`);
  const [audio, cover] = await Promise.all([
    sizeOf(keyOf(id, "audio"), LIBRARY),
    licence.cover ? sizeOf(keyOf(id, "cover"), LIBRARY).catch(() => null) : null,
  ]);
  if (audio !== licence.audio.bytes) return off(id, audio === null ? "its recording is not there" : "its recording is another size");
  // Without its artwork a song is still the song, and has the picture drawn here.
  return licence.cover && cover !== licence.cover.bytes ? { ...licence, cover: null } : licence;
}

/** Said in the log, for whoever put it there and is waiting. Never what was agreed. */
function off(id: string, why: string): null {
  console.error(`music: ${id} is not played, because ${why}`);
  return null;
}

/** The recording or the artwork, if it may be had here and is the one that was agreed on. */
export async function licensedFile(id: string, what: "audio" | "cover", place: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
  const all = await licences(place);
  const kept = Object.hasOwn(all, id) ? all[id][what] : null;
  const bytes = kept && (await getObject(keyOf(id, what), LIBRARY));
  if (!kept || !bytes) return null;
  if (createHash("sha256").update(bytes).digest("hex") !== kept.sha256) {
    console.error(`music: the ${what} of ${id} is not sent, because it is not the one that was agreed on`);
    return null;
  }
  return { bytes, type: kept.type };
}

/** What the page may know: that it can be played, and never what was agreed. */
export async function openTerms(place: string | null): Promise<Record<string, Terms>> {
  return Object.fromEntries(
    Object.entries(await licences(place)).map(([id, { title, film, by, seconds, sync, where, cover }]) => [
      id,
      {
        title, film, by, seconds, sync,
        ...(where ? { where } : {}),
        ...(cover ? { art: `/api/music/${id}/cover?${cover.sha256.slice(0, 8)}` } : {}),
      },
    ]),
  );
}
