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
import { readGift } from "@/lib/gift/store";
import { giftState } from "@/lib/gift/record";
import { holdsPass } from "@/lib/gift/unlock";
import { storageReady } from "@/lib/storage/r2";
import { HostedGift } from "@/components/gift/HostedGift";
import { GiftClosed } from "@/components/gift/GiftClosed";
import { PassGate } from "@/components/gift/PassGate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };

/** Read once per request, though the metadata and the page both ask. */
const look = cache(async (token: string) => {
  if (!storageReady()) return { record: null, state: "missing" as const };
  try {
    const record = await readGift(token);
    return { record, state: giftState(record) };
  } catch {
    return { record: null, state: "unreachable" as const };
  }
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const { record, state } = await look(token);
  if (!record || state !== "ok") {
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
  const description = "Someone made you a picture out of the words “I love you”.";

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

export default async function HostedGiftPage({ params }: Params) {
  const { token } = await params;
  const { record, state } = await look(token);
  if (state !== "ok" || !record) return <GiftClosed reason={state === "ok" ? "missing" : state} />;

  if (record.passHash && !(await holdsPass(token))) {
    // No name before the code. Handing it over on the locked page would
    // give away most of what the passcode is there to keep.
    return <PassGate token={token} />;
  }

  return (
    <HostedGift
      token={token}
      gift={record.gift}
      framing={record.framing}
      colour={record.colour}
      crop={record.crop}
    />
  );
}
