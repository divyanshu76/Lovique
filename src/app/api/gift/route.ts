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
import { RECORD_VERSION, newCapsuleToken, newToken, hashManageKey, hashPasscode, type GiftRecord } from "@/lib/gift/record";
import { newFileKey, newSongKey, removeFiles, songTitle, writeGift } from "@/lib/gift/store";
import { sniffAudio, sniffMusic } from "@/lib/gift/audio";
import { capsuleMaxDays, capsuleOpenDays, readCapsule } from "@/lib/gift/capsule";
import { VOICE, readPeaks, readSecret } from "@/lib/gift/extras";
import { lookAgain, tomorrow } from "@/lib/gift/tidy";
import { sanitiseGift } from "@/lib/gift/types";
import { entryOf, termsOf } from "@/lib/music/catalogue";
import { CLIP, readClip, readPart } from "@/lib/music/clip";
import { openTerms, placeOf } from "@/lib/music/library";
import { MUSIC } from "@/lib/music/song";
import { withoutTags } from "@/lib/music/tags";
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
import { LIFETIME_MINUTES } from "@/lib/gift/lifetime";

export const runtime = "nodejs";

/** The photograph, a voice, a song and the wrapping, with room to spare and no more. */
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + VOICE.bytes + MUSIC.bytes + 256 * 1024;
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

  /*
    The extras. Unlike the choice of paper these are refused when they
    are wrong, and not quietly put right: somebody whose secret was cut short,
    or whose gift opened on the wrong day, would have to find that out from
    the person they had given it to.
  */
  let secret: GiftRecord["secret"] = null;
  if (form.has("secret")) {
    const read = readSecret(json(form.get("secret")));
    if (typeof read === "string") return NextResponse.json({ error: read }, { status: 400 });
    secret = read;
  }

  const sound = form.get("voice");
  let voice: { bytes: Uint8Array; kept: Omit<NonNullable<GiftRecord["voice"]>, "key"> } | null = null;
  if (sound !== null) {
    if (!(sound instanceof Blob) || sound.size === 0) {
      return NextResponse.json({ error: "The recording is empty." }, { status: 400 });
    }
    if (sound.size > VOICE.bytes) {
      return NextResponse.json({ error: "That recording is too large." }, { status: 413 });
    }
    const soundBytes = new Uint8Array(await sound.arrayBuffer());
    const heard = sniffAudio(soundBytes);
    if (!heard) {
      return NextResponse.json({ error: "That recording is not one that can be played." }, { status: 415 });
    }
    // What the file says, where it says; what the browser counted, where not.
    const seconds = heard.seconds ?? Number(form.get("voiceSeconds"));
    if (!(seconds > 0)) {
      return NextResponse.json({ error: "The recording is empty." }, { status: 400 });
    }
    // A recorder stops at the end of a breath and not on the second.
    if (seconds > VOICE.seconds + 2) {
      return NextResponse.json({ error: `A recording can be ${VOICE.seconds} seconds at most.` }, { status: 413 });
    }
    voice = {
      bytes: soundBytes,
      kept: { type: heard.type, seconds: Math.min(VOICE.seconds, seconds), peaks: readPeaks(json(form.get("voicePeaks"))) },
    };
  }

  let music: GiftRecord["music"] = null;
  let song: { key: string; bytes: Uint8Array; type: string } | null = null;
  if (form.has("music") || form.has("song")) {
    const said = await readSong(json(form.get("music")), form.get("song"), placeOf(req.headers));
    if (said instanceof NextResponse) return said;
    ({ music, song } = said);
  }

  // One reading of one clock, so that no two dates can disagree. Nothing the
  // sender's browser says about the time is consulted.
  const made = Date.now();
  let capsule: GiftRecord["capsule"] = null;
  let closes = made + LIFETIME_MINUTES * 60_000;
  if (form.has("capsule")) {
    const read = readCapsule(json(form.get("capsule")), made);
    if (typeof read === "string") return NextResponse.json({ error: read }, { status: 400 });
    ({ capsule, closes } = read);
  }

  const token = capsule ? newCapsuleToken() : newToken();
  const manageKey = randomBytes(24).toString("base64url");
  const photoKey = newFileKey("photo", capsule !== null);
  const voiceKey = voice && newFileKey("voice", capsule !== null);
  const files = [photoKey, voiceKey, song?.key ?? null].filter((k): k is string => k !== null);

  // Charged last, for a real photograph about to be stored, so that junk
  // requests cannot use up what everybody shares.
  if (!allow(EVERYONE, newGiftCeiling(), 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many gifts are being made just now. Try again in a while." },
      { status: 429 },
    );
  }

  try {
    // Before the files it names, so there is no moment when they could be left
    // behind with nothing to say that they are there.
    if (capsule) await lookAgain(token, tomorrow(made), files);
    // An ordinary gift's song is the one thing in it that no rule clears away.
    else if (song) await lookAgain(token, closes, [song.key]);
    // All are waited for even if one fails: a file still on its way when the
    // others are given up on would arrive after everything had been deleted.
    const stored = await Promise.allSettled([
      putObject(photoKey, bytes, type),
      voice && voiceKey ? putObject(voiceKey, voice.bytes, voice.kept.type) : null,
      song ? putObject(song.key, song.bytes, song.type) : null,
    ]);
    for (const s of stored) if (s.status === "rejected") throw s.reason;
    // Last. Until this is written there is no gift, only files.
    await writeGift({
      v: RECORD_VERSION,
      token,
      createdAt: new Date(made).toISOString(),
      expiresAt: new Date(closes).toISOString(),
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
      secret,
      voice: voice && voiceKey ? { key: voiceKey, ...voice.kept } : null,
      music,
      capsule,
    });
  } catch (err) {
    refund(EVERYONE);
    await removeFiles(files);
    throw err;
  }

  // The manage key is returned exactly once and stored only as a hash. If
  // the sender loses it they can no longer revoke the gift, which is the
  // price of not having accounts.
  return NextResponse.json(
    { token, manageKey, lasts: closes - made, opensAt: capsule?.opensAt ?? null },
    { status: 201 },
  );
}

