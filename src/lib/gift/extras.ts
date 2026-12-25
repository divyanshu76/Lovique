/**
 * The things that can be tucked in with a gift: words hidden in the portrait,
 * a voice, a song, and a day to wait for.
 *
 * All of them need the hosted link. None of them can travel in the link that
 * carries only words, because that one has nobody behind it to keep a secret,
 * hold a recording or say what time it is.
 *
 * The rules are here, once, for the editor and the server both. The editor
 * uses them to be helpful; the server uses them to refuse.
 */
import type { StampArt, WaxTone } from "./types";
import type { Song } from "@/lib/music/song";

export type Reveal = "scratch" | "hold" | "lens";
export const REVEALS: readonly Reveal[] = ["scratch", "hold", "lens"];

export const SECRET_LIMIT = 240;
export const NOTE_LIMIT = 120;
const SECRET_LINES = 8;

export const VOICE = {
  /** Longest recording, in seconds. */
  seconds: 90,
  /**
   * Ninety seconds of speech at the rate asked for is under one megabyte.
   * This is not lower for tidiness: the host refuses any request over 4.5 MB,
   * and the photograph travels in the same one.
   */
  bytes: 2.5 * 1024 * 1024,
  bitrate: 64_000,
  /** Heights in the drawn waveform. */
  bars: 44,
} as const;

/** The most that one request may carry to the host, with a little to spare. */
export const SEND_LIMIT = 4.3 * 1024 * 1024;

/**
 * Text as it will be kept: one way of writing each letter, no control
 * characters, nothing that turns the rest of the line around.
 */
export function tidyText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[ \u00a0]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface Secret { message: string; reveal: Reveal }

/** The secret as it will be kept, or what is wrong with it. */
export function readSecret(raw: unknown): Secret | string {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || typeof o.message !== "string") return "The hidden message could not be read.";
  // Before anything is done to it: what is far too long is not worth tidying.
  if (o.message.length > SECRET_LIMIT * 2) return `The hidden message can be ${SECRET_LIMIT} characters at most.`;
  const message = tidyText(o.message);
  if (!message) return "The hidden message is empty.";
  if (message.length > SECRET_LIMIT) return `The hidden message can be ${SECRET_LIMIT} characters at most.`;
  if (message.split("\n").length > SECRET_LINES) return `The hidden message can be ${SECRET_LINES} lines at most.`;
  if (!REVEALS.includes(o.reveal as Reveal)) return "That is not a way of revealing it.";
  return { message, reveal: o.reveal as Reveal };
}

/** Heights from 0 to 100, for drawing. Decoration, so the wrong ones are dropped. */
export function readPeaks(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length > VOICE.bars) return [];
  if (!raw.every((n) => Number.isInteger(n) && n >= 0 && n <= 100)) return [];
  return raw as number[];
}

/** What the sender has made, while it is still on their own device. */
export interface Recording {
  blob: Blob;
  /** An address for the blob, good in this tab only. */
  url: string;
  seconds: number;
  peaks: number[];
}

export interface Extras {
  secret: { on: boolean; message: string; reveal: Reveal };
  voice: { on: boolean; recording: Recording | null };
  /** `mine` is the sender saying that a file of theirs may be shared. */
  music: { on: boolean; song: Song | null; mine: boolean };
  capsule: { on: boolean; date: string; time: string; zone: string; note: string };
}

export const NO_EXTRAS: Extras = {
  secret: { on: false, message: "", reveal: "scratch" },
  voice: { on: false, recording: null },
  music: { on: false, song: null, mine: false },
  capsule: { on: false, date: "", time: "09:00", zone: "", note: "" },
};

/* --- what reaches the recipient ------------------------------------------- */

/** There is something hidden, and how to find it. Never what it says. */
export interface HiddenSecret { reveal: Reveal; load: () => Promise<string> }
export interface VoiceCard { src: string; seconds: number; peaks: number[] }

/** Everything a sealed capsule may say about itself, and nothing that it holds. */
export interface Waiting {
  opensAt: string;
  zone: string;
  note: string;
  recipient: string;
  wax: WaxTone;
  stamp: StampArt;
}
