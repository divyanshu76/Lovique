/**
 * The songs that can be looked through, and what may be done with each.
 *
 * Two kinds, and the difference is not a detail. The first three were written
 * for this site and belong to it. The other twenty are films' songs, listed by
 * name because people look for them by name. A name is all this is: there is no
 * recording of any of them here, no picture from a sleeve, and no address of
 * somebody else's stream. One of them can be played on the day that whoever
 * owns it has said so, and that is written down in `library.ts`, not here.
 *
 * Who sang what, and where that was read, is in `production/music/recordings.json`.
 */
export type Mood = "first" | "devotion" | "longing" | "timeless";
export const MOODS: Record<Mood, string> = {
  first: "New love",
  devotion: "Always yours",
  longing: "Missing you",
  timeless: "Timeless",
};

export type Motif = "moon" | "rain" | "petal" | "wave" | "sun" | "thread" | "star" | "lamp";

/** Drawn here for each song, in the site's own colours. Never a real sleeve. */
export interface Cover {
  motif: Motif;
  /** Ground, middle, and the thing itself. */
  hues: readonly [string, string, string];
  /** A picture instead, where there is one that may be shown. */
  art?: string;
}

export interface Entry {
  id: string;
  title: string;
  /** Null for the site's own. */
  film: string | null;
  by: string;
  moods: readonly Mood[];
  cover: Cover;
  /** The site's own recording. Absent, there is none, and none is claimed. */
  own?: { src: string; seconds: number };
}

const INK = "#39413a", ROSE = "#a85f52", DEEP = "#657166";
const SKY = "#99cdd8", MINT = "#daebe3", CREAM = "#fde8d3", SAKURA = "#f3c3b2", SAGE = "#cfd8c4";

const original = (id: string, title: string, seconds: number, moods: Mood[], cover: Cover): Entry => ({
  id, title, film: null, by: "LOVIQUE", moods, cover, own: { src: `/music/${id}.m4a`, seconds },
});
const song = (id: string, title: string, film: string, by: string, moods: Mood[], motif: Motif, ...hues: [string, string, string]): Entry => ({
  id, title, film, by, moods, cover: { motif, hues },
});

