/**
 * Creating a hosted gift.
 *
 * This is the route where the product's oldest promise changes, so it is
 * worth being plain about it: everything below this line means the
 * photograph leaves the sender's device. It is not a backup of the file
 * they picked — the browser sends a re-encode of the cropped picture, which
 * drops EXIF, and with it the camera, the timestamp and quite often the
 * street the photo was taken on. What arrives here is the picture, and
 * nothing that was travelling alongside it.
 */
import { NextResponse } from "next/server";
import { storageReady, putObject } from "@/lib/storage/r2";
import { RECORD_VERSION, newObjectKey, newToken, hashManageKey, hashPasscode } from "@/lib/gift/record";
import { writeGift } from "@/lib/gift/store";
import { sanitiseGift } from "@/lib/gift/types";
import {
  allow,
  boundedForm,
  forAll,
  forOne,
  newGiftCeiling,
  refund,
  sniffImage,
  MAX_PHOTO_BYTES,
  TooLarge,
} from "@/lib/gift/guard";
import { sanitiseCrop } from "@/lib/gift/store";
import { randomBytes } from "node:crypto";
import { DEFAULT_FRAMING } from "@/lib/framing";
import { giftLifetimeMinutes } from "@/lib/gift/lifetime";

export const runtime = "nodejs";

/** The photograph plus its wrapping, with room to spare and no more. */
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 256 * 1024;
/** Longer than any gift anyone writes, shorter than anything worth parsing. */
const MAX_JSON_CHARS = 8_000;

const EVERYONE = forAll("new");

export async function POST(req: Request) {
  if (!storageReady()) {
    return NextResponse.json(
      { error: "This deployment has no storage configured, so links cannot be hosted." },
      { status: 501 },
    );
  }
  if (!allow(forOne("new", req), 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many gifts just now." }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await boundedForm(req, MAX_BODY_BYTES);
  } catch (err) {
    return err instanceof TooLarge
      ? NextResponse.json({ error: "That is too large to send." }, { status: 413 })
      : NextResponse.json({ error: "Could not read that." }, { status: 400 });
  }

  const file = form.get("photo");
  if (!(file instanceof Blob) || file.size === 0) {
    return NextResponse.json({ error: "No photograph." }, { status: 400 });
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return NextResponse.json({ error: "That photograph is too large." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) {
    return NextResponse.json(
      { error: "That file is not a JPEG, PNG or WebP." },
      { status: 415 },
    );
  }

  const gift = sanitiseGift(json(form.get("gift")));
  const crop = json(form.get("crop"));
  const passcode = text(form.get("passcode"), 32);

  const token = newToken();
  const manageKey = randomBytes(24).toString("base64url");
  const photoKey = newObjectKey("p");

  // Charged last, for a real photograph about to be stored, so that junk
  // requests cannot use up what everybody shares.
  if (!allow(EVERYONE, newGiftCeiling(), 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many gifts are being made just now. Try again in a while." },
      { status: 429 },
    );
  }

  try {
    await putObject(photoKey, bytes, type);
  } catch (err) {
    refund(EVERYONE);
    throw err;
  }

  // One reading of one clock, so the two dates cannot disagree. Nothing the
  // sender's browser says is consulted.
  const made = Date.now();
  const lasts = giftLifetimeMinutes() * 60_000;

  await writeGift({
    v: RECORD_VERSION,
    token,
    createdAt: new Date(made).toISOString(),
    expiresAt: new Date(made + lasts).toISOString(),
    revoked: false,
    manageHash: hashManageKey(manageKey),
    passHash: passcode ? hashPasscode(passcode) : null,
    social: form.get("social") === "1",
    photo: { key: photoKey, type },
    // The derived preview is made on demand by the opengraph route, so a
    // gift nobody shares never has a second copy of the picture made at all.
    preview: null,
    // Clamped on the way in with the same rules the reader applies, so the
    // bucket never holds a crop that the renderer would have to defend
    // itself against later.
    crop: sanitiseCrop(crop),
    framing: pick(form.get("framing"), ["portrait", "square", "landscape"], DEFAULT_FRAMING),
    colour: pick(form.get("colour"), ["warm", "colour"], "warm"),
    gift,
  });

  // The manage key is returned exactly once and stored only as a hash. If
  // the sender loses it they can no longer revoke the gift, which is the
  // price of not having accounts.
  return NextResponse.json({ token, manageKey, lasts }, { status: 201 });
}

/**
 * A JSON field, with a ceiling.
 *
 * The length check is before the parse, not after: a megabyte of nested
 * brackets costs real time to parse and the result is thrown away anyway.
 */
function json(v: FormDataEntryValue | null): unknown {
  if (typeof v !== "string" || v.length > MAX_JSON_CHARS) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

function text(v: FormDataEntryValue | null, max: number): string | null {
  return typeof v === "string" && v.length > 0 ? v.slice(0, max) : null;
}

function pick<T extends string>(
  v: FormDataEntryValue | null,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

/**
 * Whether this deployment can host a gift at all.
 *
 * The editor asks before it offers the choice, because a build with no R2
 * configured should not show a sender a button that will fail. It answers
 * in headers and no body: nothing here is worth a payload.
 */
export function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "x-gift-hosting": storageReady() ? "ready" : "off",
      "x-gift-minutes": String(giftLifetimeMinutes()),
    },
  });
}
