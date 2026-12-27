/**
 * The recipient's page for a hosted gift.
 *
 * Rendered on the server, because a social crawler reads the HTML and runs
 * none of the JavaScript — metadata written by a client effect would be
 * invisible to every one of them. The access checks are here for the same
 * reason they are on the photo route: so that a withdrawn gift is withdrawn
 * even for someone holding the link.
 */
import { cache } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { readGift } from "@/lib/gift/store";
import { giftState, type GiftRecord } from "@/lib/gift/record";
import { holdsPass } from "@/lib/gift/unlock";
import { storageReady } from "@/lib/storage/r2";
import { entryOf, termsOf } from "@/lib/music/catalogue";
import { readClip } from "@/lib/music/clip";
import { openTerms, placeOf } from "@/lib/music/library";
import { songAddress } from "@/lib/music/spotify";
import { BEFORE, PLAIN_COVER, type Soundtrack } from "@/lib/music/song";
import { HostedGift } from "@/components/gift/HostedGift";
import { GiftClosed } from "@/components/gift/GiftClosed";
import { PassGate } from "@/components/gift/PassGate";
import { CapsuleWait } from "@/components/extras/CapsuleWait";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

/** Read once per request, though the metadata and the page both ask. */
const look = cache(async (token: string) => {
  const now = Date.now();
  if (!storageReady()) return { record: null, state: "missing" as const, now };
  try {
    const record = await readGift(token);
    return { record, state: giftState(record, now), now };
  } catch {
    return { record: null, state: "unreachable" as const, now };
  }
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const { record, state } = await look(token);
  if (!record || (state !== "ok" && state !== "locked")) {
    return { title: "LOVIQUE", robots: { index: false, follow: false } };
  }

  /*
    The name only appears if the sender asked for it.

    The image was already gated on this and the title was not, which made
    the editor's checkbox a lie: it offers to put their name on the chat
    preview, and the name went into og:title either way. A link forwarded
    into a group chat would have shown it to everyone there.
  */
  const who = record.social ? record.gift.recipient.trim() : "";
  const title = who ? `${who}, a letter is waiting for you` : "A letter is waiting for you";
  const description = state === "locked" ? "Someone sealed this for you, to be opened on its day." : "Someone made you a picture out of the words “I love you”.";

  return {
    title,
    description,
    // A gift is never meant to be found by searching for it.
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "website",
      // Only present if the sender allowed it. Without that, the card falls
      // back to the generic one and shows nobody's face.
      ...(record.social ? {} : { images: [] }),
    },
    twitter: { card: record.social ? "summary_large_image" : "summary", title, description },
  };
}

/** What will be on the record player. Asked for only once the gift is open. */
async function soundtrackOf({ music, token, gift }: GiftRecord): Promise<Soundtrack | null> {
  if (!music) return null;
  const src = `/api/gift/${token}/music`;
  if (music.kind === "own") {
    const who = gift.sender.trim();
    return { title: music.title, line: who ? `Chosen by ${who}` : "Chosen for you", src, seconds: music.seconds, cover: PLAIN_COVER };
  }
  if (Object.hasOwn(BEFORE, music.id)) return { ...BEFORE[music.id], line: "A LOVIQUE original", cover: PLAIN_COVER };
  const entry = entryOf(music.id);
  if (music.kind === "spotify") {
    // As it is called there now, and if it has gone from the list the rest of the gift is as it was.
    if (!entry?.spotify) return null;
    return { title: entry.title, line: entry.by, src: songAddress(entry.spotify), seconds: 0, cover: entry.cover, spotify: entry.spotify, part: music.part };
  }
  const terms = entry && termsOf(entry, await openTerms(placeOf(await headers())));
  // Leave to play it may have ended since, or not be for where they are. Then there is no song, and the rest is as it was.
  if (!terms || !readClip(music.start, music.length, terms.seconds)) return null;
  return { title: entry.title, line: entry.by, src, seconds: music.length, cover: entry.cover };
}

export default async function HostedGiftPage({ params }: Params) {
  const { token } = await params;
  const { record, state, now } = await look(token);
  if (!record || (state !== "ok" && state !== "locked")) {
    return <GiftClosed reason={state === "ok" || state === "locked" ? "missing" : state} />;
  }

  if (record.passHash && !(await holdsPass(token))) {
    // No name before the code. Handing it over on the locked page would
    // give away most of what the passcode is there to keep.
    return <PassGate token={token} />;
  }

  if (state === "locked" && record.capsule) {
    // Everything the page may know, picked out one by one. The letter, the
    // names inside it and the fact that there is a voice are not among them.
    const { opensAt, zone, note } = record.capsule;
    return (
      <CapsuleWait
        token={token}
        now={now}
        waiting={{ opensAt, zone, note, recipient: record.gift.recipient.trim(), wax: record.gift.wax, stamp: record.gift.stamp }}
      />
    );
  }

  return (
    <HostedGift
      token={token}
      gift={record.gift}
      framing={record.framing}
      colour={record.colour}
      crop={record.crop}
      reveal={record.secret?.reveal ?? null}
      voice={record.voice && { seconds: record.voice.seconds, peaks: record.voice.peaks }}
      music={await soundtrackOf(record)}
    />
  );
}
