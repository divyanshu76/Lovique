/**
 * The films' songs that somebody has given leave to play.
 *
 * None has, as this is written, and so none plays. The day one does, its
 * recording goes in the private bucket at `music/library/<id>`, and what was
 * agreed goes in `music/library.json`, under the same id. `licence.ts` says what
 * has to be in that. Nothing here has to be changed or deployed for it.
 *
 * A song is on the shelf while three things hold: the agreement says enough and
 * is in its time, it covers the country that is asking, and the file that was
 * agreed on is really there. Every one is asked again when the song is sent.
 *
 * Everything under `music/` is this site's to keep. The rule that empties the
 * bucket of ordinary gifts does not reach there.
 */
import "server-only";
import { createHash } from "node:crypto";
import { getObject, sizeOf, storageReady } from "@/lib/storage/r2";
import { entryOf, type Terms } from "./catalogue";
import { readLicence, type Licence } from "./licence";

const AGREED = "music/library.json";
const libraryKey = (id: string) => `music/library/${id}`;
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
export async function licences(place: string | null, now = Date.now()): Promise<Record<string, Licence>> {
  if (!storageReady()) return {};
  if (!last || Math.abs(now - last.at) > FRESH) last = { at: now, all: read().catch(() => ({})) };
  const here = (l: Licence) => !l.where || (place !== null && l.where.includes(place));
  return Object.fromEntries(Object.entries(await last.all).filter(([, l]) => l.from <= now && now < l.until && here(l)));
}

async function read(): Promise<Record<string, Licence>> {
  const bytes = await getObject(AGREED);
  const raw: unknown = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
  if (!raw || typeof raw !== "object") return {};
  const found = await Promise.all(
    Object.entries(raw).map(async ([id, said]) => {
      if (!entryOf(id)?.film) return [];
      const { licence, wrong } = readLicence(said);
      if (!licence) return off(id, `${wrong.length} things are missing or wrong`);
      const size = await sizeOf(libraryKey(id)).catch(() => null);
      if (size !== licence.bytes) return off(id, size === null ? "its file is not there" : "its file is another size");
      return [[id, licence] as const];
    }),
  );
  return Object.fromEntries(found.flat());
}

/** Said in the log, for whoever put it there and is waiting. Never what was agreed. */
function off(id: string, why: string): [] {
  console.error(`music: ${id} is not played, because ${why}`);
  return [];
}

/** The recording itself, if it may be played here and is the one that was agreed on. */
export async function licensedSound(id: string, place: string | null): Promise<{ bytes: Uint8Array; type: string } | null> {
  const all = await licences(place);
  const licence = Object.hasOwn(all, id) ? all[id] : null;
  const bytes = licence && (await getObject(libraryKey(id)));
  if (!licence || !bytes) return null;
  if (createHash("sha256").update(bytes).digest("hex") !== licence.sha256) {
    off(id, "its file is not the one that was agreed on");
    return null;
  }
  return { bytes, type: licence.type };
}

/** What the page may know: that it can be played, and never what was agreed. */
export async function openTerms(place: string | null): Promise<Record<string, Terms>> {
  return Object.fromEntries(
    Object.entries(await licences(place)).map(([id, { seconds, sync, where, cover }]) => [
      id, { seconds, sync, ...(where ? { where } : {}), ...(cover ? { cover } : {}) },
    ]),
  );
}
