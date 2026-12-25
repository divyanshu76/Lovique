/** A song that has been chosen, and what whoever is given it will hear. */
import { asAgreed, standingOf, type Cover, type Entry, type Terms } from "./catalogue";

export const MUSIC = {
  seconds: 90,
  /** The host refuses any request over 4.5 MB, and this shares one with the photograph. */
  bytes: 2.5 * 1024 * 1024,
  title: 80,
} as const;

/** What goes on the record's label and beside it. */
export interface Soundtrack {
  title: string;
  /** The film, or whoever made it. */
  line: string;
  src: string;
  seconds: number;
  cover: Cover;
}

export interface Song {
  from: "library" | "device";
  /** The catalogue's name for it, or for a file its address in this tab. */
  id: string;
  track: Soundtrack;
  /** Whether it may be put in a video. Never so for a file: owning a copy, or
      saying that you may share it, is not a licence to set pictures to it. */
  sync: boolean;
  blob?: Blob;
}

/** On a file that came without a picture, and on every file the recipient gets. */
export const PLAIN_COVER: Cover = { motif: "petal", hues: ["#f3c3b2", "#fde8d3", "#a85f52"] };

export const lineOf = (e: Entry) => (e.film ? `${e.film} \u00b7 ${e.by}` : "A LOVIQUE original");

/** A song from the catalogue, if it can be played. */
export function songOf(listed: Entry, licensed: Readonly<Record<string, Terms>>): Song | null {
  const standing = standingOf(listed, licensed);
  const entry = asAgreed(listed, licensed);
  if (standing.can !== "play") return null;
  return {
    from: "library",
    id: entry.id,
    sync: standing.sync,
    track: { title: entry.title, line: lineOf(entry), src: standing.src, seconds: standing.seconds, cover: entry.cover },
  };
}
