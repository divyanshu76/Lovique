"use client";

/**
 * The whole experience, on one screen.
 *
 * There is no separate landing page and editor. The picture is mounted once and
 * never unmounted, because building the glyph atlas and laying out ten thousand
 * words costs real time and the visitor should pay it once, while they are
 * reading the headline — not again at the moment they choose a photograph. Only
 * the panel beside it changes.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { PortraitStage } from "@/components/live-preview/PortraitStage";
import { PhotoPicker } from "@/components/photo-upload/PhotoPicker";
import { PhotoCropper } from "@/components/photo-cropper/PhotoCropper";
import { StyleToggle } from "@/components/style-selector/StyleToggle";
import { FramingSelector } from "@/components/framing-selector/FramingSelector";
import { TitleField, TITLE_DEFAULT } from "@/components/custom-title/TitleField";
import { Hero } from "@/components/hero/Hero";
import { motion } from "motion/react";
import { PANEL, RISE, STAGGER, useStill } from "@/components/ui/motion";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { BrandHeader } from "@/components/brand/BrandHeader";

/*
  The butterflies bring Three.js with them, and a second WebGL context. Neither
  belongs in the bundle that has to get a photograph on screen, so the whole
  atmosphere is fetched separately and only once the portrait is drawing — see
  `atmosphereUp` below.
*/
const Atmosphere = dynamic(() => import("@/components/atmosphere/Atmosphere"), {
  ssr: false,
});
import { Button, GiftIcon, PhotoIcon, ReplayIcon, buttonClass } from "@/components/ui/Button";
import { GiftCreator } from "@/components/gift/GiftCreator";
import { GiftExperience } from "@/components/gift/GiftExperience";
import { GIFT_DEFAULT, shown, type GiftConfig } from "@/lib/gift/types";
import { usePortrait } from "@/hooks/usePortrait";
import { loadSamplePhoto } from "@/lib/image-processing/sample-photo";
import {
  decodePhoto,
  releasePhoto,
  PhotoError,
  type DecodedPhoto,
} from "@/lib/image-processing/decode";
import { IDENTITY_CROP, type CropTransform } from "@/lib/image-processing/sampler";
import { DEFAULT_FRAMING, framingOf, type FramingId } from "@/lib/framing";
import type { StyleMode } from "@/lib/typography-engine/types";

const SAMPLE_ALT =
  "A couple in a field of cosmos flowers at sunset, redrawn entirely out of " +
  "the words “I love you” written in many languages.";

const DEMO_ALT =
  "A sample: two people leaning together, drawn entirely out of the words " +
  "“I love you” written in many languages.";

/** How long the stage takes to fade back in after the picture is replaced. */

