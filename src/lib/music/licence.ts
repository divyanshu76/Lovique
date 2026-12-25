/**
 * What has to be written down before one of the films' songs may be played.
 *
 * A film's song is two properties and often two owners: the recording, and the
 * words and tune under it. Leave for one is no leave for the other, so each is
 * written down by itself, and what the site may do is what all of them allow.
 * Nothing is assumed. A date, a place or a use that is not there is a no.
 *
 *   { "id": "kesariya", "title": "…", "film": "…", "singers": ["…"], "isrc": "…",
 *     "file": { "type": "audio/mp4", "seconds": 84, "bytes": 1350000, "sha256": "…" },
 *     "recording": { "holder": "…", "reference": "…", "allows": ["host", "stream", "commercial"] },
 *     "works": [{ "holder": "…", "reference": "…", "allows": ["host", "stream", "commercial"] }],
 *     "cover": { "type": "image/jpeg", "bytes": 90000, "sha256": "…",
 *                "holder": "…", "reference": "…", "allows": ["host", "show", "commercial"] },
 *     "where": ["IN"], "from": "2027-01-01", "until": "2028-01-01",
 *     "checked": { "by": "…", "on": "2026-12-30" } }
 *
 * Artwork is a third property. Without "cover" the song has the picture drawn
 * for it here. `npm run song` fills in sizes and fingerprints.
 *
 * It cannot tell whether any of it is so. It can only refuse what is not said.
 */
import { MUSIC_TYPES } from "@/lib/gift/audio";
import type { Terms } from "./catalogue";

/** Keep a copy; send it to whoever is listening; do so on a site that is a business. */
const TO_PLAY = ["host", "stream", "commercial"] as const;
/** Set pictures to it, and give out the video that comes of it. */
const TO_FILM = "sync";
/** The same for a picture, which is shown and not played. */
const TO_SHOW = ["host", "show", "commercial"] as const;

/** The host sends back 4.5 MB at the most, and a song goes in one piece. */
export const LARGEST = 4 * 1024 * 1024;
export const LARGEST_COVER = 300 * 1024;
export const COVER_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

/** A file, and how to know it for the one that was agreed on. */
export interface Kept { type: string; bytes: number; sha256: string }

export interface Licence extends Omit<Terms, "art"> {
  audio: Kept;
  cover: Kept | null;
  from: number;
  until: number;
}

const DAY = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?Z)?$/;

const thing = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
const said = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const day = (v: unknown) => (typeof v === "string" && DAY.test(v) ? Date.parse(v) : NaN);

/** The agreement for the song of that name, or everything that stands in its way. */
export function readLicence(id: string, raw: unknown): { licence: Licence; wrong: [] } | { licence: null; wrong: string[] } {
  const o = thing(raw);
  const wrong: string[] = [];
  const need = (so: boolean, else_: string) => void (so || wrong.push(else_));

  need(o.id === id, `id has to be "${id}"`);
  need(said(o.title), "title has to say what it is called");
  need(said(o.film), "film has to say which film it is from");
  const singers: unknown[] = Array.isArray(o.singers) ? o.singers : [];
  need(singers.length > 0 && singers.every(said), "singers has to be a list of who sings");

  const kept = (v: unknown, name: string, types: readonly string[], most: number): Kept => {
    const { type, bytes, sha256 } = thing(v);
    need(types.includes(String(type)), `${name}.type has to be one of ${types.join(", ")}`);
    need(typeof bytes === "number" && Number.isInteger(bytes) && bytes > 0 && bytes <= most, `${name}.bytes has to be its size, ${most} at the most`);
    need(typeof sha256 === "string" && /^[0-9a-f]{64}$/.test(sha256), `${name}.sha256 has to be its fingerprint`);
    return { type: String(type), bytes: Number(bytes), sha256: String(sha256) };
  };
  const audio = kept(o.file, "file", MUSIC_TYPES, LARGEST);
  const { seconds } = thing(o.file);
  need(typeof seconds === "number" && seconds > 0 && seconds < 3600, "file.seconds has to be how long it is");
  need(typeof o.isrc === "string" && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(o.isrc), "isrc has to be the code of the recording that was agreed on");

  const films: boolean[] = [];
  const grant = (v: unknown, name: string, uses: readonly string[], more: readonly string[] = []) => {
    const g = thing(v);
    const allows: unknown[] = Array.isArray(g.allows) ? g.allows : [];
    need(said(g.holder), `${name}.holder has to say who gave leave`);
    need(said(g.reference), `${name}.reference has to say which agreement`);
    for (const use of uses) need(allows.includes(use), `${name}.allows does not have "${use}"`);
    for (const use of allows) need([...uses, ...more].includes(String(use)), `${name}.allows has "${String(use)}", which means nothing here`);
    return allows;
  };
  const toPlay = (v: unknown, name: string) => films.push(grant(v, name, TO_PLAY, [TO_FILM]).includes(TO_FILM));
  toPlay(o.recording, "recording");
  const works: unknown[] = Array.isArray(o.works) ? o.works : [];
  need(works.length > 0, "works has to say who gave leave for the words and the tune");
  works.forEach((w, i) => toPlay(w, `works[${i}]`));

  let cover: Kept | null = null;
  if (o.cover !== undefined && o.cover !== null) {
    cover = kept(o.cover, "cover", COVER_TYPES, LARGEST_COVER);
    grant(o.cover, "cover", TO_SHOW);
  }

  const places: unknown[] = Array.isArray(o.where) ? o.where : [];
  const world = o.where === "world";
  need(world || (places.length > 0 && places.every((p) => typeof p === "string" && /^[A-Z]{2}$/.test(p))), 'where has to be "world", or a list of countries such as ["IN"]');

  const from = day(o.from);
  const until = o.until === "no end" ? Infinity : day(o.until);
  need(!Number.isNaN(from), "from has to be the first day, as 2027-01-01");
  need(!Number.isNaN(until), 'until has to be the day it stops, as 2028-01-01, or "no end"');
  need(!(until <= from), "until has to come after from");

  const checked = thing(o.checked);
  need(said(checked.by) && !Number.isNaN(day(checked.on)), "checked has to say who read the agreements, and on what day");

  if (wrong.length) return { licence: null, wrong };
  return {
    wrong: [],
    licence: {
      title: o.title as string, film: o.film as string, by: (singers as string[]).join(", "),
      audio, cover, from, until, seconds: seconds as number,
      // A video can be sent anywhere, so leave for some places is not enough for it.
      sync: world && films.every(Boolean),
      ...(world ? {} : { where: places as string[] }),
    },
  };
}
