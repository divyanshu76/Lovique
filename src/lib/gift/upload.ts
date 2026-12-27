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
import { MUSIC } from "@/lib/music/song";
import { SEND_LIMIT, VOICE, readSecret, type Extras } from "./extras";
import { momentOf } from "./when";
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

  const as = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  let blob = await as("image/webp");
  // Safari cannot write WebP, and hands back a PNG several times the size
  // without a word. A photograph that size may not leave room for a voice.
  if (blob?.type !== "image/webp") blob = (await as("image/jpeg")) ?? blob;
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
  /** The moment it opens and where that was meant, if it is sealed until then. */
  sealed: { opens: number; zone: string } | null;
  /** What was wrapped. A link goes on opening this, whatever is changed since. */
  photo: DecodedPhoto;
  wrapping: string;
}

/** Everything but the photograph, as one thing that can be compared. */
export const wrappingOf = (o: Pick<HostOptions, "gift" | "crop" | "framing" | "colour" | "extras">) => {
  const { secret, voice, music, capsule } = o.extras;
  // What is switched off was not sent, so changing it changes nothing.
  return JSON.stringify([
    o.gift, o.crop, o.framing, o.colour,
    secret.on && secret, voice.on && voice.recording?.url, music.on && [music.song?.track.src, music.song?.track.part], capsule.on && capsule,
  ]);
};

/** What still has to be done before these can be sent, in words, or null. */
export function unready({ secret, voice, music, capsule }: Extras, maxDays: number, now = Date.now()): string | null {
  if (secret.on) {
    const read = secret.message.trim() ? readSecret(secret) : "Write the hidden message first, or switch it off.";
    if (typeof read === "string") return read;
  }
  if (voice.on && !voice.recording) return "Record your voice first, or switch it off.";
  if (music.on && !music.song) return "Choose a song first, or switch it off.";
  if (music.on && music.song?.from === "device" && !music.mine) return "Say that the song is yours to share, or choose another.";
  if (capsule.on) {
    if (!capsule.date) return "Choose the day it opens, or switch the waiting off.";
    const when = momentOf(capsule.date, capsule.time, capsule.zone);
    if (!when.ok) return when.why === "skipped" ? "The clocks go forward that night, and that time never happens. Choose one an hour later." : "Choose a date and a time for it to open.";
    if (when.ms < now + 60_000) return "Choose a time that is still to come.";
    if (when.ms > now + maxDays * 86_400_000) return `A gift can be sealed for ${maxDays} days at most.`;
  }
  return null;
}

export interface HostOptions {
  photo: DecodedPhoto;
  gift: GiftConfig;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  passcode: string;
  social: boolean;
  extras: Extras;
}

/** `onProgress` hears how much of it has gone, from 0 to 1. */
export async function hostGift(opts: HostOptions, onProgress: (part: number) => void = () => {}): Promise<SentGift> {
  const body = new FormData();
  body.set("photo", await encodeForUpload(opts.photo), "photo.webp");
  body.set("gift", JSON.stringify(opts.gift));
  body.set("crop", JSON.stringify(opts.crop));
  body.set("framing", opts.framing);
  body.set("colour", opts.colour);
  body.set("social", opts.social ? "1" : "0");
  if (opts.passcode) body.set("passcode", opts.passcode);

  const { secret, voice, music, capsule } = opts.extras;
  if (secret.on) body.set("secret", JSON.stringify({ message: secret.message, reveal: secret.reveal }));
  if (voice.on && voice.recording) {
    const { blob, seconds, peaks } = voice.recording;
    if (blob.size > VOICE.bytes) throw new Error("That recording is too large to send. Try a shorter one.");
    body.set("voice", blob, "voice");
    body.set("voiceSeconds", seconds.toFixed(2));
    body.set("voicePeaks", JSON.stringify(peaks));
  }
  if (music.on && music.song) {
    const { from, id, track, clip, blob } = music.song;
    if (from === "spotify") body.set("music", JSON.stringify({ track: id, provider: from, part: track.part ?? undefined }));
    else if (from === "library") body.set("music", JSON.stringify({ track: id, ...clip }));
    else if (blob) {
      if (blob.size > MUSIC.bytes) throw new Error("That song is too large to send. Choose a shorter part of it.");
      body.set("music", JSON.stringify({ title: track.title, mine: music.mine, seconds: Number(track.seconds.toFixed(2)) }));
      body.set("song", blob, "song");
    }
  }
  const sizeOf = (name: string) => (body.get(name) as Blob | null)?.size ?? 0;
  if (sizeOf("photo") + sizeOf("voice") + sizeOf("song") > SEND_LIMIT) {
    throw new Error(
      !sizeOf("song")
        ? "The photograph and the recording are too large to send together. Try a shorter recording."
        : sizeOf("voice")
          ? "The photograph, your voice and the song are too large to send together. Choose a shorter part of the song."
          : "The photograph and the song are too large to send together. Choose a shorter part of the song.",
    );
  }
  if (capsule.on) {
    // The day, the time and the place, as they were chosen. Which moment that
    // is, the server works out for itself.
    const { date, time, zone, note } = capsule;
    body.set("capsule", JSON.stringify({ date, time, zone, note }));
  }

  const res = await post("/api/gift", body, onProgress);
  if (res.status !== 201) throw new Error((res.said as { error?: string } | null)?.error ?? "The gift could not be sent.");
  const { token, manageKey, lasts, opensAt } = res.said as HostedGiftResult & { lasts: number; opensAt: string | null };
  return {
    token,
    manageKey,
    until: Date.now() + lasts,
    sealed: opensAt ? { opens: Date.parse(opensAt), zone: capsule.zone } : null,
    photo: opts.photo,
    wrapping: wrappingOf(opts),
  };
}

/** Not `fetch`, which cannot say how much of what it is sending has gone. */
function post(url: string, body: FormData, onProgress: (part: number) => void): Promise<{ status: number; said: unknown }> {
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest();
    req.open("POST", url);
    req.responseType = "json";
    req.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    req.onload = () => resolve({ status: req.status, said: req.response });
    req.onerror = req.onabort = () => reject(new Error("The gift could not be sent. The connection may have dropped."));
    req.send(body);
  });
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

/** Closes it. True if its files went too, false if they will be cleared later. */
export async function revokeHosted(token: string, manageKey: string): Promise<boolean> {
  const res = await fetch(`/api/gift/${encodeURIComponent(token)}`, {
    method: "DELETE",
    headers: { "x-manage-key": manageKey },
  });
  if (!res.ok) throw new Error("That gift could not be withdrawn.");
  return ((await res.json()) as { deleted?: boolean }).deleted !== false;
}

export interface HostingTerms {
  /** How long an ordinary gift stays open, or 0 if none can be sent from here. */
  minutes: number;
  /** How far ahead one can be sealed, and how long it stays open after. */
  maxDays: number;
  openDays: number;
}

/** What this deployment can do, asked before any of it is offered. */
export async function hostingTerms(): Promise<HostingTerms> {
  const none = { minutes: 0, maxDays: 0, openDays: 0 };
  try {
    const { headers } = await fetch("/api/gift", { method: "OPTIONS" });
    if (headers.get("x-gift-hosting") !== "ready") return none;
    const n = (name: string) => Number(headers.get(name)) || 0;
    return { minutes: n("x-gift-minutes"), maxDays: n("x-gift-capsule-days"), openDays: n("x-gift-capsule-open-days") };
  } catch {
    return none;
  }
}
