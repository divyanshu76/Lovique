/**
 * What has to be written down before one of the films' songs may be played.
 *
 * A film's song is two properties and often two owners: the recording, and the
 * words and tune under it. Leave for one is no leave for the other, so each is
 * written down by itself, and what the site may do is what all of them allow.
 * Nothing is assumed. A date, a place or a use that is not there is a no.
 *
 *   { "isrc": "…",
 *     "file": { "type": "audio/mp4", "seconds": 84, "bytes": 1350000, "sha256": "…" },
 *     "recording": { "holder": "…", "reference": "…", "allows": ["host", "stream", "commercial"] },
 *     "works": [{ "holder": "…", "reference": "…", "allows": ["host", "stream", "commercial"] }],
 *     "where": ["IN"], "from": "2027-01-01", "until": "2028-01-01",
 *     "checked": { "by": "…", "on": "2026-12-30" } }
 *
 * It cannot tell whether any of it is so. It can only refuse what is not said.
 */
import { MUSIC_TYPES, type MusicType } from "@/lib/gift/audio";
import type { Terms } from "./catalogue";

/** Keep a copy; send it to whoever is listening; do so on a site that is a business. */
const TO_PLAY = ["host", "stream", "commercial"] as const;
/** Set pictures to it, and give out the video that comes of it. */
const TO_FILM = "sync";
export const USES: readonly string[] = [...TO_PLAY, TO_FILM];

/** The host sends back 4.5 MB at the most, and a song goes in one piece. */
export const LARGEST = 4 * 1024 * 1024;

export interface Licence extends Terms {
  type: MusicType;
  bytes: number;
  sha256: string;
  from: number;
  until: number;
}

/** A sleeve that may be shown is a file of the site's, never an address elsewhere. */
const SLEEVE = /^\/music\/covers\/[a-z0-9-]+\.(webp|jpg|png)$/;
const DAY = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?Z)?$/;

const thing = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
const said = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const day = (v: unknown) => (typeof v === "string" && DAY.test(v) ? Date.parse(v) : NaN);

/** The agreement, or everything that stands in its way. */
export function readLicence(raw: unknown): { licence: Licence; wrong: [] } | { licence: null; wrong: string[] } {
  const o = thing(raw);
  const wrong: string[] = [];
  const need = (so: boolean, else_: string) => void (so || wrong.push(else_));

  const file = thing(o.file);
  const type = MUSIC_TYPES.find((t) => t === file.type);
  const { seconds, bytes, sha256 } = file;
  need(type !== undefined, `file.type has to be one of ${MUSIC_TYPES.join(", ")}`);
  need(typeof seconds === "number" && seconds > 0 && seconds < 3600, "file.seconds has to be how long it is");
  need(typeof bytes === "number" && Number.isInteger(bytes) && bytes > 0 && bytes <= LARGEST, `file.bytes has to be its size, ${LARGEST} at the most`);
  need(typeof sha256 === "string" && /^[0-9a-f]{64}$/.test(sha256), "file.sha256 has to be its fingerprint");
  need(typeof o.isrc === "string" && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(o.isrc), "isrc has to be the code of the recording that was agreed on");

  const films: boolean[] = [];
  const grant = (v: unknown, name: string) => {
    const g = thing(v);
    const allows: unknown[] = Array.isArray(g.allows) ? g.allows : [];
    need(said(g.holder), `${name}.holder has to say who gave leave`);
    need(said(g.reference), `${name}.reference has to say which agreement`);
    for (const use of TO_PLAY) need(allows.includes(use), `${name}.allows does not have "${use}"`);
    for (const use of allows) need(USES.includes(String(use)), `${name}.allows has "${String(use)}", which means nothing here`);
    films.push(allows.includes(TO_FILM));
  };
  grant(o.recording, "recording");
  const works: unknown[] = Array.isArray(o.works) ? o.works : [];
  need(works.length > 0, "works has to say who gave leave for the words and the tune");
  works.forEach((w, i) => grant(w, `works[${i}]`));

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

  if (wrong.length || !type) return { licence: null, wrong };
  return {
    wrong: [],
    licence: {
      type, from, until,
      seconds: seconds as number, bytes: bytes as number, sha256: sha256 as string,
      // A video can be sent anywhere, so leave for some places is not enough for it.
      sync: world && films.every(Boolean),
      ...(world ? {} : { where: places as string[] }),
      ...(typeof o.cover === "string" && SLEEVE.test(o.cover) ? { cover: o.cover } : {}),
    },
  };
}
