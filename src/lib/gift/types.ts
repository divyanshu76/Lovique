/**
 * What one gift is.
 *
 * Everything the sender writes, and nothing they upload. The photograph is
 * deliberately absent from this type: it stays a decoded bitmap in the tab
 * that chose it, exactly as it always has, and never becomes part of
 * anything that could be serialised, linked or sent. See `share.ts`.
 */

export type WaxTone = "blush" | "burgundy" | "rose" | "sage";
export type StampArt = "blossom" | "monogram" | "heart";
export type PaperTone = "ivory" | "cream" | "blush";

export interface GiftConfig {
  recipient: string;
  sender: string;
  /** The line on the face of the envelope. */
  envelopeMessage: string;
  /** The letter inside. Newlines are kept. */
  letterMessage: string;
  /** The words along the top of the portrait. */
  portraitTitle: string;
  wax: WaxTone;
  stamp: StampArt;
  paper: PaperTone;
}

export const LIMITS = {
  recipient: 32,
  sender: 32,
  envelopeMessage: 90,
  letterMessage: 900,
  portraitTitle: 42,
} as const;

export const GIFT_DEFAULT: GiftConfig = {
  recipient: "",
  sender: "",
  envelopeMessage: "",
  letterMessage: "",
  portraitTitle: "until it became you",
  wax: "blush",
  stamp: "blossom",
  paper: "ivory",
};

/** What the recipient sees where the sender left a field empty. */
export const PLACEHOLDER = {
  recipient: "My dearest",
  sender: "Someone who loves you",
  envelopeMessage: "A little piece of my heart, wrapped just for you.",
  letterMessage:
    "If I could keep every moment we have shared, I would still need a " +
    "thousand more words to say how much you are to me.\n\nEvery word in " +
    "this picture carries a little of it.",
  portraitTitle: "until it became you",
} as const;

/** The sender's text, or the stand-in, never an empty space on the page. */
export function shown(gift: GiftConfig, key: keyof typeof PLACEHOLDER): string {
  const value = gift[key].trim();
  return value.length ? value : PLACEHOLDER[key];
}

export const WAX_TONES: Record<WaxTone, { body: string; deep: string; lit: string; label: string }> =
  {
    blush: { body: "#e8a394", deep: "#b86f62", lit: "#f6c9ba", label: "Blush" },
    burgundy: { body: "#8f3a46", deep: "#5e222c", lit: "#b85e69", label: "Burgundy" },
    rose: { body: "#c9707f", deep: "#8e4150", lit: "#e4a0aa", label: "Rose" },
    sage: { body: "#8d9b86", deep: "#5c6758", lit: "#b3bfaa", label: "Sage" },
  };

export const PAPER_TONES: Record<PaperTone, { face: string; fold: string; label: string }> = {
  ivory: { face: "#f7eee0", fold: "#e8dbc8", label: "Ivory" },
  cream: { face: "#fde8d3", fold: "#efd6bb", label: "Cream" },
  blush: { face: "#fae4e0", fold: "#eccfc9", label: "Blush" },
};

/**
 * Coerces anything at all into a GiftConfig the editor could have produced.
 *
 * Both doors into this type are untrusted — a link someone edited by hand,
 * and a request body — so neither gets its own version of these rules.
 * Every field is clamped to its limit and every choice must be one of the
 * ones that exist; anything else falls back to the default rather than
 * failing, because a gift with an odd colour should still open.
 */
export function sanitiseGift(raw: unknown): GiftConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (key: keyof typeof LIMITS) => {
    const v = o[key];
    return typeof v === "string" ? v.slice(0, LIMITS[key]) : GIFT_DEFAULT[key];
  };
  const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const v = o[key];
    return typeof v === "string" && (allowed as readonly string[]).includes(v)
      ? (v as T)
      : fallback;
  };
  return {
    recipient: str("recipient"),
    sender: str("sender"),
    envelopeMessage: str("envelopeMessage"),
    letterMessage: str("letterMessage"),
    portraitTitle: str("portraitTitle"),
    wax: pick("wax", ["blush", "burgundy", "rose", "sage"] as const, "blush"),
    stamp: pick("stamp", ["blossom", "monogram", "heart"] as const, "blossom"),
    paper: pick("paper", ["ivory", "cream", "blush"] as const, "ivory"),
  };
}
