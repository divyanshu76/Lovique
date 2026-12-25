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

export interface Heard {
  type: AudioType;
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

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const sane = (s: number) => (Number.isFinite(s) && s > 0 ? s : null);

/** Opus in Ogg. The last page is stamped with how many samples came before it. */
function ogg(view: DataView, b: Uint8Array): Heard | null {
  const body = 27 + b[26];
  if (ascii(b, body, 8) !== "OpusHead") return null;
  const skip = view.getUint16(body + 10, true);
  let last = 0;
  for (let i = b.length - 27; i > 0; i--) {
    if (b[i] === 0x4f && ascii(b, i, 4) === "OggS") {
      last = Number(view.getBigInt64(i + 6, true));
      break;
    }
  }
  return { type: "audio/ogg", seconds: sane((last - skip) / 48_000) };
}

/**
 * WebM is boxes in boxes, and a recording made live does not know how long its
 * own boxes are. So they are not nested here: the outer ones are stepped into,
 * the rest are stepped over, and the times are picked up on the way past.
 */
function webm(view: DataView, b: Uint8Array): Heard | null {
  const INSIDE = new Set([0x1a45dfa3, 0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0]);
  const number = (at: number, n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + b[at + i];
    return v;
  };
  let at = 0;
  let scale = 1_000_000;
  let cluster = 0;
  let last = 0;
  let sound = false;
  while (at < b.length - 1) {
    const idLength = Math.clz32(b[at]) - 23;
    if (idLength > 4) break;
    const id = number(at, idLength);
    at += idLength;
    const sizeLength = Math.clz32(b[at]) - 23;
    if (sizeLength > 8) break;
    // The mark goes before the sum: with it on, eight bytes are more than a
    // number can hold exactly, and the answer comes out a few bytes wrong.
    const size = (b[at] & (0xff >> sizeLength)) * 256 ** (sizeLength - 1) + number(at + 1, sizeLength - 1);
    at += sizeLength;
    if (INSIDE.has(id)) continue;
    if (id === 0x4282 && !/^webm/.test(ascii(b, at, size))) return null;
    if (id === 0x83) {
      if (b[at] !== 2) return null;
      sound = true;
    }
    // No number in one of these is longer, and one that says so is not a number.
    if ((id === 0x2ad7b1 || id === 0xe7) && (size > 8 || at + size > b.length)) return null;
    if (id === 0x2ad7b1) scale = number(at, size);
    if (id === 0xe7) cluster = number(at, size);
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
