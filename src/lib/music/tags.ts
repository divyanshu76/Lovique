/**
 * What is written inside a music file besides the music.
 *
 * Two jobs, and they pull opposite ways. The title and the singer are worth
 * showing to whoever chose the file. Everything else is worth getting rid of:
 * shops write the buyer's name and email address into the files they sell, and
 * a song sent to somebody should not carry that along.
 */
import { WEBM_INSIDE, ebml, mp3Runs, mp3Start, sniffMusic, wavParts, type MusicType } from "@/lib/gift/audio";

export interface Tags { title: string; artist: string }

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u32 = (b: Uint8Array, at: number) => b[at] * 2 ** 24 + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];

/** For showing on this device only. Whatever cannot be read is left empty. */
export function readTags(b: Uint8Array, type: MusicType): Tags {
  const tags: Tags = { title: "", artist: "" };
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
 * The same sound with nothing written on it, or null if that cannot be had.
 *
 * Every kind of file is gone through from the front, and what is not known to
 * be needed for the sound is left out or painted over: a list of what may stay,
 * because nobody has a list of everything that shops and programs write. Where
 * a file does not add up, the answer is no, and it is not sent. It cannot see
 * inside the sound itself.
 */
export function withoutTags(b: Uint8Array, type: MusicType): Uint8Array<ArrayBuffer> | null {
  const bare = { "audio/mpeg": bareMp3, "audio/mp4": bareMp4, "audio/ogg": bareOgg, "audio/webm": bareWebm, "audio/wav": bareWav }[type](b);
  return bare && sniffMusic(bare)?.type === type ? bare : null;
}

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The frames, and nothing from before, between or after them. */
const bareMp3 = (b: Uint8Array) => join(mp3Runs(b).map((r) => b.subarray(r.from, r.to)));

/** The plain sort only: the sound, and sixteen bytes that say how to read it. */
function bareWav(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const wav = wavParts(b);
  if (!wav || wav.kind !== 1 || wav.bits !== 16) return null;
  const words = (s: string) => new TextEncoder().encode(s);
  const size = (n: number) => new Uint8Array(new Uint32Array([n]).buffer);
  return join([words("RIFF"), size(36 + wav.data.length), words("WAVEfmt "), size(16), wav.format, words("data"), size(wav.data.length), wav.data]);
}

/* --- MP4 ------------------------------------------------------------------ */

const OPENED = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "mvex", "moof", "traf", "wave"]);
const NEEDED = new Set([
  "ftyp", "styp", "mdat", "sidx", "mvhd", "tkhd", "elst", "mdhd", "smhd", "stts", "stsc", "stsz", "stz2", "stco", "co64",
  "ctts", "stss", "sgpd", "sbgp", "sdtp", "mehd", "trex", "mfhd", "tfhd", "tfdt", "trun",
]);
/** What a decoder has to be told. These are short, and one that is not has something else in it. */
const SHORT: Record<string, number> = {
  dinf: 36, frma: 12, mp4a: 12, srat: 16, btrt: 20, dfLa: 50, alac: 64, esds: 128, chan: 256, dOps: 280, "\0\0\0\0": 8,
};

/** Painted over and not cut out, because the sound is found by how far into the file it is. */
function bareMp4(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const out = b.slice();
  let whole = out.length;
  const walk = (from: number, to: number, top = false): boolean => {
    for (let at = from; at < to; ) {
      if (to - at < 8) {
        out.fill(0, at, to);
        return true;
      }
      const name = ascii(out, at + 4, 4);
      const wide = u32(out, at) === 1;
      if (wide && at + 16 > to) return false;
      const body = at + (wide ? 16 : 8);
      let end = at + (wide ? u32(out, at + 8) * 2 ** 32 + u32(out, at + 12) : u32(out, at) || to - at);
      if (end < body) return false;
      if (end > to) {
        if (!top) return false;
        // A file cut short: the sound as far as it goes, and half of nothing else.
        if (name !== "mdat") {
          whole = at;
          return true;
        }
        end = to;
      }
      if (OPENED.has(name)) {
        if (!walk(body, end)) return false;
      } else if (name === "hdlr") {
        // Words or pictures that go along with the sound have a track of their own.
        if (end < body + 24 || !/^(soun|url |alis)$/.test(ascii(out, body + 8, 4))) return false;
        out.fill(0, body + 24, end);
      } else if (name === "stsd") {
        const old = out[body] === 0;
        for (let e = body + 8; e < end; ) {
          const size = u32(out, e);
          const version = (out[e + 16] << 8) + out[e + 17];
          const inside = e + 36 + (version === 1 && old ? 16 : version === 2 ? 36 : 0);
          if (size < 8 || e + size > end || inside > e + size || !walk(inside, e + size)) return false;
          e += size;
        }
      } else if (!NEEDED.has(name) && !(Object.hasOwn(SHORT, name) && end - at <= SHORT[name])) {
        out.set([0x66, 0x72, 0x65, 0x65], at + 4); // "free": space with nothing in it
        out.fill(0, body, end);
      }
      at = end;
    }
    return true;
  };
  return walk(0, out.length, true) ? out.slice(0, whole) : null;
}

/* --- Ogg, and what WebM has of it ------------------------------------------- */

