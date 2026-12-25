/**
 * What a recording actually is, read from the recording.
 *
 * The same rule as for photographs: a Content-Type is only what the sender
 * says. Three containers are taken, because those are the three that browsers
 * record into, and each is opened far enough to see that there is a sound in
 * it, that there is no picture in it, and how long it goes on.
 *
 * It is not a decoder. A file built to lie about its own length can, and what
 * holds then is the limit on its size. What it may not do is have us count to
 * a number of its choosing: every loop here is held to bytes that are there,
 * and no byte is gone over again for each box that claims it.
 */
export type AudioType = "audio/mp4" | "audio/webm" | "audio/ogg";
export const AUDIO_TYPES: readonly AudioType[] = ["audio/mp4", "audio/webm", "audio/ogg"];

/** A song is most often an MP3, which no browser records. A part cut from one
    comes as a WAV from a browser that cannot make it smaller. */
export type MusicType = AudioType | "audio/mpeg" | "audio/wav";
export const MUSIC_TYPES: readonly MusicType[] = [...AUDIO_TYPES, "audio/mpeg", "audio/wav"];

export interface Heard<T extends MusicType = AudioType> {
  type: T;
  /** Null where the file does not say, which a file cut short may not. */
  seconds: number | null;
}

export function sniffAudio(bytes: Uint8Array): Heard | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (ascii(bytes, 4, 4) === "ftyp") return mp4(view, bytes);
    if (bytes.length > 4 && view.getUint32(0) === 0x1a45dfa3) return webm(view, bytes);
    if (ascii(bytes, 0, 4) === "OggS") return ogg(view, bytes);
  } catch {
    // Ran off the end of it: it is not what it began as.
  }
  return null;
}

