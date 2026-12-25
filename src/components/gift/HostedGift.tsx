"use client";

/**
 * A gift whose photograph lives in storage rather than in the link.
 *
 * The difference from the link-only page is one fetch. The picture arrives
 * from a route on this origin that has already checked the token, so it can
 * be decoded and drawn to a canvas like any other photograph, and nothing
 * about where it is kept reaches this component.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/Button";
import { SmallPrint } from "@/components/brand/SmallPrint";
import { GiftClosed } from "@/components/gift/GiftClosed";
import { GiftExperience } from "@/components/gift/GiftExperience";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { usePortrait } from "@/hooks/usePortrait";
import { decodePhoto, releasePhoto, type DecodedPhoto } from "@/lib/image-processing/decode";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { FramingId } from "@/lib/framing";
import type { Reveal, VoiceCard } from "@/lib/gift/extras";
import type { GiftConfig } from "@/lib/gift/types";
import type { Soundtrack } from "@/lib/music/song";
import type { StyleMode } from "@/lib/typography-engine/types";

const Atmosphere = dynamic(() => import("@/components/atmosphere/Atmosphere"), {
  ssr: false,
});

export function HostedGift({
  token,
  gift,
  framing,
  colour,
  crop,
  reveal,
  voice,
  music,
}: {
  token: string;
  gift: GiftConfig;
  framing: FramingId;
  colour: StyleMode;
  crop: CropTransform;
  /** There is a hidden message, found this way. What it says is not here. */
  reveal: Reveal | null;
  voice: Omit<VoiceCard, "src"> | null;
  music: Soundtrack | null;
}) {
  const at = `/api/gift/${encodeURIComponent(token)}`;
  const secret = useMemo(() => reveal && { reveal, load: () => fetchSecret(`${at}/secret`) }, [reveal, at]);
  const card = useMemo(() => voice && { ...voice, src: `${at}/voice` }, [voice, at]);
  const closed = useCallback(async () => {
    const res = await fetch(at, { cache: "no-store" }).catch(() => null);
    return res?.status === 404 || res?.status === 410;
  }, [at]);
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);
  // Gone and unreachable are different things to be told. One is final; the
  // other is a train going through a tunnel.
  const [lost, setLost] = useState<"gone" | "expired" | "offline" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let dropped = false;
    const run = async () => {
      try {
        const res = await fetch(`/api/gift/${encodeURIComponent(token)}/photo`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const final = res.status >= 400 && res.status < 500 && res.status !== 429;
          if (!dropped) setLost(res.status === 410 ? "expired" : final ? "gone" : "offline");
          return;
        }
        const blob = await res.blob();
        const decoded = await decodePhoto(
          new File([blob], "gift", { type: blob.type || "image/jpeg" }),
        );
        if (dropped) {
          releasePhoto(decoded);
          return;
        }
        setPhoto(decoded);
      } catch {
        if (!dropped) setLost("offline");
      }
    };
    void run();
    return () => {
      dropped = true;
    };
  }, [token, attempt]);

  const portrait = usePortrait(photo, crop, colour, framing);

  const [atmosphereUp, setAtmosphereUp] = useState(false);
  useEffect(() => {
    if (!portrait.state.ready || atmosphereUp) return;
    const id = window.setTimeout(() => setAtmosphereUp(true), 120);
    return () => window.clearTimeout(id);
  }, [portrait.state.ready, atmosphereUp]);

  if (lost === "offline") {
    return (
      <div className="page gift-closed">
        <div className="gift-closed-card">
          <h1>The photograph did not arrive.</h1>
          <p>The gift is still here. The connection may have dropped on the way.</p>
          <Button
            onClick={() => {
              setLost(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (lost) return <GiftClosed reason={lost === "expired" ? "expired" : "missing"} />;

  return (
    <div className="page">
      {atmosphereUp ? (
        <>
          <Atmosphere />
          <CornerBranch corner="top-left" />
          <CornerBranch corner="bottom-right" />
        </>
      ) : null}

      <GiftExperience
        gift={gift}
        portrait={portrait}
        description="A photograph redrawn entirely out of the words “I love you” in many languages."
        secret={secret}
        voice={card}
        music={music}
        closed={closed}
      />
      <SmallPrint />
    </div>
  );
}

async function fetchSecret(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (res?.ok) return ((await res.json()) as { message: string }).message;
  throw new Error(
    res?.status === 410 || res?.status === 404
      ? "This gift has closed, and its message with it."
      : "The message did not arrive. The connection may have dropped.",
  );
}
