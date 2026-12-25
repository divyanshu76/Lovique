/**
 * What has to be written down before one of the eleven songs may be played.
 *
 * A song is two properties and often two owners: the recording, and the words
 * and tune under it. Leave for one is no leave for the other, so each is
 * written down by itself, and what the site may do is what all of them allow.
 * Nothing is assumed. A date, a place or a use that is not there is a no, and
 * so is a file that is there with nothing said about it.
 *
 * It also has to be said what the version is. Working on a song does not make it
 * one's own, so there are three kinds and they need different things:
 *
 *   "original"   written, played and recorded by whoever runs the site, with
 *                nothing of anybody else's in it. Only here may the recording and
 *                the words and tune be "own", and it may have no ISRC
 *   "remix"      made from somebody else's recording. The new recording may be
 *                "own", but every recording it was made from is in `sources`, and
 *                those and the words and tune need leave to be changed ("adapt")
 *   "published"  the recording as it came out
 *
 *   { "id": "khat", "title": "Khat", "artist": "Navjot Ahuja", "isrc": "…",
 *     "version": { "kind": "published" },
 *     "audio": { "key": "songs/khat/audio.mp3", "type": "audio/mpeg",
 *                "seconds": 294.9, "bytes": 5898240, "sha256": "…", "heights": "…" },
 *     "artwork": { "key": "songs/khat/cover.webp", "type": "image/webp", "bytes": 21000, "sha256": "…" },
 *     "recording": { "status": "licensed", "holder": "…", "reference": "…", "allows": ["host", "stream", "commercial"] },
 *     "composition": [{ "status": "licensed", "holder": "…", "reference": "…", "allows": ["host", "stream", "commercial"] }],
 *     "synchronization": { "status": "not licensed" },
 *     "territory": ["IN"], "from": "2027-01-01", "until": "2028-01-01",
 *     "upload": { "status": "uploaded", "on": "2026-12-30" },
 *     "verification": { "status": "verified", "by": "…", "on": "2026-12-30" } }
 *
 * The artwork is LOVIQUE's own and needs nobody's leave. It is kept beside the
 * song so that a folder has everything of one song in it, and the site shows
 * the copy that it was built with.
 *
 * It cannot tell whether any of it is so. It can only refuse what is not said.
 */
import type { Terms } from "./catalogue";
import { CLIP, isHeights } from "./clip";

/** Keep a copy; send it to whoever is listening; do so on a site that is a business. */
const TO_PLAY = ["host", "stream", "commercial"] as const;
/** Make another version of it. */
const TO_CHANGE = "adapt";
/** Set pictures to it, and give out the video that comes of it. */
const TO_FILM = "sync";

/** A whole song, at more than is needed. Only parts of it are ever sent anywhere. */
export const LARGEST = 16 * 1024 * 1024;

export const audioKey = (id: string) => `songs/${id}/audio.mp3`;
export const artworkKey = (id: string) => `songs/${id}/cover.webp`;
export const recordKey = (id: string) => `songs/${id}/song.json`;

export interface Licence extends Terms {
  bytes: number;
  sha256: string;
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
  need(said(o.artist), "artist has to say who it is by");
  const version = thing(o.version), { kind } = version;
  need(kind === "original" || kind === "remix" || kind === "published", 'version.kind has to be "original", "remix" or "published"');
  // What somebody made at home may never have been given one.
  const unnumbered = o.isrc === null && (kind === "original" || kind === "remix");
  need(unnumbered || (typeof o.isrc === "string" && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(o.isrc)), "isrc has to be the code of the recording that was agreed on");

  const { key, type, seconds, bytes, sha256, heights } = thing(o.audio);
  need(key === audioKey(id), `audio.key has to be "${audioKey(id)}"`);
  // Parts are cut from it as it is, and that can only be done to one of these.
  need(type === "audio/mpeg", "audio.type has to be audio/mpeg");
  need(typeof seconds === "number" && seconds >= CLIP.least && seconds < 3600, "audio.seconds has to be how long it is");
  need(typeof bytes === "number" && Number.isInteger(bytes) && bytes > 0 && bytes <= LARGEST, `audio.bytes has to be its size, ${LARGEST} at the most`);
  need(typeof sha256 === "string" && /^[0-9a-f]{64}$/.test(sha256), "audio.sha256 has to be its fingerprint");
  need(isHeights(heights), "audio.heights has to be there. `npm run song -- import` writes it");
  need(thing(o.artwork).key === artworkKey(id), `artwork.key has to be "${artworkKey(id)}"`);

  const films: boolean[] = [];
  const grant = (v: unknown, name: string, { own = false, change = false } = {}) => {
    const g = thing(v);
    const allows: unknown[] = Array.isArray(g.allows) ? g.allows : [];
    need(g.status === "licensed" || (own && g.status === "own"), `${name}.status has to be "licensed"${own ? ' or "own"' : ""}, and it is ${JSON.stringify(g.status ?? null)}`);
    need(said(g.holder), `${name}.holder has to say who gave leave`);
    need(said(g.reference), `${name}.reference has to say which agreement`);
    for (const use of TO_PLAY) need(allows.includes(use), `${name}.allows does not have "${use}"`);
    if (change) need(allows.includes(TO_CHANGE), `${name}.allows does not have "${TO_CHANGE}", and this is a remix`);
    for (const use of allows) need([...TO_PLAY, TO_CHANGE, TO_FILM].includes(use as never), `${name}.allows has "${String(use)}", which means nothing here`);
    films.push(allows.includes(TO_FILM));
  };
  const own = kind === "original", change = kind === "remix";
  grant(o.recording, "recording", { own: own || change });
  if (change) {
    const from: unknown[] = Array.isArray(version.sources) ? version.sources : [];
    need(from.length > 0, "version.sources has to have every recording that the remix was made from");
    from.forEach((s, i) => grant(s, `version.sources[${i}]`, { change }));
  }
  const works: unknown[] = Array.isArray(o.composition) ? o.composition : [];
  need(works.length > 0, "composition has to say who gave leave for the words and the tune");
  works.forEach((w, i) => grant(w, `composition[${i}]`, { own, change }));
  const sync = thing(o.synchronization).status;
  need(sync === "licensed" || sync === "not licensed", 'synchronization.status has to be "licensed" or "not licensed"');

  const places: unknown[] = Array.isArray(o.territory) ? o.territory : [];
  const world = o.territory === "world";
  need(world || (places.length > 0 && places.every((p) => typeof p === "string" && /^[A-Z]{2}$/.test(p))), 'territory has to be "world", or a list of countries such as ["IN"]');

  const from = day(o.from);
  const until = o.until === "no end" ? Infinity : day(o.until);
  need(!Number.isNaN(from), "from has to be the first day, as 2027-01-01");
  need(!Number.isNaN(until), 'until has to be the day it stops, as 2028-01-01, or "no end"');
  need(!(until <= from), "until has to come after from");

  const upload = thing(o.upload), checked = thing(o.verification);
  need(upload.status === "uploaded", 'upload.status has to be "uploaded". `npm run song -- check` says so in the copy that goes up last');
  need(checked.status === "verified" && said(checked.by) && !Number.isNaN(day(checked.on)), 'verification has to be "verified", and say who read the agreements and on what day');

  if (wrong.length) return { licence: null, wrong };
  return {
    wrong: [],
    licence: {
      seconds: seconds as number, heights: heights as string, bytes: bytes as number, sha256: sha256 as string, from, until,
      // A video can be sent anywhere, so leave for some places is not enough for it.
      sync: sync === "licensed" && world && films.every(Boolean),
      ...(world ? {} : { where: places as string[] }),
    },
  };
}
