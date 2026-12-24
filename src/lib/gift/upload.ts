/**
 * Sending a gift to storage.
 *
 * The browser re-encodes the picture before it goes. That is not only to
 * save bytes: a camera file carries EXIF, and EXIF routinely carries the
 * make and model, the exact second, and the latitude and longitude of
 * where someone was standing. Drawing the decoded image onto a canvas and
 * reading it back leaves all of that behind, so what reaches the bucket is
 * the picture and not the circumstances of taking it.
 */
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { FramingId } from "@/lib/framing";
import type { GiftConfig } from "./types";
import type { StyleMode } from "@/lib/typography-engine/types";

/** Plenty for a portrait the engine samples down anyway. */
const MAX_EDGE = 1600;

export async function encodeForUpload(photo: DecodedPhoto): Promise<Blob> {
  const scale = Math.min(1, MAX_EDGE / Math.max(photo.width, photo.height));
  const w = Math.max(1, Math.round(photo.width * scale));
  const h = Math.max(1, Math.round(photo.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot prepare the photograph.");
  ctx.drawImage(photo.bitmap as CanvasImageSource, 0, 0, w, h);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", 0.9);
  });
  if (!blob) throw new Error("This browser cannot prepare the photograph.");
  return blob;
}

export interface HostedGiftResult {
  token: string;
  manageKey: string;
}

export async function hostGift(opts: {
  photo: DecodedPhoto;
  gift: GiftConfig;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  expiresDays: number | null;
  passcode: string;
  social: boolean;
}): Promise<HostedGiftResult> {
  const body = new FormData();
  body.set("photo", await encodeForUpload(opts.photo), "photo.webp");
  body.set("gift", JSON.stringify(opts.gift));
  body.set("crop", JSON.stringify(opts.crop));
  body.set("framing", opts.framing);
  body.set("colour", opts.colour);
  body.set("social", opts.social ? "1" : "0");
  if (opts.passcode) body.set("passcode", opts.passcode);
  if (opts.expiresDays) body.set("expiresDays", String(opts.expiresDays));

  const res = await fetch("/api/gift", { method: "POST", body });
  if (!res.ok) {
    const said = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(said?.error ?? "The gift could not be sent.");
  }
  return (await res.json()) as HostedGiftResult;
}

/**
 * The gift and its key as one thing to paste, so that taking a gift back
 * later needs one string and not two that have to be matched up.
 */
export const withdrawalKey = (sent: HostedGiftResult) => `${sent.token}.${sent.manageKey}`;

export function readWithdrawalKey(text: string): HostedGiftResult | null {
  const m = /^([A-Za-z0-9_-]{8,128})\.([A-Za-z0-9_-]{8,256})$/.exec(text.trim());
  return m ? { token: m[1], manageKey: m[2] } : null;
}

export async function revokeHosted(token: string, manageKey: string): Promise<void> {
  const res = await fetch(`/api/gift/${encodeURIComponent(token)}`, {
    method: "DELETE",
    headers: { "x-manage-key": manageKey },
  });
  if (!res.ok) throw new Error("That gift could not be withdrawn.");
}

export async function hostingAvailable(): Promise<boolean> {
  try {
    const res = await fetch("/api/gift", { method: "OPTIONS" });
    return res.headers.get("x-gift-hosting") === "ready";
  } catch {
    return false;
  }
}
