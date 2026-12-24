"use client";

/**
 * What the recipient opens.
 *
 * The portrait engine is started here and handed to the experience, so it can
 * build while the envelope is still sealed. That separation is
 * the point: the engine builds its atlas and lays out its words on its own
 * schedule, and the envelope sequence is only allowed to decide *when* the
 * picture is shown, never how it is made.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { GiftExperience } from "@/components/gift/GiftExperience";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { usePortrait } from "@/hooks/usePortrait";
import { loadSamplePhoto } from "@/lib/image-processing/sample-photo";
import { releasePhoto, type DecodedPhoto } from "@/lib/image-processing/decode";
import { IDENTITY_CROP } from "@/lib/image-processing/sampler";
import { DEFAULT_FRAMING } from "@/lib/framing";
import { giftFromLocation } from "@/lib/gift/share";
import { GIFT_DEFAULT, type GiftConfig } from "@/lib/gift/types";

const Atmosphere = dynamic(() => import("@/components/atmosphere/Atmosphere"), {
  ssr: false,
});

export function GiftPage() {
  // The hash is only readable in the browser, so the first paint is the
  // default gift and the sender's words arrive a tick later. Reading it in
  // an effect rather than during render is what keeps hydration honest.
  const [gift, setGift] = useState<GiftConfig>(GIFT_DEFAULT);
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);

  useEffect(() => {
    // The extra render is the whole point: the server cannot know the hash,
    // so the first paint must match it and the sender's words arrive after.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGift(giftFromLocation() ?? GIFT_DEFAULT);
  }, []);

  useEffect(() => {
    let dropped = false;
    loadSamplePhoto().then((sample) => {
      if (dropped) {
        releasePhoto(sample);
        return;
      }
      setPhoto(sample);
    });
    return () => {
      dropped = true;
    };
  }, []);

  const portrait = usePortrait(photo, IDENTITY_CROP, "warm", DEFAULT_FRAMING);

  const [atmosphereUp, setAtmosphereUp] = useState(false);
  useEffect(() => {
    if (!portrait.state.ready || atmosphereUp) return;
    const id = window.setTimeout(() => setAtmosphereUp(true), 120);
    return () => window.clearTimeout(id);
  }, [portrait.state.ready, atmosphereUp]);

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
      />
    </div>
  );
}
