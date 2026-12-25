"use client";

/**
 * What a link opens when its words are in the address.
 *
 * Such a link has no photograph in it, and there is nowhere this page could
 * get one from. It used to put the site's own example in the gap, which looked
 * exactly like a gift whose picture had been swapped for a stranger's. Now the
 * example is only for somebody who came with no link at all.
 *
 * In that case the portrait engine is started here and handed to the
 * experience, so it can build while the envelope is still sealed. That
 * separation is the point: the engine builds its atlas and lays out its words
 * on its own schedule, and the envelope sequence is only allowed to decide
 * *when* the picture is shown, never how it is made.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { GiftClosed } from "@/components/gift/GiftClosed";
import { SmallPrint } from "@/components/brand/SmallPrint";
import { GiftExperience } from "@/components/gift/GiftExperience";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { usePortrait, type PortraitHandle } from "@/hooks/usePortrait";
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
  // The hash is only readable in the browser, so the first paint is a sealed
  // envelope with nobody's name on it and what the link holds arrives a tick
  // later. Reading it in an effect is what keeps hydration honest.
  const [link, setLink] = useState<GiftConfig | "broken" | "example" | null>(null);
  const [portrait, setPortrait] = useState<PortraitHandle | null>(null);

  useEffect(() => {
    const read = () => setLink(giftFromLocation() ?? "example");
    read();
    // One gift opened after another in the same tab changes only the hash.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const example = link === "example";
  const ready = example ? portrait !== null && portrait.state.ready : link !== null;
  const [atmosphereUp, setAtmosphereUp] = useState(false);
  useEffect(() => {
    if (!ready || atmosphereUp) return;
    const id = window.setTimeout(() => setAtmosphereUp(true), 120);
    return () => window.clearTimeout(id);
  }, [ready, atmosphereUp]);

  if (link === "broken") return <GiftClosed reason="missing" />;
  return (
    <div className="page">
      {atmosphereUp ? (
        <>
          <Atmosphere />
          <CornerBranch corner="top-left" />
          <CornerBranch corner="bottom-right" />
        </>
      ) : null}

      {example ? <ExamplePicture onChange={setPortrait} /> : null}

      {/* The one envelope throughout, so that reading the link changes the name
          on it and nothing else. */}
      <GiftExperience
        gift={link === null || example ? GIFT_DEFAULT : link}
        portrait={example ? portrait : null}
        description="A photograph redrawn entirely out of the words “I love you” in many languages."
      />
      <SmallPrint />
    </div>
  );
}

/** The site's own photograph, and the engine that draws it. Shows nothing itself. */
function ExamplePicture({ onChange }: { onChange: (portrait: PortraitHandle | null) => void }) {
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);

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
  useEffect(() => {
    onChange(portrait);
    return () => onChange(null);
  }, [portrait, onChange]);
  return null;
}
