/**
 * Decoding the uploaded photograph.
 *
 * Everything here stays on the device. The file is read into an ImageBitmap in
 * the page and is never uploaded, never written to storage, and never put into a
 * URL. `releasePhoto` exists so the bitmap can be dropped the moment the user
 * picks a different photo or leaves the editor.
 */

import { decodeInWorker } from "./prepare";

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_BYTES = 40 * 1024 * 1024;

/**
 * Longest edge we keep. Beyond this, extra pixels buy nothing at word sizes.
 *
 * A phone keeps less. The portrait samples the picture at 1200 pixels tall, so
 * 1800 still leaves room to crop in, and it is little more than half the
 * memory of 2400 on the devices with the least of it.
 */
function maxEdge(): number {
  const small =
    typeof window !== "undefined" &&
    (window.innerWidth < 820 || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4);
  return small ? 1800 : 2400;
}

export interface DecodedPhoto {
  bitmap: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  /** Stable fingerprint of the file, used to seed the word layout. */
  fingerprint: string;
}

export class PhotoError extends Error {}

export async function decodePhoto(file: File): Promise<DecodedPhoto> {
  if (file.size > MAX_BYTES) {
    throw new PhotoError(
      `That photo is ${(file.size / 1024 / 1024).toFixed(0)} MB. Please choose one under ${MAX_BYTES / 1024 / 1024} MB.`,
    );
  }
  const typeOk =
    ACCEPTED_TYPES.includes(file.type) ||
    /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
  if (!typeOk) {
    throw new PhotoError("That file is not a photo. JPEG, PNG or WebP work best.");
  }

  const edge = maxEdge();
  const scaled =
    (await decodeInWorker(file, edge)) ?? (await downscale(await decodeToBitmap(file), edge));
  return {
    bitmap: scaled,
    width: scaled.width,
    height: scaled.height,
    fingerprint: `${file.name}:${file.size}:${file.lastModified}`,
  };
}

async function decodeToBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      // `from-image` applies the EXIF rotation, so phone photos are upright.
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Safari used to reject the option bag; fall through to the <img> path.
      try {
        return await createImageBitmap(file);
      } catch {
        /* fall through */
      }
    }
  }
  return decodeViaElement(file);
}

function decodeViaElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new PhotoError("That photo could not be opened. Try another one."));
    };
    img.src = url;
  });
}

async function downscale(
  src: ImageBitmap | HTMLImageElement,
  MAX_EDGE: number,
): Promise<ImageBitmap | HTMLImageElement> {
  const w = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h = "naturalHeight" in src ? src.naturalHeight : src.height;
  if (!w || !h) throw new PhotoError("That photo could not be read.");

  const longest = Math.max(w, h);
  if (longest <= MAX_EDGE) return src;

  const k = MAX_EDGE / longest;
  const tw = Math.round(w * k);
  const th = Math.round(h * k);

  const canvas = document.createElement("canvas");
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src as CanvasImageSource, 0, 0, tw, th);
  if ("close" in src) src.close();

  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(canvas);
    } catch {
      /* fall through */
    }
  }
  const img = new Image();
  img.src = canvas.toDataURL("image/jpeg", 0.92);
  await img.decode().catch(() => undefined);
  return img;
}

/** Free the decoded pixels. Called when the user swaps photo or unmounts. */
export function releasePhoto(photo: DecodedPhoto | null): void {
  if (photo && "close" in photo.bitmap) {
    try {
      photo.bitmap.close();
    } catch {
      /* already closed */
    }
  }
}
