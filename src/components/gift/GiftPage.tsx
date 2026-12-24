"use client";

/**
 * What the recipient opens.
 *
 * The portrait engine is mounted here and handed to the experience as a
 * finished node, so the sequence never reaches into it. That separation is
 * the point: the engine builds its atlas and lays out its words on its own
 * schedule, and the envelope sequence is only allowed to decide *when* the
 * picture is shown, never how it is made.
 */

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { GiftExperience } from "@/components/gift/GiftExperience";
import { PortraitStage } from "@/components/live-preview/PortraitStage";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { usePortrait } from "@/hooks/usePortrait";
import { loadSamplePhoto } from "@/lib/image-processing/sample-photo";
import { releasePhoto, type DecodedPhoto } from "@/lib/image-processing/decode";
import { IDENTITY_CROP } from "@/lib/image-processing/sampler";
import { DEFAULT_FRAMING, framingOf } from "@/lib/framing";
import { giftFromLocation } from "@/lib/gift/share";
import { GIFT_DEFAULT, shown, type GiftConfig } from "@/lib/gift/types";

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
  const aspect = framingOf(DEFAULT_FRAMING).aspect;

  const [atmosphereUp, setAtmosphereUp] = useState(false);
  useEffect(() => {
    if (!portrait.state.ready || atmosphereUp) return;
    const id = window.setTimeout(() => setAtmosphereUp(true), 120);
    return () => window.clearTimeout(id);
  }, [portrait.state.ready, atmosphereUp]);

  useEffect(() => {
    return () => releasePhoto(photo);
    // Only on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reveal = useCallback((at: number) => portrait.playFrom(at), [portrait]);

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
        onReveal={reveal}
        onReplay={() => portrait.playFrom(0)}
        portrait={
          <PortraitStage
            stageRef={portrait.stageRef}
            canvasRef={portrait.canvasRef}
            line1Ref={portrait.line1Ref}
            line2Ref={portrait.line2Ref}
            hintRef={portrait.hintRef}
            tagRef={portrait.tagRef}
            state={portrait.state}
            title={shown(gift, "portraitTitle")}
            aspect={aspect}
            swapping={false}
            holdProps={portrait.holdProps}
            description="A photograph redrawn entirely out of the words “I love you” in many languages."
          />
        }
      />
    </div>
  );
}
