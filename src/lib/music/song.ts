/** A song that has been chosen, and what whoever is given it will hear. */
import type { Cover, Provider } from "./catalogue";
import { CLIP, type Clip, type Part } from "./clip";

export const MUSIC = {
  /** What is sent is the part that was chosen, and a recorder's last breath. */
  seconds: CLIP.most,
  /** The host refuses any request over 4.5 MB, and this shares one with the photograph. */
  bytes: 2.5 * 1024 * 1024,
  title: 80,
} as const;

/** What goes on the record's label and beside it. */
export interface Soundtrack {
  title: string;
  /** Who sings it, or who chose it. */
  line: string;
  /** The part that was chosen and nothing else, so that it begins and ends where it should. */
  src: string;
  /** 0 for one that Spotify plays, until it does. */
  seconds: number;
  cover: Cover;
  /** What Spotify calls it, for one that Spotify plays. */
  spotify?: string;
  /** Which part of it Spotify is to play. Without one, it is as much as Spotify plays. */
  part?: Part | null;
}

export interface Song {
  from: Provider | "device";
  /** The catalogue's name for it, or the file's own. */
  id: string;
  track: Soundtrack;
  /** Which part. Nothing long, for one that Spotify plays: `track.part` has it. */
  clip: Clip;
  /** Whether it may be put in a video. Never so for a file: owning a copy, or
      saying that you may share it, is not a licence to set pictures to it. */
  sync: boolean;
  /** What will be sent. */
  blob?: Blob;
  /** What it was cut from, for choosing another part. It stays on this device. */
  file?: File;
}

/** On a song from somebody's own device. */
export const PLAIN_COVER: Cover = { art: "/covers/yours.webp" };

/**
 * Three pieces of LOVIQUE's own that could be chosen before there were the
 * eleven. Nobody can choose one now. A gift may have been sealed with one, for
 * as long as a gift can be, and it plays what it was sealed with.
 */
export const BEFORE: Readonly<Record<string, Omit<Soundtrack, "cover" | "line">>> = {
  "first-rain": { title: "First Rain", src: "/music/first-rain.m4a", seconds: 67.8 },
  "moonlight-folded": { title: "Moonlight, Folded", src: "/music/moonlight-folded.m4a", seconds: 68.5 },
  "the-long-way-to-you": { title: "The Long Way to You", src: "/music/the-long-way-to-you.m4a", seconds: 68.6 },
};
/** How long a file sent in those days could be. */
export const LONGEST_BEFORE = 90;
