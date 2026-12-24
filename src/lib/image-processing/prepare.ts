/**
 * Getting a photograph ready without the page noticing.
 *
 * Everything here tries the worker first and falls back to the main thread,
 * and the fallback is a real path rather than an apology: older Safari has no
 * OffscreenCanvas, and a worker can fail to start for reasons that have
 * nothing to do with the browser's age.
 */

import { sourceRectFor, type CropTransform } from "./sampler";
import { toneImage, type TonedPhoto } from "./tone";
import { photoSize } from "../framing";
import { breathe } from "../render/yield";
import type { DecodedPhoto } from "./decode";

type Rect = { sx: number; sy: number; sw: number; sh: number };

export type WorkerAsk =
  | { id: number; kind: "decode"; file: Blob; edge: number }
  | { id: number; kind: "tone"; bitmap: ImageBitmap; rect: Rect; w: number; h: number; worldW: number };

export type WorkerReply =
  | { id: number; kind: "decode"; bitmap: ImageBitmap }
  | { id: number; kind: "tone"; toned: TonedPhoto }
  | { id: number; kind: "failed"; why: string };

let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (r: WorkerReply | null) => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  worker = null;
  if (
    typeof Worker === "undefined" ||
    typeof OffscreenCanvas === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    return null;
  }
  try {
    const w = new Worker(new URL("./prepare.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
    };
    w.onerror = () => {
      // It is not coming back. Everyone waiting takes the other path, and so
      // does everyone after them.
      worker = null;
      for (const answer of waiting.values()) answer(null);
      waiting.clear();
      w.terminate();
    };
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

type Unsent = WorkerAsk extends infer A ? (A extends WorkerAsk ? Omit<A, "id"> : never) : never;

function ask(msg: Unsent, move: Transferable[] = []): Promise<WorkerReply | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    try {
      w.postMessage({ ...msg, id }, move);
    } catch {
      waiting.delete(id);
      resolve(null);
    }
  });
}

/** Null means "do it yourself": no worker, or a format it could not open. */
export async function decodeInWorker(file: Blob, edge: number): Promise<ImageBitmap | null> {
  const reply = await ask({ kind: "decode", file, edge });
  return reply?.kind === "decode" ? reply.bitmap : null;
}

/** The photograph, cropped as framed and re-exposed, ready for the GPU. */
export async function prepareTone(
  photo: DecodedPhoto,
  crop: CropTransform,
  aspect: number,
): Promise<TonedPhoto> {
  const { w, h } = photoSize(aspect);
  const rect = sourceRectFor(photo.width, photo.height, w, h, crop);

  if (getWorker()) {
    try {
      // A copy, handed over whole: the original stays here for the cropper,
      // the film and the next change of framing.
      const copy = await createImageBitmap(photo.bitmap);
      const reply = await ask(
        { kind: "tone", bitmap: copy, rect, w, h, worldW: aspect },
        [copy],
      );
      if (reply?.kind === "tone") return reply.toned;
    } catch {
      /* fall through */
    }
  }

  await breathe();
  const frame = document.createElement("canvas");
  frame.width = w;
  frame.height = h;
  const ctx = frame.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot prepare the photograph.");
  ctx.fillStyle = "#15101f";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(photo.bitmap, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h);
  await breathe();
  const data = ctx.getImageData(0, 0, w, h).data;
  await breathe();
  const toned = toneImage(data, w, h, aspect);
  // Safari holds a canvas's memory until it is told the canvas is empty.
  frame.width = frame.height = 1;
  return toned;
}
