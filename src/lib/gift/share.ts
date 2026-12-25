/**
 * A gift, in a link.
 *
 * The config travels in the URL's *fragment*, which browsers never put on
 * the wire. That is not a convenience: this product's standing promise is
 * that a photograph never leaves the device, and a fragment is the only
 * part of a URL that keeps the same promise for the words around it. No
 * server sees it, nothing is stored, and there is nothing to revoke because
 * there is nothing held.
 *
 * What this cannot carry is the photograph, and the page it opens says so
 * rather than showing some other one. See the note in README.
 */

import { sanitiseGift, type GiftConfig } from "./types";

/** base64url, so the link survives chat apps that mangle + and /. */
function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function encodeGift(gift: GiftConfig): string {
  const bytes = new TextEncoder().encode(JSON.stringify(gift));
  return toBase64Url(bytes);
}

/**
 * Reads a gift out of a link.
 *
 * Everything here was typed by a stranger, so every field is clamped to the
 * same limit the editor enforces and anything unexpected falls back to the
 * default. A link cannot make the page render something the editor could
 * not have produced.
 */
export function decodeGift(token: string): GiftConfig | null {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(token)));
    if (!parsed || typeof parsed !== "object") return null;
    return sanitiseGift(parsed);
  } catch {
    return null;
  }
}

/** The link to hand to the recipient. */
export function giftLink(gift: GiftConfig): string {
  const base = typeof window === "undefined" ? "" : window.location.origin;
  return `${base}/gift#${encodeGift(gift)}`;
}

/**
 * What this page was opened with.
 *
 * Three answers and not two. A link that has lost its end somewhere is still
 * somebody's gift, and must not be mistaken for no link at all, which is the
 * one case where the site's own example is the right thing to show.
 */
export function giftFromLocation(): GiftConfig | "broken" | null {
  if (typeof window === "undefined") return null;
  const token = window.location.hash.replace(/^#/, "");
  return token ? (decodeGift(token) ?? "broken") : null;
}