export function sniffMusic(bytes: Uint8Array): Heard<MusicType> | null {
  const wav = wavParts(bytes);
  if (wav) return { type: "audio/wav", seconds: sane(wav.data.length / wav.each) };
  return sniffAudio(bytes) ?? mp3(bytes);
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const sane = (s: number) => (Number.isFinite(s) && s > 0 ? s : null);

/** Opus or Vorbis in Ogg. The last page is stamped with how many samples came before it. */
function ogg(view: DataView, b: Uint8Array): Heard | null {
  const body = 27 + b[26];
  const vorbis = ascii(b, body, 7) === "\x01vorbis";
  if (!vorbis && ascii(b, body, 8) !== "OpusHead") return null;
  const skip = vorbis ? 0 : view.getUint16(body + 10, true);
  const rate = vorbis ? view.getUint32(body + 12, true) : 48_000;
  let last = 0;
  for (let i = b.length - 27; i > 0; i--) {
    if (b[i] === 0x4f && ascii(b, i, 4) === "OggS") {
      last = Number(view.getBigInt64(i + 6, true));
      break;
    }
  }
  return { type: "audio/ogg", seconds: sane((last - skip) / rate) };
}

const number = (b: Uint8Array, at: number, n: number) => {
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + b[at + i];
  return v;
};

/** The boxes that are stepped into. */
export const WEBM_INSIDE = new Set([0x1a45dfa3, 0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0]);

/** What the box that begins here is, and where its inside begins. Null if none does. */
export function ebml(b: Uint8Array, at: number): { id: number; body: number; size: number } | null {
  const idLength = Math.clz32(b[at]) - 23;
  if (idLength > 4) return null;
  const from = at + idLength;
  const sizeLength = Math.clz32(b[from]) - 23;
  if (sizeLength > 8) return null;
  // The mark goes before the sum: with it on, eight bytes are more than a
  // number can hold exactly, and the answer comes out a few bytes wrong.
  const size = (b[from] & (0xff >> sizeLength)) * 256 ** (sizeLength - 1) + number(b, from + 1, sizeLength - 1);
  return { id: number(b, at, idLength), body: from + sizeLength, size };
}

/**
 * WebM is boxes in boxes, and a recording made live does not know how long its
 * own boxes are. So they are not nested here: the outer ones are stepped into,
 * the rest are stepped over, and the times are picked up on the way past.
 */
function webm(view: DataView, b: Uint8Array): Heard | null {
  let at = 0;
  let scale = 1_000_000;
  let cluster = 0;
  let last = 0;
  let sound = false;
  while (at < b.length - 1) {
    const box = ebml(b, at);
    if (!box) break;
    const { id, size } = box;
    at = box.body;
    if (WEBM_INSIDE.has(id)) continue;
    if (id === 0x4282 && !/^webm/.test(ascii(b, at, size))) return null;
    if (id === 0x83) {
      if (b[at] !== 2) return null;
      sound = true;
    }
    // No number in one of these is longer, and one that says so is not a number.
    if ((id === 0x2ad7b1 || id === 0xe7) && (size > 8 || at + size > b.length)) return null;
    if (id === 0x2ad7b1) scale = number(b, at, size);
    if (id === 0xe7) cluster = number(b, at, size);
    if (id === 0xa3 || id === 0xa1) last = Math.max(last, cluster + view.getInt16(at + 1));
    at += size;
  }
  return sound ? { type: "audio/webm", seconds: sane((last * scale) / 1e9) } : null;
}

/** MP4, whole or in the fragments that a live recording comes in. */
function mp4(view: DataView, b: Uint8Array): Heard | null {
  const found = { scale: 0, length: 0, end: 0, sound: false, picture: false, base: 0, each: 0 };
  const walk = (from: number, to: number, depth: number) => {
    for (let at = from; at + 8 <= to; ) {
      let size = view.getUint32(at);
      const kind = ascii(b, at + 4, 4);
      let body = at + 8;
      if (size === 1) {
        size = Number(view.getBigUint64(at + 8));
        body += 8;
      }
      if (size === 0) size = to - at;
      if (size < 8) return;
      const long = b[body] === 1;
      if (/^(moov|trak|mdia|moof|traf)$/.test(kind) && depth < 6) walk(body, Math.min(to, at + size), depth + 1);
      else if (kind === "hdlr") {
        const what = ascii(b, body + 8, 4);
        if (what === "soun") found.sound = true;
        if (what === "vide") found.picture = true;
      } else if (kind === "mdhd") {
        found.scale = view.getUint32(body + (long ? 20 : 12));
        found.length = long ? Number(view.getBigUint64(body + 24)) : view.getUint32(body + 16);
      } else if (kind === "tfhd") {
        const flags = view.getUint32(body) & 0xffffff;
        const skip = (flags & 1 ? 8 : 0) + (flags & 2 ? 4 : 0);
        found.each = flags & 8 ? view.getUint32(body + 8 + skip) : 0;
      } else if (kind === "tfdt") {
        found.base = long ? Number(view.getBigUint64(body + 4)) : view.getUint32(body + 4);
        found.end = Math.max(found.end, found.base);
      } else if (kind === "trun") {
        const flags = view.getUint32(body) & 0xffffff;
        const samples = view.getUint32(body + 4);
        const step = [0x100, 0x200, 0x400, 0x800].reduce((n, f) => n + (flags & f ? 4 : 0), 0);
        let p = body + 8 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
        // Within its own box, or many boxes could each have the whole file read.
        if (p + samples * step > Math.min(to, at + size)) throw new RangeError("trun");
        let sum = 0;
        if (flags & 0x100) for (let i = 0; i < samples; i++, p += step) sum += view.getUint32(p);
        else sum = samples * found.each;
        found.base += sum;
        found.end = Math.max(found.end, found.base);
      }
      at += size;
    }
  };
  walk(0, b.length, 0);
  if (!found.sound || found.picture) return null;
  // 0xffffffff is how "not known" is written.
  const whole = found.length === 0xffffffff ? 0 : found.length;
  return { type: "audio/mp4", seconds: found.scale ? sane(Math.max(whole, found.end) / found.scale) : null };
}

const RATES = [44_100, 48_000, 32_000];
const KBPS = [
  [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];

/** The frame that begins here, or null if none does. Layer III only. */
function frame(b: Uint8Array, at: number): { size: number; seconds: number } | null {
  if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1] & 0xe6) !== 0xe2) return null;
  const version = (b[at + 1] >> 3) & 3; // 3 is MPEG-1, 2 is MPEG-2, 0 is 2.5, and 1 is nothing
  const kbps = KBPS[version === 3 ? 0 : 1][(b[at + 2] >> 4) - 1];
  const rate = RATES[(b[at + 2] >> 2) & 3] / (version === 3 ? 1 : version === 2 ? 2 : 4);
  if (version === 1 || !kbps || !rate) return null;
  const samples = version === 3 ? 1152 : 576;
  return { size: Math.floor((samples / 8) * 1000 * kbps / rate) + ((b[at + 2] >> 1) & 1), seconds: samples / rate };
}

