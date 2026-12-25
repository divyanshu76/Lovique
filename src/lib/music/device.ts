/**
 * A song out of somebody's own files.
 *
 * Everything here happens on the device. The file is opened, looked at and
 * played from memory, and nothing is sent until the gift is.
 */
import { sniffMusic, type MusicType } from "@/lib/gift/audio";
import { MUSIC, PLAIN_COVER, type Song } from "./song";
import { readTags, withoutTags } from "./tags";

/** The endings are there because phones often do not know the types. */
export const ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/ogg,audio/webm,.mp3,.m4a,.ogg,.oga,.opus,.weba,.webm";
/** Not every phone plays these two, and the gift may be opened on one that does not. */
export const mayNotTravel = (type: string) => type === "audio/ogg" || type === "audio/webm";

export class SongError extends Error {}
const MB = 1024 * 1024;
const LARGEST = `${MUSIC.bytes / MB} MB`;

/** Throws a `SongError` that says what is wrong, in words for whoever chose it. */
export async function songFrom(file: File): Promise<Song> {
  if (file.size === 0) throw new SongError("That file is empty.");
  // Some of it may be a picture and not count, so this is only for the hopeless.
  if (file.size > MUSIC.bytes * 4) throw new SongError(`That file is ${(file.size / MB).toFixed(1)} MB. A song can be ${LARGEST} at most.`);
  const raw = new Uint8Array(await file.arrayBuffer().catch(() => {
    throw new SongError("That file could not be opened. If it is kept online, download it first.");
  }));
  const heard = sniffMusic(raw);
  if (!heard) throw new SongError("That is not a song this page can read. Choose an MP3, M4A, OGG or WebM audio file.");
  if (!new Audio().canPlayType(heard.type)) throw new SongError("This browser cannot play that kind of file. An MP3 or M4A plays everywhere.");
  if (heard.seconds && heard.seconds > MUSIC.seconds + 1) throw tooLong(heard.seconds);

  const bytes = withoutTags(raw, heard.type);
  if (!bytes) throw new SongError("That file has something in it besides music that we could not take out. Save it again as an MP3, or choose another.");
  if (bytes.length > MUSIC.bytes) throw new SongError(`That song is ${(bytes.length / MB).toFixed(1)} MB. It can be ${LARGEST} at most.`);
  const blob = new Blob([bytes], { type: heard.type });
  const seconds = await lengthOf(blob, heard.type, heard.seconds);
  if (seconds > MUSIC.seconds + 1) throw tooLong(seconds);

  const tags = readTags(raw, heard.type);
  const named = file.name.replace(/\.[^.]{1,5}$/, "").replace(/[_]+/g, " ").trim();
  const src = URL.createObjectURL(blob);
  return {
    from: "device",
    id: src,
    blob,
    sync: false,
    track: {
      title: (tags.title || named || "Our song").slice(0, MUSIC.title),
      line: tags.artist.slice(0, MUSIC.title) || "From your device",
      src,
      seconds: Math.min(MUSIC.seconds, seconds),
      cover: tags.art ? { ...PLAIN_COVER, art: URL.createObjectURL(tags.art) } : PLAIN_COVER,
    },
  };
}

const tooLong = (s: number) =>
  new SongError(`That one is ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")} long. A song can be ${MUSIC.seconds} seconds at most, so choose a shorter cut of it.`);

/** Played far enough to know that it plays, without a sound being made. */
async function lengthOf(blob: Blob, type: MusicType, said: number | null): Promise<number> {
  const broken = new SongError("That file is damaged, or not what its name says. This browser could not play it.");
  const url = URL.createObjectURL(blob);
  const audio = new Audio();
  try {
    audio.preload = "metadata";
    await new Promise<void>((done, fail) => {
      const limit = setTimeout(() => fail(broken), 10_000);
      audio.onloadedmetadata = () => (clearTimeout(limit), done());
      audio.onerror = () => (clearTimeout(limit), fail(broken));
      audio.src = url;
    });
    let real = Number.isFinite(audio.duration) ? audio.duration : 0;
    // A good beginning says nothing about the rest. Decoding all of it does,
    // though not every browser that plays the last two can also do this.
    if (typeof OfflineAudioContext !== "undefined") {
      try {
        real = (await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(await blob.arrayBuffer())).duration;
      } catch {
        if (!mayNotTravel(type)) throw broken;
      }
    }
    const seconds = Math.max(real, said ?? 0);
    if (!(seconds > 0.2)) throw broken;
    return seconds;
  } finally {
    audio.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

/** Lets go of a file's song. One from the library has nothing to let go of. */
export function letGo(song: Song | null) {
  if (song?.from !== "device") return;
  URL.revokeObjectURL(song.track.src);
  if (song.track.cover.art) URL.revokeObjectURL(song.track.cover.art);
}
