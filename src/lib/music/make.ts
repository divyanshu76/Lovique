/**
 * Making a small file out of a piece of sound, on the device it is on.
 *
 * AAC in an MP4, where the browser can write AAC, because everything plays it.
 * A browser hands back bare packets, so the file they go in is put together
 * here: it is the shortest one that says how long it is and where each packet
 * begins, and there is nothing else in it to say anything else.
 */

/** Sixteen bits, and a header that every browser has always read. */
export function wavOf(sides: readonly Float32Array[], rate: number): Blob {
  const n = sides[0].length, block = sides.length * 2;
  const view = new DataView(new ArrayBuffer(44 + n * block));
  const words = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  words(0, "RIFF");
  view.setUint32(4, 36 + n * block, true);
  words(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, sides.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * block, true);
  view.setUint16(32, block, true);
  view.setUint16(34, 16, true);
  words(36, "data");
  view.setUint32(40, n * block, true);
  const out = new Int16Array(view.buffer, 44);
  sides.forEach((side, s) => {
    for (let i = 0; i < n; i++) out[i * sides.length + s] = Math.max(-1, Math.min(1, side[i])) * 32767;
  });
  return new Blob([view], { type: "audio/wav" });
}

/** Null where the browser cannot, which is not a fault. */
export async function aacOf(sides: readonly Float32Array[], rate: number): Promise<Blob | null> {
  if (typeof AudioEncoder === "undefined") return null;
  const setting: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: rate, numberOfChannels: sides.length, bitrate: 160_000 };
  try {
    if (!(await AudioEncoder.isConfigSupported(setting)).supported) return null;
    const packets: Uint8Array[] = [];
    let how: Uint8Array | null = null;
    let wrong: unknown = null;
    const encoder = new AudioEncoder({
      output: (chunk, about) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        packets.push(bytes);
        const said = about?.decoderConfig?.description;
        if (said) how = ArrayBuffer.isView(said) ? new Uint8Array(said.buffer, said.byteOffset, said.byteLength).slice() : new Uint8Array(said as ArrayBuffer).slice();
      },
      error: (err) => (wrong = err),
    });
    encoder.configure(setting);
    const n = sides[0].length;
    for (let at = 0; at < n && !wrong; at += rate) {
      const frames = Math.min(rate, n - at);
      const flat = new Float32Array(frames * sides.length);
      sides.forEach((side, s) => flat.set(side.subarray(at, at + frames), s * frames));
      const data = new AudioData({ format: "f32-planar", sampleRate: rate, numberOfChannels: sides.length, numberOfFrames: frames, timestamp: Math.round((at / rate) * 1e6), data: flat });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush();
    encoder.close();
    return wrong || !how || !packets.length ? null : new Blob([m4aOf(packets, how, rate, sides.length)], { type: "audio/mp4" });
  } catch {
    return null;
  }
}

/* --- the file ------------------------------------------------------------------ */

type Part = number[] | Uint8Array;
const u32 = (...all: number[]) => all.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const u16 = (...all: number[]) => all.flatMap((v) => [(v >> 8) & 255, v & 255]);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const none = (n: number) => new Array<number>(n).fill(0);

function join(parts: Part[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (name: string, ...inside: Part[]) => {
  const body = join(inside);
  return join([u32(body.length + 8), ascii(name), body]);
};

/** `how` is what a decoder is told of the packets, in the encoder's own words. */
export function m4aOf(packets: readonly Uint8Array[], how: Uint8Array, rate: number, sides: number): Uint8Array<ArrayBuffer> {
  const long = packets.length * 1024;
  const seen = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const tell = (tag: number, ...inside: Part[]) => {
    const body = join(inside);
    return join([[tag, body.length], body]);
  };
  const moov = (from: number) =>
    box("moov",
      box("mvhd", u32(0, 0, 0, rate, long, 0x10000), [1, 0], none(10), seen, none(24), u32(2)),
      box("trak",
        box("tkhd", u32(7, 0, 0, 1, 0, long), none(12), u16(0x0100, 0), seen, u32(0, 0)),
        box("mdia",
          box("mdhd", u32(0, 0, 0, rate, long), u16(0x55c4, 0)),
          box("hdlr", u32(0, 0), ascii("soun"), none(13)),
          box("minf",
            box("smhd", none(8)),
            box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
            box("stbl",
              box("stsd", u32(0, 1),
                box("mp4a", none(6), u16(1), none(8), u16(sides, 16, 0, 0), u32(rate * 65536),
                  box("esds", u32(0), tell(3, u16(0), [0], tell(4, [0x40, 0x15], none(3), u32(0, 0), tell(5, how)), tell(6, [2]))))),
              box("stts", u32(0, 1, packets.length, 1024)),
              box("stsc", u32(0, 1, 1, packets.length, 1)),
              box("stsz", u32(0, 0, packets.length, ...packets.map((p) => p.length))),
              box("stco", u32(0, 1, from)))))));
  const ftyp = box("ftyp", ascii("M4A "), u32(0), ascii("M4A mp42isom"));
  // Where the sound begins depends on how long the part before it is, and not the other way.
  return join([ftyp, moov(ftyp.length + moov(0).length + 8), box("mdat", ...packets)]);
}
