/**
 * A song out of somebody's own files.
 *
 * Everything here happens on the device. The file is opened, looked at, played
 * and cut in memory. Nothing is sent until the gift is, and what is sent then
 * is the part that was chosen: a minute at the most, and never the file.
 */
import { mp3Cut, sniffMusic } from "@/lib/gift/audio";
import { CLIP, heightsOf, type Clip } from "./clip";
import { aacOf, wavOf } from "./make";
import { MUSIC } from "./song";
import { nameFrom, readTags } from "./tags";

/** The endings are there because phones often do not know the types. */
export const ACCEPT = "audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/webm,.wav,.mp3,.m4a,.aac,.ogg,.oga,.opus,.weba,.webm";

/** It is only opened here, so these are for the sake of the phone it is opened on. */
export const FILE = { bytes: 150 * 1024 * 1024, seconds: 12 * 60 } as const;
const RATE = 44_100;

export class SongError extends Error {}
const MB = 1024 * 1024;
const long = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** A file that has been opened. It holds all of the sound, so it is not kept longer than it is needed. */
export interface Opened {
  file: File;
  title: string;
  line: string;
  seconds: number;
  heights: string;
  /** That part of it, to be heard at once. */
  hear: (clip: Clip) => Blob;
  /** That part of it, made small enough to send. */
  keep: (clip: Clip) => Promise<Blob>;
}

/** AAC as it comes out of a radio: packets with nothing round them. */
const bareAac = (b: Uint8Array) => b.length > 7 && b[0] === 0xff && (b[1] & 0xf6) === 0xf0;

/** Throws a `SongError` that says what is wrong, in words for whoever chose it. */
export async function openFile(file: File): Promise<Opened> {
  if (file.size === 0) throw new SongError("That file is empty.");
  if (file.size > FILE.bytes) throw new SongError(`That file is ${Math.round(file.size / MB)} MB. It can be ${FILE.bytes / MB} MB at most.`);
  const raw = new Uint8Array(await file.arrayBuffer().catch(() => {
    throw new SongError("That file could not be opened. If it is kept online, download it first.");
  }));
  const heard = sniffMusic(raw);
  if (!heard && !bareAac(raw)) throw new SongError("That is not a song this page can read. Choose a WAV, MP3, M4A, AAC or OGG file.");
  // Asked before it is opened, where the file says: opening a very long one is what a phone could not do.
  if (heard?.seconds) fits(heard.seconds);
  const tags = heard ? readTags(raw, heard.type) : { title: "", artist: "" };
  // Opening takes the bytes away, and these are wanted once more below.
  const mp3 = heard?.type === "audio/mpeg" ? raw.slice() : null;

  let song: AudioBuffer;
  try {
    song = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(raw.buffer as ArrayBuffer);
  } catch {
    throw new SongError(
      heard?.type === "audio/ogg" || heard?.type === "audio/webm"
        ? "This browser cannot open that kind of file. An MP3 or M4A opens everywhere."
        : "That file is damaged, or not what its name says. This browser could not open it.",
    );
  }
  fits(song.duration);
  const sides = Array.from({ length: Math.min(2, song.numberOfChannels) }, (_, i) => song.getChannelData(i));
  const part = ({ start, length }: Clip) => sides.map((s) => s.subarray(Math.round(start * RATE), Math.round((start + length) * RATE)));
  return {
    file,
    title: tags.title.slice(0, MUSIC.title) || nameFrom(file.name, MUSIC.title),
    line: tags.artist.slice(0, MUSIC.title) || "From your device",
    seconds: song.duration,
    heights: heightsOf(sides),
    hear: (clip) => wavOf(part(clip), RATE),
    keep: async (clip) => {
      const small = await aacOf(part(clip), RATE);
      if (small && small.size <= MUSIC.bytes) return small;
      // Some browsers cannot write AAC. An MP3 can be cut as it is, and what is
      // left is sent as plain sound, on one side and a little less bright.
      const cut = mp3 && mp3Cut(mp3, clip.start, clip.length);
      if (cut && cut.length <= MUSIC.bytes && Math.abs((sniffMusic(cut)?.seconds ?? 0) - clip.length) < 0.2) return new Blob([cut], { type: "audio/mpeg" });
      // Less bright still for a long one, so that a whole minute is not too much to send.
      const rate = Math.min(32_000, Math.floor((MUSIC.bytes - 1024) / (2 * clip.length) / 1000) * 1000);
      const down = new OfflineAudioContext(1, Math.round(clip.length * rate), rate);
      const from = down.createBufferSource();
      from.buffer = song;
      from.connect(down.destination);
      from.start(0, clip.start, clip.length);
      return wavOf([(await down.startRendering()).getChannelData(0)], rate);
    },
  };
}

function fits(seconds: number) {
  if (seconds > FILE.seconds) throw new SongError(`That one is ${long(seconds)} long. A file can be ${FILE.seconds / 60} minutes at most.`);
  if (seconds < CLIP.least) throw new SongError("There is nothing to hear in that file.");
}
