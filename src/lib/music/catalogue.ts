/**
 * The eleven songs that can be looked through, and what may be done with each.
 *
 * There are two ways for one to be heard, and a song may have both.
 *
 *   library   LOVIQUE plays it, from a recording of its own. A name here is not
 *             leave to do that. It takes a file in the private library with an
 *             agreement beside it, and `library.ts` asks for both every time.
 *             What is known of the rights is in `production/music/songs/`.
 *   spotify   Spotify plays it, on Spotify's card. It pays whoever the song
 *             belongs to, and no copy of it is made, kept or sent by us.
 *
 * What is written here for Spotify is the released song and no other: not a
 * cover, not a slowed one. `npm run songs:check` asks whether each is there.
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
  /** What Spotify calls it. */
  spotify?: string;
}

/** Who plays it, and the one to be offered first is first. Kept with the gift. */
export const PROVIDERS = ["library", "spotify"] as const;
export type Provider = (typeof PROVIDERS)[number];

const song = (id: string, title: string, by: string, spotify: string, ...moods: Mood[]): Entry => ({ id, title, by, spotify, moods, cover: { art: `/covers/${id}.webp` } });

export const CATALOGUE: readonly Entry[] = [
  song("dilruba-dilnasheen", "Dilruba Dilnasheen", "Rito Riba", "3ZhV3K4tmdYofyLKPS5KqF", "first", "devotion"),
  song("barsaat", "Barsaat", "Banjaare", "0DpUQ3mpAGy3bYsEKVy6t5", "longing"),
  song("alfaaz", "Alfaaz", "Hamza Malik, Zain Zohaib", "0tW2gwaRzFQQrgr2UCO56G", "longing", "devotion"),
  song("arz-kiya-hai", "Arz Kiya Hai", "Anuv Jain", "1bMkimTb47umgNP6xCi4A1", "first", "devotion"),
  song("bairan", "Bairan", "Banjaare", "0RsH8g8DxdYZgdGcod5I36", "longing"),
  song("gehra-hua", "Gehra Hua", "Arijit Singh", "0Y6YW1552df031DjV8qBHv", "first", "devotion"),
  song("khat", "Khat", "Navjot Ahuja", "3gixnmepHSsyAuho34rprN", "longing"),
  song("jo-tum-mere-ho", "Jo Tum Mere Ho", "Anuv Jain", "0eCajpR75pDW0r64U6hP2x", "devotion"),
  song("guzarish", "Guzarish", "Satinder Sartaaj", "45Gi7lLR8VI4hFyPeJpxH3", "devotion"),
  song("tu-mil-jaaye", "Tu Mil Jaaye", "Arijit Singh, Sachin-Jigar", "2g20aO38HBLIpg6NbCrjE3", "first", "longing"),
  song("kalyani", "KALYANI (with Shreya Ghoshal)", "ARJN", "2y8mkajKikV5S1PRCMQ5WL", "first"),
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

export const providersOf = (entry: Entry, licensed: Licensed): Provider[] =>
  PROVIDERS.filter((p) => (p === "library" ? termsOf(entry, licensed) : entry.spotify));

/** One part of a song in the library. There is no address for the whole of one. */
export const partOf = (id: string, { start, length }: Clip) => `/api/music/${id}?start=${start}&length=${length}`;

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Every word asked for is somewhere in the title or the names. */
export function matches(entry: Entry, asked: string): boolean {
  const said = plain(`${entry.title} ${entry.by}`);
  return plain(asked).split(/\s+/).every((w) => said.includes(w));
}