export const CATALOGUE: readonly Entry[] = [
  original("first-rain", "First Rain", 67.8, ["first"], { motif: "rain", hues: [SKY, MINT, INK] }),
  original("moonlight-folded", "Moonlight, Folded", 68.5, ["devotion", "timeless"], { motif: "moon", hues: [DEEP, SAGE, CREAM] }),
  original("the-long-way-to-you", "The Long Way to You", 68.6, ["longing"], { motif: "thread", hues: [SAKURA, CREAM, ROSE] }),

  song("tum-hi-ho", "Tum Hi Ho", "Aashiqui 2", "Arijit Singh", ["devotion", "longing"], "rain", DEEP, SKY, CREAM),
  song("raabta", "Raabta", "Agent Vinod", "Arijit Singh", ["first"], "thread", MINT, SKY, ROSE),
  song("kesariya", "Kesariya", "Brahmāstra", "Arijit Singh", ["devotion", "first"], "sun", SAKURA, CREAM, ROSE),
  song("shayad", "Shayad", "Love Aaj Kal", "Arijit Singh", ["first", "longing"], "petal", CREAM, SAKURA, DEEP),
  song("hawayein", "Hawayein", "Jab Harry Met Sejal", "Arijit Singh", ["devotion"], "wave", SKY, MINT, DEEP),
  song("apna-bana-le", "Apna Bana Le", "Bhediya", "Arijit Singh", ["first", "devotion"], "moon", INK, DEEP, SAKURA),
  song("ranjha", "Ranjha", "Shershaah", "Jasleen Royal, B Praak", ["devotion"], "lamp", ROSE, SAKURA, CREAM),
  song("tera-ban-jaunga", "Tera Ban Jaunga", "Kabir Singh", "Akhil Sachdeva, Tulsi Kumar", ["devotion"], "thread", SAGE, CREAM, ROSE),
  song("agar-tum-saath-ho", "Agar Tum Saath Ho", "Tamasha", "Alka Yagnik, Arijit Singh", ["longing"], "star", INK, DEEP, SKY),
  song("jeene-laga-hoon", "Jeene Laga Hoon", "Ramaiya Vastavaiya", "Atif Aslam, Shreya Ghoshal", ["first"], "sun", CREAM, MINT, ROSE),
  song("pehla-nasha", "Pehla Nasha", "Jo Jeeta Wohi Sikandar", "Udit Narayan, Sadhana Sargam", ["first", "timeless"], "petal", MINT, CREAM, ROSE),
  song("tujh-mein-rab-dikhta-hai", "Tujh Mein Rab Dikhta Hai", "Rab Ne Bana Di Jodi", "Roopkumar Rathod", ["devotion", "timeless"], "lamp", DEEP, SAGE, SAKURA),
  song("janam-janam", "Janam Janam", "Dilwale", "Arijit Singh, Antara Mitra", ["devotion"], "star", SKY, CREAM, ROSE),
  song("khairiyat", "Khairiyat", "Chhichhore", "Arijit Singh", ["longing"], "wave", SAGE, MINT, INK),
  song("kaise-hua", "Kaise Hua", "Kabir Singh", "Vishal Mishra", ["first"], "petal", SAKURA, MINT, INK),
  song("dil-diyan-gallan", "Dil Diyan Gallan", "Tiger Zinda Hai", "Atif Aslam", ["devotion", "first"], "moon", SKY, MINT, CREAM),
  song("o-maahi", "O Maahi", "Dunki", "Arijit Singh", ["devotion"], "sun", ROSE, SAKURA, CREAM),
  song("ve-maahi", "Ve Maahi", "Kesari", "Arijit Singh, Asees Kaur", ["devotion", "longing"], "lamp", CREAM, SAKURA, DEEP),
  song("mast-magan", "Mast Magan", "2 States", "Arijit Singh, Chinmayi", ["first", "devotion"], "wave", CREAM, SKY, ROSE),
  song("iktara", "Iktara", "Wake Up Sid", "Kavita Seth, Amitabh Bhattacharya", ["first", "timeless"], "thread", DEEP, SAKURA, CREAM),
];

export const entryOf = (id: unknown): Entry | null => CATALOGUE.find((e) => e.id === id) ?? null;

/** What a licence lets this site do with one of the films' songs. */
export interface Terms {
  /** As whoever owns it has them, which is a better word than ours. */
  title: string;
  film: string;
  by: string;
  seconds: number;
  sync: boolean;
  /** The only countries it may be heard in. Absent, it may be heard anywhere. */
  where?: readonly string[];
  /** Where its artwork is, if there is leave to show that. */
  art?: string;
}

/** A song as it was agreed on, where it was, and as it is listed here otherwise. */
export function asAgreed(entry: Entry, licensed: Readonly<Record<string, Terms>>): Entry {
  const terms = entry.film && Object.hasOwn(licensed, entry.id) ? licensed[entry.id] : null;
  if (!terms) return entry;
  const { title, film, by, art } = terms;
  return { ...entry, title, film, by, cover: art ? { ...entry.cover, art } : entry.cover };
}

/** Whether a song can be heard and kept in a video, and where it is if it can. */
export type Standing =
  | { can: "play"; whose: "ours" | "licensed"; src: string; seconds: number; sync: boolean }
  | { can: "nothing" };

export function standingOf(entry: Entry, licensed: Readonly<Record<string, Terms>>): Standing {
  if (entry.own) return { can: "play", whose: "ours", ...entry.own, sync: true };
  const terms = Object.hasOwn(licensed, entry.id) ? licensed[entry.id] : null;
  return terms
    ? { can: "play", whose: "licensed", src: `/api/music/${entry.id}`, seconds: terms.seconds, sync: terms.sync }
    : { can: "nothing" };
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Every word asked for is somewhere in the title, the film or the singers. */
export function matches(entry: Entry, asked: string): boolean {
  const said = plain(`${entry.title} ${entry.film ?? "lovique original"} ${entry.by}`);
  return plain(asked).split(/\s+/).every((w) => said.includes(w));
}