/** A comment as long as it was, that says nothing. The spaces are where a program puts its own name. */
function hush(packet: Uint8Array, begins: string): boolean {
  const spare = packet.length - 16;
  if (spare < 0 || ascii(packet, 0, begins.length) !== begins) return false;
  const at = begins.length;
  new DataView(packet.buffer, packet.byteOffset).setUint32(at, spare, true);
  packet.fill(32, at + 4, at + 4 + spare);
  packet.fill(0, at + 4 + spare);
  if (begins === "\x03vorbis") packet[packet.length - 1] = 1;
  return true;
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i << 24;
  for (let k = 0; k < 8; k++) c = (c << 1) ^ (c < 0 ? 0x04c11db7 : 0);
  return c;
});

function bareOgg(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const pages: Uint8Array[] = [];
  const streams = new Map<number, { begins: string; said: Uint8Array[]; on: Set<Uint8Array>; done: boolean }>();
  for (let at = 0; at + 27 <= b.length && ascii(b, at, 4) === "OggS"; ) {
    const laces = b.subarray(at + 27, at + 27 + b[at + 26]);
    const inside = 27 + b[at + 26];
    const size = inside + laces.reduce((n, l) => n + l, 0);
    if (at + size > b.length) break;
    const page = b.slice(at, at + size);
    const serial = u32(page, 14);
    at += size;
    if (page[5] & 2) {
      const begins = ascii(page, inside, 7) === "\x01vorbis" ? "\x03vorbis" : ascii(page, inside, 8) === "OpusHead" ? "OpusTags" : "";
      // Anything travelling with the sound that is not sound stays at home.
      if (begins) streams.set(serial, { begins, said: [], on: new Set(), done: false });
      else streams.delete(serial);
    }
    const s = streams.get(serial);
    if (!s) continue;
    pages.push(page);
    if (page[5] & 2 || s.done) continue;
    s.on.add(page);
    let from = inside;
    for (const lace of laces) {
      s.said.push(page.subarray(from, from + lace));
      from += lace;
      if (lace < 255) {
        s.done = true;
        break;
      }
    }
    if (!s.done) continue;
    const packet = join(s.said);
    if (!hush(packet, s.begins)) return null;
    let put = 0;
    for (const piece of s.said) {
      piece.set(packet.subarray(put, put + piece.length));
      put += piece.length;
    }
    for (const p of s.on) {
      p.fill(0, 22, 26);
      const sum = p.reduce((c, v) => (c << 8) ^ CRC[((c >>> 24) ^ v) & 255], 0);
      new DataView(p.buffer).setUint32(22, sum >>> 0, true);
    }
  }
  return [...streams.values()].every((s) => s.done) ? join(pages) : null;
}

/* --- WebM ------------------------------------------------------------------ */

const STAYS = new Set([
  0x4286, 0x42f7, 0x42f2, 0x42f3, 0x4282, 0x4287, 0x4285, // what kind of file it is
  0xec, 0x114d9b74, 0x1c53bb6b, 0x2ad7b1, 0x4489, // where things are, and how long
  0xd7, 0x73c5, 0x83, 0xb9, 0x88, 0x55aa, 0x9c, 0x6de7, 0x23e383, 0x86, 0x56aa, 0x56bb, 0xe1, // the track
  0xe7, 0xa3, 0xa1, 0x9b, 0xab, 0xa7, 0xfb, 0x75a2, // the sound
]);

function bareWebm(b: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const out = b.slice();
  let whole = 0;
  for (let at = 0; at < out.length; whole = at) {
    const from = at;
    const box = ebml(out, at);
    if (!box) break;
    at = box.body;
    if (WEBM_INSIDE.has(box.id)) continue;
    const end = box.body + box.size;
    // Cut short, or no longer making sense. What follows is not sent.
    if (end > out.length) break;
    at = end;
    if (box.id === 0x4d80 || box.id === 0x5741) out.fill(32, box.body, end); // which program made it
    else if (box.id === 0xec) out.fill(0, box.body, end);
    else if (box.id === 0x63a2) {
      // What the decoder has to know. For Vorbis the comment is in the middle of it.
      if (ascii(out, box.body, 8) === "OpusHead") continue;
      let p = box.body + 1;
      const [first, second] = [0, 0].map(() => {
        let n = 0;
        while (out[p] === 255 && p < end) n += out[p++];
        return n + out[p++];
      });
      if (out[box.body] !== 2 || !(p + first + second <= end) || !hush(out.subarray(p + first, p + first + second), "\x03vorbis")) return null;
    } else if (!STAYS.has(box.id)) {
      // "Void": space with nothing in it.
      const size = end - from;
      out.fill(0, from, end);
      out[from] = 0xec;
      if (size < 129) out[from + 1] = 0x80 | (size - 2);
      else {
        out[from + 1] = 1;
        new DataView(out.buffer).setUint32(from + 5, size - 9);
      }
    }
  }
  return out.slice(0, whole);
}

/** What a video or a download says about itself, and not about the song. */
const LABEL = /[([{][^)\]}]*\b(official|lyrics?|lyrical|audio|video|hd|hq|4k|\d{2,3} ?kbps)\b[^)\]}]*[)\]}]/gi;

/** A song's name out of its file's name: no longer than there is room for, and never ending inside a word. */
export function nameFrom(file: string, most: number): string {
  const whole = file.replace(/\.[^.]{1,5}$/, "").replace(/_+/g, " ");
  const tidy = (t: string) => t.replace(/\s+/g, " ").replace(/^[\s\-–—|,]+|[\s\-–—|,]+$/g, "");
  const name = tidy(whole.replace(LABEL, " ")) || tidy(whole) || "Our song";
  if (name.length <= most) return name;
  const end = name.lastIndexOf(" ", most);
  return tidy(name.slice(0, end > most / 3 ? end : most));
}
