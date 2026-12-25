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

export interface SentGift extends HostedGiftResult {
  /** When it closes, by this device's clock. For telling the sender, no more:
      the server keeps its own time and never asks for this one. */
  until: number;
  /** What was wrapped. A link goes on opening this, whatever is changed since. */
  photo: DecodedPhoto;
  wrapping: string;
}

/** Everything but the photograph, as one thing that can be compared. */
export const wrappingOf = (o: Pick<HostOptions, "gift" | "crop" | "framing" | "colour">) =>
  JSON.stringify([o.gift, o.crop, o.framing, o.colour]);

export interface HostOptions {
  photo: DecodedPhoto;
  gift: GiftConfig;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  passcode: string;
  social: boolean;
}

export async function hostGift(opts: HostOptions): Promise<SentGift> {
  const body = new FormData();
  body.set("photo", await encodeForUpload(opts.photo), "photo.webp");
  body.set("gift", JSON.stringify(opts.gift));
  body.set("crop", JSON.stringify(opts.crop));
  body.set("framing", opts.framing);
  body.set("colour", opts.colour);
  body.set("social", opts.social ? "1" : "0");
  if (opts.passcode) body.set("passcode", opts.passcode);

  const res = await fetch("/api/gift", { method: "POST", body });
  if (!res.ok) {
    const said = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(said?.error ?? "The gift could not be sent.");
  }
  const { token, manageKey, lasts } = (await res.json()) as HostedGiftResult & { lasts: number };
  return { token, manageKey, until: Date.now() + lasts, photo: opts.photo, wrapping: wrappingOf(opts) };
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

/** How many minutes a gift sent from here stays open, or 0 if none can be sent. */
export async function hostingMinutes(): Promise<number> {
  try {
    const res = await fetch("/api/gift", { method: "OPTIONS" });
    if (res.headers.get("x-gift-hosting") !== "ready") return 0;
    return Number(res.headers.get("x-gift-minutes")) || 0;
  } catch {
    return 0;
  }
}
