/**
 * What is written inside a music file besides the music.
 *
 * Two jobs, and they pull opposite ways. The title and the picture are worth
 * showing to whoever chose the file. Everything else is worth getting rid of:
 * shops write the buyer's name and email address into the files they sell, and
 * a song sent to somebody should not carry that along.
 */
import { mp3Start, type MusicType } from "@/lib/gift/audio";

export interface Tags { title: string; artist: string; art: Blob | null }

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u32 = (b: Uint8Array, at: number) => b[at] * 2 ** 24 + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];
const PICTURES = ["image/jpeg", "image/png", "image/webp"];

/** For showing on this device only. Whatever cannot be read is left empty. */
export function readTags(b: Uint8Array, type: MusicType): Tags {
  const tags: Tags = { title: "", artist: "", art: null };
  try {
    if (type === "audio/mpeg") id3(b, tags);
    if (type === "audio/mp4") for (const box of within(b, 0, b.length, ["moov", "udta", "meta", "ilst"])) itunes(b, box, tags);
  } catch {
    // Written by who knows what. The song plays without it.
  }
  return tags;
}

function id3(b: Uint8Array, tags: Tags) {
  if (ascii(b, 0, 3) !== "ID3" || b[3] < 3) return;
  const end = Math.min(b.length, mp3Start(b));
  for (let at = 10; at + 10 < end; ) {
    const name = ascii(b, at, 4);
    if (!/^[A-Z0-9]{4}$/.test(name)) return;
    // Version 4 leaves a bit out of every byte of a length, and version 3 does not.
    const size = b[3] === 4 ? b[at + 4] * 2 ** 21 + b[at + 5] * 2 ** 14 + b[at + 6] * 128 + b[at + 7] : u32(b, at + 4);
    const body = b.subarray(at + 10, Math.min(end, at + 10 + size));
    if (name === "TIT2") tags.title = words(body);
    if (name === "TPE1") tags.artist = words(body);
    if (name === "APIC") {
      const mime = body.indexOf(0, 1);
      const kind = ascii(body, 1, mime - 1).replace("image/jpg", "image/jpeg");
      const wide = body[0] === 1 || body[0] === 2;
      let from = mime + 2;
      if (wide) {
        while (from + 1 < body.length && (body[from] || body[from + 1])) from += 2;
        from += 2;
      } else from = body.indexOf(0, from) + 1;
      if (mime > 0 && from > 0 && PICTURES.includes(kind)) tags.art = new Blob([body.slice(from)], { type: kind });
    }
    at += 10 + size;
  }
}

function words(body: Uint8Array): string {
  const kind = ["windows-1252", "utf-16", "utf-16be", "utf-8"][body[0]] ?? "utf-8";
  return new TextDecoder(kind).decode(body.subarray(1)).split("\0")[0].trim();
}

function itunes(b: Uint8Array, [from, to]: [number, number], tags: Tags) {
  for (const [name, at, end] of boxes(b, from, to)) {
    if (ascii(b, at + 4, 4) !== "data") continue;
    const body = b.subarray(at + 16, Math.min(end, at + u32(b, at)));
    if (name === "\xa9nam") tags.title = new TextDecoder().decode(body).trim();
    if (name === "\xa9ART") tags.artist = new TextDecoder().decode(body).trim();
    if (name === "covr") tags.art = new Blob([body.slice()], { type: u32(b, at + 8) === 14 ? "image/png" : "image/jpeg" });
  }
}

/** The boxes in this stretch of an MP4: name, where the inside begins, where it ends. */
function boxes(b: Uint8Array, from: number, to: number): [string, number, number][] {
  const out: [string, number, number][] = [];
  for (let at = from; at + 8 <= to; ) {
    const size = u32(b, at) || to - at;
    if (size < 8 || at + size > to) break;
    out.push([ascii(b, at + 4, 4), at + 8, at + size]);
    at += size;
  }
  return out;
}

function within(b: Uint8Array, from: number, to: number, [name, ...rest]: string[]): [number, number][] {
  return boxes(b, from, to)
    .filter((x) => x[0] === name)
    // `meta` says its version before what is in it.
    .flatMap(([, at, end]): [number, number][] => (rest.length ? within(b, name === "meta" ? at + 4 : at, end, rest) : [[at, end]]));
}

/**
 * The same sound with nothing written on it. Off the front and the back of an
 * MP3; inside an MP4 painted over and not cut out, because the sound is found
 * by how far into the file it is.
 */
export function withoutTags(b: Uint8Array, type: MusicType): Uint8Array<ArrayBuffer> {
  if (type === "audio/mpeg") {
    let end = b.length;
    if (end > 128 && ascii(b, end - 128, 3) === "TAG") end -= 128;
    if (end > 32 && ascii(b, end - 32, 8) === "APETAGEX") {
      const size = b[end - 20] + (b[end - 19] << 8) + (b[end - 18] << 16) + b[end - 17] * 2 ** 24 + 32;
      if (size < end) end -= size;
    }
    return b.slice(Math.min(end, mp3Start(b)), end);
  }
  const out = b.slice();
  if (type !== "audio/mp4") return out;
  const blank = (at: number, end: number) => {
    out.set([0x66, 0x72, 0x65, 0x65], at - 4); // "free": space with nothing in it
    out.fill(0, at, end);
  };
  const clean = (from: number, to: number) => {
    for (const [name, at, end] of boxes(out, from, to)) {
      if (name === "moov" || name === "trak" || name === "mdia" || name === "minf" || name === "stbl") clean(at, end);
      else if (name === "udta" || name === "meta" || name === "uuid") blank(at, end);
      // A shop's own box, beside the description of the sound: the buyer's name.
      else if (name === "stsd") {
        for (let i = at; i + 8 < end; i++) {
          if (ascii(out, i, 4) === "pinf" && u32(out, i - 4) >= 8 && i - 4 + u32(out, i - 4) <= end) blank(i + 4, i - 4 + u32(out, i - 4));
        }
      }
    }
  };
  clean(0, out.length);
  return out;
}