/** Where the sound begins in an MP3, past whatever is written about it. */
export const mp3Start = (b: Uint8Array) =>
  ascii(b, 0, 3) === "ID3" ? 10 + ((b[6] & 127) * 2 ** 21 + (b[7] & 127) * 2 ** 14 + (b[8] & 127) * 128 + (b[9] & 127)) + (b[5] & 16 ? 10 : 0) : 0;

/**
 * An MP3 has no box around it and nowhere that says how long it is. It is one
 * short frame after another, so they are counted. The first of a stretch has to
 * be followed by two more where it says they will be, or any noise would do.
 *
 * These stretches are the song. What `tags.ts` keeps is these and nothing else,
 * so there is no second opinion about what is sound and what was written there.
 */
export function mp3Runs(b: Uint8Array): { from: number; to: number; seconds: number }[] {
  const runs: { from: number; to: number; seconds: number }[] = [];
  const real = (from: number) => {
    for (let n = 0, i = from; n < 3; n++) {
      const f = frame(b, i);
      if (!f) return false;
      i += f.size;
    }
    return true;
  };
  let at = mp3Start(b);
  const most = at + 8192;
  while (at < b.length && (runs.length > 0 || at < most)) {
    if (!real(at)) {
      at++;
      continue;
    }
    const run = { from: at, to: at, seconds: 0 };
    let last = { size: 0, seconds: 0 };
    for (let f = frame(b, at); f && at + f.size <= b.length; f = frame(b, at)) {
      last = f;
      at += f.size;
      run.seconds += f.seconds;
    }
    run.to = at;
    // Cut short, the last one would run on into whatever was written after it.
    if (at < b.length && !frame(b, at) && !/^(TAG|APE|ID3|LYR)/.test(ascii(b, at, 3))) {
      run.to -= last.size;
      run.seconds -= last.seconds;
      at = run.to + 1;
    }
    if (run.to > run.from) runs.push(run);
    at = Math.max(at, run.to + 1);
  }
  return runs;
}

function mp3(b: Uint8Array): Heard<MusicType> | null {
  const runs = mp3Runs(b);
  return runs.length ? { type: "audio/mpeg", seconds: sane(runs.reduce((s, r) => s + r.seconds, 0)) } : null;
}

/**
 * Part of an MP3: the frames that fall in it, as they are. Nothing is taken
 * apart and put together again, so it costs nothing and sounds the same. Null
 * if there is not that much of it.
 */
export function mp3Cut(b: Uint8Array, start: number, length: number): Uint8Array<ArrayBuffer> | null {
  const parts: Uint8Array[] = [];
  let at = 0, size = 0;
  for (const run of mp3Runs(b)) {
    let from = -1, i = run.from;
    for (let f = frame(b, i); f && i < run.to && at < start + length; f = frame(b, i)) {
      // Whichever frame's middle is inside it.
      const mid = at + f.seconds / 2;
      if (from < 0 && mid >= start) from = i;
      if (mid >= start + length) break;
      at += f.seconds;
      i += f.size;
    }
    if (from >= 0 && i > from) {
      parts.push(b.subarray(from, i));
      size += i - from;
    }
  }
  if (!size || at < start + length - 0.1) return null;
  const out = new Uint8Array(size);
  let to = 0;
  for (const p of parts) {
    out.set(p, to);
    to += p.length;
  }
  return out;
}

/** What a WAV says it holds, and where. `each` is how many bytes a second takes. */
export function wavParts(b: Uint8Array): { kind: number; bits: number; each: number; format: Uint8Array; data: Uint8Array } | null {
  if (b.length < 44 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WAVE") return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let format: Uint8Array | null = null;
  for (let at = 12; at + 8 <= b.length; ) {
    const name = ascii(b, at, 4), size = view.getUint32(at + 4, true), body = at + 8;
    if (name === "fmt " && size >= 16 && body + 16 <= b.length) format = b.subarray(body, body + 16);
    if (name === "data") {
      if (!format) return null;
      const f = new DataView(format.buffer, format.byteOffset, 16);
      const each = f.getUint32(8, true), block = f.getUint16(12, true);
      if (!each || !block) return null;
      const held = Math.min(size, b.length - body);
      return { kind: f.getUint16(0, true), bits: f.getUint16(14, true), each, format, data: b.subarray(body, body + held - (held % block)) };
    }
    at = body + size + (size & 1);
  }
  return null;
}
