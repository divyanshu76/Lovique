/**
 * The heavy half of opening a photograph, off the main thread.
 *
 * Two jobs. `decode` turns a file into an upright bitmap no larger than it
 * needs to be — a twelve-megapixel photograph is forty-eight megabytes once
 * it is open, and shrinking it is the step that used to stop the page dead.
 * `tone` crops that bitmap and runs the exposure pass over every pixel.
 *
 * Nothing here touches the network, and nothing is kept between messages.
 */

import { toneImage } from "./tone";
import type { WorkerAsk, WorkerReply } from "./prepare";

const post = (msg: WorkerReply, move: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, move);

async function decode(file: Blob, edge: number): Promise<ImageBitmap> {
  // `from-image` applies the EXIF rotation, so phone photos are upright.
  const full = await createImageBitmap(file, { imageOrientation: "from-image" });
  const longest = Math.max(full.width, full.height);
  if (longest <= edge) return full;
  const k = edge / longest;
  const surface = new OffscreenCanvas(Math.round(full.width * k), Math.round(full.height * k));
  const ctx = surface.getContext("2d");
  if (!ctx) {
    full.close();
    throw new Error("no 2d context");
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(full, 0, 0, surface.width, surface.height);
  full.close();
  return surface.transferToImageBitmap();
}

self.onmessage = async (e: MessageEvent<WorkerAsk>) => {
  const ask = e.data;
  try {
    if (ask.kind === "decode") {
      const bitmap = await decode(ask.file, ask.edge);
      post({ id: ask.id, kind: "decode", bitmap }, [bitmap]);
      return;
    }
    const { bitmap, rect, w, h, worldW } = ask;
    const surface = new OffscreenCanvas(w, h);
    const ctx = surface.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2d context");
    ctx.fillStyle = "#15101f";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h);
    bitmap.close();
    const toned = toneImage(ctx.getImageData(0, 0, w, h).data, w, h, worldW);
    post({ id: ask.id, kind: "tone", toned }, [toned.pixels.buffer as ArrayBuffer]);
  } catch (err) {
    if (ask.kind === "tone") ask.bitmap.close();
    post({ id: ask.id, kind: "failed", why: String(err) });
  }
};
