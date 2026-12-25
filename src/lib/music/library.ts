/**
 * The films' songs that somebody has given leave to play.
 *
 * None has, as this is written, and so none plays. The day one does, its
 * recording goes in the private bucket at `music/library/<id>`, and what was
 * agreed goes in `music/library.json` beside it:
 *
 *   { "kesariya": { "type": "audio/mpeg", "seconds": 84,
 *                   "holder": "who gave leave", "reference": "which agreement",
 *                   "until": "2028-01-01", "sync": false } }
 *
 * `sync` is leave to set pictures to it, which is a different right and has to
 * be given for the words and tune and for the recording both. An entry that
 * does not say who gave leave, or whose time is up, counts for nothing.
 *
 * Everything under `music/` is this site's to keep. The rule that empties the
 * bucket of ordinary gifts does not reach there.
 */
import "server-only";
import { getObject, storageReady } from "@/lib/storage/r2";
import { MUSIC_TYPES, type MusicType } from "@/lib/gift/audio";
import { entryOf, type Terms } from "./catalogue";

export interface Licence extends Terms { type: MusicType; until: number }

const AGREED = "music/library.json";
export const libraryKey = (id: string) => `music/library/${id}`;
/** A sleeve that may be shown is a file of the site's, never an address elsewhere. */
const SLEEVE = /^\/music\/covers\/[a-z0-9-]+\.(webp|jpg|png)$/;
const FRESH = 30_000;

let last: { at: number; all: Promise<Record<string, Licence>> } | null = null;

export async function licences(now = Date.now()): Promise<Record<string, Licence>> {
  if (!storageReady()) return {};
  if (!last || Math.abs(now - last.at) > FRESH) last = { at: now, all: read().catch(() => ({})) };
  const all = await last.all;
  return Object.fromEntries(Object.entries(all).filter(([, l]) => now < l.until));
}

async function read(): Promise<Record<string, Licence>> {
  const bytes = await getObject(AGREED);
  const raw: unknown = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null;
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([id, said]) => {
      const licence = entryOf(id)?.film ? readLicence(said) : null;
      return licence ? [[id, licence]] : [];
    }),
  );
}

export function readLicence(raw: unknown): Licence | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const type = MUSIC_TYPES.find((t) => t === o.type);
  const named = (v: unknown) => typeof v === "string" && v.trim() !== "";
  // Without an end is allowed. An end that cannot be read is not.
  const until = o.until === undefined ? Infinity : typeof o.until === "string" ? Date.parse(o.until) : NaN;
  if (!type || !named(o.holder) || !named(o.reference) || Number.isNaN(until)) return null;
  if (typeof o.seconds !== "number" || !(o.seconds > 0 && o.seconds < 3600)) return null;
  return {
    type, until, seconds: o.seconds, sync: o.sync === true,
    ...(typeof o.cover === "string" && SLEEVE.test(o.cover) ? { cover: o.cover } : {}),
  };
}

/** What the page may know: that it can be played, and never what was agreed. */
export async function openTerms(): Promise<Record<string, Terms>> {
  return Object.fromEntries(
    Object.entries(await licences()).map(([id, { seconds, sync, cover }]) => [id, { seconds, sync, ...(cover ? { cover } : {}) }]),
  );
}