export function LovePhoto() {
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null);
  const [crop, setCrop] = useState<CropTransform>(IDENTITY_CROP);
  const [pending, setPending] = useState<DecodedPhoto | null>(null);
  const [style, setStyle] = useState<StyleMode>("warm");
  const [framing, setFraming] = useState<FramingId>(DEFAULT_FRAMING);
  const [title, setTitle] = useState(TITLE_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  /*
    Three rooms, one engine. "studio" is the picture and its controls;
    "wrap" is the envelope being written; "preview" is the sender opening
    their own gift — and because that happens in the tab that chose the
    photograph, their preview is the real thing, photograph and all. The
    link they hand on carries only the words.
  */
  const [room, setRoom] = useState<"studio" | "wrap" | "preview">("studio");
  const [gift, setGift] = useState<GiftConfig>(GIFT_DEFAULT);
  /*
    Whether a photograph of the visitor's own has replaced the sample.

    This was a ref, read during render to decide whether to show the gift
    controls. It happened to work: the only place that flipped it also called
    two state setters, so a render followed. That is luck, not a guarantee —
    a ref change on its own renders nothing — so it is state.
  */
  const [started, setStarted] = useState(false);
  // Whether the landing picture is a real photograph or the drawn stand-in.
  // Only the wording changes; the renderer cannot tell the difference.
  const [sampleIsPhoto, setSampleIsPhoto] = useState(false);

  const aspect = framingOf(framing).aspect;
  const portrait = usePortrait(photo, crop, style, framing);

  // The sample picture, so the page has something to be made of before the
  // visitor has chosen anything.
  useEffect(() => {
    let dropped = false;
    loadSamplePhoto().then((sample) => {
      if (dropped) {
        releasePhoto(sample);
        return;
      }
      setPhoto(sample);
      setSampleIsPhoto(sample.photographic);
    });
    return () => {
      dropped = true;
    };
  }, []);

  // Replacing the picture, or reshaping it, is a cut — so soften it. The class
  // goes on for a single frame, which drops the stage to a quarter opacity, and
  // taking it off again lets CSS carry it back up. One state change, no timers
  // in flight, and nothing to clean up if the visitor keeps clicking.
  const firstPicture = useRef(true);
  useEffect(() => {
    if (!photo) return;
    if (firstPicture.current) {
      firstPicture.current = false;
      return;
    }
    setSwapping(true);
    const raf = requestAnimationFrame(() => setSwapping(false));
    return () => cancelAnimationFrame(raf);
  }, [photo, aspect]);

  const choose = useCallback(async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const decoded = await decodePhoto(file);
      setPending((old) => {
        if (old) releasePhoto(old);
        return decoded;
      });
    } catch (err) {
      setError(
        err instanceof PhotoError
          ? err.message
          : "That photo could not be opened. Try a JPEG, PNG or WebP.",
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const use = useCallback(
    (next: CropTransform) => {
      if (!pending) return;
      setPhoto((old) => {
        if (old && started) releasePhoto(old);
        return pending;
      });
      setStarted(true);
      setCrop(next);
      setPending(null);
    },
    [pending, started],
  );

  /*
    Hold the garden back until the picture is up.

    Both want a WebGL context and the first frame of the portrait is the one the
    visitor is actually waiting for, so the air waits its turn. In practice
    that is about a second, and the page is wearing its wash meanwhile.
  */
  const [atmosphereUp, setAtmosphereUp] = useState(false);
  useEffect(() => {
    if (!portrait.state.ready || atmosphereUp) return;
    const id = window.setTimeout(() => setAtmosphereUp(true), 120);
    return () => window.clearTimeout(id);
  }, [portrait.state.ready, atmosphereUp]);

  useEffect(() => {
    return () => {
      // Safe on the drawn stand-in too: releasePhoto only closes a real bitmap.
      releasePhoto(photo);
      releasePhoto(pending);
    };
    // Only on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const still = useStill();

  return (
    <div className="page">
      {atmosphereUp ? (
        <>
          <Atmosphere />
          <CornerBranch corner="top-left" />
          <CornerBranch corner="top-right" />
          <CornerBranch corner="bottom-right" />
        </>
      ) : null}

      <BrandHeader />

      {room === "preview" ? (
        <GiftExperience
          gift={gift}
          onReveal={portrait.playFrom}
          onReplay={portrait.replay}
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
              swapping={swapping}
              holdProps={portrait.holdProps}
              description="Your photograph, redrawn entirely out of the words “I love you” in many languages."
            />
          }
        />
      ) : null}

      {room === "wrap" ? (
        <main className="lv lv-wide">
          <div className="panel">
            <div className="flex items-center justify-between gap-3">
              <h2 className="label">Wrap it as a gift</h2>
              <Button variant="quiet" onClick={() => setRoom("studio")} className="btn-compact">
                Back to the picture
              </Button>
            </div>
            <GiftCreator
              initial={{ ...gift, portraitTitle: title }}
              photo={photo}
              crop={crop}
              framing={framing}
              colour={style}
              onPreview={(next) => {
                setGift(next);
                setRoom("preview");
              }}
            />
          </div>
        </main>
      ) : null}

      {room === "studio" ? (
      <main className="lv">
        <motion.div
          className="contents"
          variants={PANEL}
          initial={still ? false : "hidden"}
          animate="shown"
        >
        <PortraitStage
          stageRef={portrait.stageRef}
          canvasRef={portrait.canvasRef}
          line1Ref={portrait.line1Ref}
          line2Ref={portrait.line2Ref}
          hintRef={portrait.hintRef}
          tagRef={portrait.tagRef}
          state={portrait.state}
          title={title.trim() || TITLE_DEFAULT}
          aspect={aspect}
          swapping={swapping}
          holdProps={portrait.holdProps}
          description={
            started
              ? "Your photograph, redrawn entirely out of the words “I love you” in many languages."
              : sampleIsPhoto
                ? SAMPLE_ALT
                : DEMO_ALT
          }
        />
        </motion.div>

        <motion.div
          className="panel"
          variants={PANEL}
          initial={still ? false : "hidden"}
          animate="shown"
          transition={{ delay: 0.22 }}
        >
          {started ? (
            <motion.div
              className="contents"
              variants={STAGGER}
              initial={still ? false : "hidden"}
              animate="shown"
            >
              <motion.div variants={RISE} className="contents">
                <TitleField value={title} onChange={setTitle} />
              </motion.div>
              <motion.div variants={RISE} className="contents">
                <FramingSelector value={framing} onChange={setFraming} />
              </motion.div>
              <motion.div variants={RISE} className="contents">
                <StyleToggle value={style} onChange={setStyle} />
              </motion.div>

              <motion.div variants={RISE} className="flex flex-wrap gap-3">
                <PhotoPicker
                  onPick={choose}
                  disabled={busy}
                  className={buttonClass("soft", "btn-compact flex-1")}
                >
                  <PhotoIcon />
                  {busy ? "Opening…" : "New photo"}
                </PhotoPicker>
                <Button
                  variant="soft"
                  icon={<ReplayIcon />}
                  onClick={portrait.replay}
                  className="btn-compact flex-1"
                >
                  Play again
                </Button>
              </motion.div>

              <motion.div variants={RISE} className="contents">
                <Button
                  variant="primary"
                  icon={<GiftIcon />}
                  onClick={() => {
                    setGift((g) => ({ ...g, portraitTitle: title }));
                    setRoom("wrap");
                  }}
                >
                  Wrap it as a gift
                </Button>
              </motion.div>

              <motion.p variants={RISE} className="text-sm leading-relaxed text-[var(--ink-2)]">
                {portrait.state.languages} languages on this device. Your photo never
                leaves it.
              </motion.p>
            </motion.div>
          ) : (
            <Hero
              languages={portrait.state.languages}
              busy={busy}
              onPick={choose}
              onReplay={portrait.replay}
            />
          )}

          {error ? (
            <p role="alert" className="text-sm text-[#ffb4c8]">
              {error}
            </p>
          ) : null}
        </motion.div>
      </main>
      ) : null}

      {pending ? (
        <PhotoCropper
          photo={pending}
          aspect={aspect}
          onUse={use}
          onCancel={() => {
            releasePhoto(pending);
            setPending(null);
          }}
        />
      ) : null}
    </div>
  );
}
