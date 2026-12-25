/**
 * The eleven songs that can be looked through, and what may be done with each.
 *
 * They are here by name. A name is all this is: it is not leave to play one,
 * and nothing in this file can make one play. That takes a recording in the
 * private library with an agreement beside it, and `library.ts` asks for both
 * every time. What is known about each, and how far its rights have got, is in
 * `production/music/songs/`.
 *
 * The pictures are LOVIQUE's own, made for this from each song's name and mood
 * by `production/music/covers`. None is taken from, or made to look like, a
 * sleeve, a film or anybody's face.
 */
import type { Clip } from "./clip";

export type Mood = "first" | "devotion" | "longing";
export const MOODS: Record<Mood, string> = {
  first: "New love",
  devotion: "Always yours",
  longing: "Missing you",
};

/** A square picture, whose middle also makes the label of a record. */
export interface Cover { art: string }

export interface Entry {
  id: string;
  title: string;
  by: string;
  moods: readonly Mood[];
  cover: Cover;
}

const song = (id: string, title: string, by: string, ...moods: Mood[]): Entry => ({ id, title, by, moods, cover: { art: `/covers/${id}.webp` } });

export const CATALOGUE: readonly Entry[] = [
  song("dilruba-dilnasheen", "Dilruba Dilnasheen", "Rito Riba", "first", "devotion"),
  song("barsaat", "Barsaat", "Banjaare", "longing"),
  song("alfaaz", "Alfaaz", "Hamza Malik, Zain Zohaib", "longing", "devotion"),
  song("arz-kiya-hai", "Arz Kiya Hai", "Anuv Jain", "first", "devotion"),
  song("bairan", "Bairan", "Banjaare", "longing"),
  song("gehra-hua", "Gehra Hua", "Arijit Singh", "first", "devotion"),
  song("khat", "Khat", "Navjot Ahuja", "longing"),
  song("jo-tum-mere-ho", "Jo Tum Mere Ho", "Anuv Jain", "devotion"),
  song("guzarish", "Guzarish", "Satinder Sartaaj", "devotion"),
  song("tu-mil-jaaye", "Tu Mil Jaaye", "Arijit Singh, Sachin-Jigar", "first", "longing"),
  song("kalyani", "KALYANI (with Shreya Ghoshal)", "ARJN", "first"),
];

export const entryOf = (id: unknown): Entry | null => CATALOGUE.find((e) => e.id === id) ?? null;

/** What a licence lets this site do with one of them, and what is needed to choose a part of it. */
export interface Terms {
  seconds: number;
  /** How loud it is all the way along. See `clip.ts`. */
  heights: string;
  /** Whether it may be put in a video. */
  sync: boolean;
  /** The only countries it may be heard in. Absent, it may be heard anywhere. */
  where?: readonly string[];
}
export type Licensed = Readonly<Record<string, Terms>>;

/** What there is leave to do with a song. Null where there is none to play it. */
export const termsOf = (entry: Entry, licensed: Licensed): Terms | null => (Object.hasOwn(licensed, entry.id) ? licensed[entry.id] : null);

/** One part of a song in the library. There is no address for the whole of one. */
export const partOf = (id: string, { start, length }: Clip) => `/api/music/${id}?start=${start}&length=${length}`;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Every word asked for is somewhere in the title or the names. */
export function matches(entry: Entry, asked: string): boolean {
  const said = plain(`${entry.title} ${entry.by}`);
  return plain(asked).split(/\s+/).every((w) => said.includes(w));
}
