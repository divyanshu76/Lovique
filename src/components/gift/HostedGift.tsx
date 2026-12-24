"use client";

/**
 * A gift whose photograph lives in storage rather than in the link.
 *
 * The difference from the link-only page is one fetch. The picture arrives
 * from a route on this origin that has already checked the token, so it can
 * be decoded and drawn to a canvas like any other photograph, and nothing
 * about where it is kept reaches this component.
 */

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { GiftExperience } from "@/components/gift/GiftExperience";
import { PortraitStage } from "@/components/live-preview/PortraitStage";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { usePortrait } from "@/hooks/usePortrait";
import { decodePhoto, releasePhoto, type DecodedPhoto } from "@/lib/image-processing/decode";
import type { CropTransform } from "@/lib/image-processing/sampler";
import { framingOf, type FramingId } from "@/lib/framing";
import { shown, type GiftConfig } from "@/lib/gift/types";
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
}: {
  token: string;
  gift: GiftConfig;
  framing: FramingId;
  colour: StyleMode;
  crop: CropTransform;
}) {
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let dropped = false;
    const run = async () => {
      try {
        const res = await fetch(`/api/gift/${encodeURIComponent(token)}/photo`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(String(res.status));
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
        if (!dropped) setLost(true);
      }
    };
    void run();
    return () => {
      dropped = true;
    };
  }, [token]);

  const portrait = usePortrait(photo, crop, colour, framing);
  const aspect = framingOf(framing).aspect;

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

  if (lost) {
    return (
      <div className="page gift-closed">
        <div className="gift-closed-card">
          <h1>This gift is no longer here.</h1>
          <p>The person who sent it may have taken it back, or the link may have expired.</p>
        </div>
      </div>
    );
  }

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