/**
 * The song: part of one from the catalogue that can really be played, or a
 * part that was cut on the sender's own device.
 *
 * What the browser found out about the file is not taken on trust. It is opened
 * again here, and whatever was written inside it is left out of what is kept.
 */
async function readSong(raw: unknown, file: FormDataEntryValue | null, place: string | null) {
  const no = (error: string, status: number) => NextResponse.json({ error }, { status });
  const said = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (file === null) {
    const entry = entryOf(said.track);
    if (!entry) return no("That song is not one we know.", 400);
    if (said.provider === "spotify") {
      // What it is called there is ours to say. The page only says that it is Spotify's.
      if (!entry.spotify) return no("That song cannot be played here yet. Choose another.", 409);
      const { start, length, of } = (said.part && typeof said.part === "object" ? said.part : {}) as Record<string, unknown>;
      const part = readPart(start, length, of);
      if (said.part !== undefined && !part) return no(`Choose a part of the song, up to ${CLIP.most} seconds long.`, 400);
      return { music: { kind: "spotify" as const, id: entry.id, track: entry.spotify, part }, song: null };
    }
    if (said.provider !== undefined && said.provider !== "library") return no("That is not somewhere a song can be played from.", 400);
    const terms = termsOf(entry, await openTerms(place));
    if (!terms) return no("That song cannot be played here yet. Choose another.", 409);
    const clip = readClip(said.start, said.length, terms.seconds);
    if (!clip) return no(`Choose a part of the song, up to ${CLIP.most} seconds long.`, 400);
    return { music: { kind: "track" as const, id: entry.id, ...clip }, song: null };
  }
  if (!(file instanceof Blob) || file.size === 0) return no("The song is empty.", 400);
  if (file.size > MUSIC.bytes) return no("That song is too large.", 413);
  if (said.mine !== true) return no("Say that the song is yours to share, or choose another.", 400);
  const whole = new Uint8Array(await file.arrayBuffer());
  const heard = sniffMusic(whole);
  if (!heard) return no("That song is not one that can be played.", 415);
  const seconds = heard.seconds ?? Number(said.seconds);
  if (!(seconds > 0)) return no("The song is empty.", 400);
  // A file is a whole number of frames, and a part is not.
  if (seconds > CLIP.most + 0.5) return no(`The part of a song can be ${CLIP.most} seconds at most.`, 413);
  const bytes = withoutTags(whole, heard.type);
  if (!bytes) return no("That song has something in it besides music that could not be taken out. Choose another.", 415);
  const song = { key: newSongKey(), bytes, type: heard.type };
  return {
    music: { kind: "own" as const, key: song.key, type: heard.type, seconds: Math.min(MUSIC.seconds, seconds), title: songTitle(said.title) },
    song,
  };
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
      "x-gift-minutes": String(LIFETIME_MINUTES),
      "x-gift-capsule-days": String(capsuleMaxDays()),
      "x-gift-capsule-open-days": String(capsuleOpenDays()),
    },
  });
}
