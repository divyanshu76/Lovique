"use client";

/**
 * Driving the portrait.
 *
 * This hook owns the render loop, the clock, and the pointer. It deliberately
 * does **not** put per-frame values into React state: at sixty frames a second
 * that would mean sixty renders a second of a tree that cannot usefully change
 * that often. The captions, the hint and the magnifier chip are moved by writing
 * to their DOM nodes directly through refs, and React is only told about things
 * that genuinely change — whether the picture is ready, which language is under
 * the finger, and whether anything went wrong.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { PortraitRenderer } from "@/lib/typography-engine/portrait-gl";
import {
  frameAt,
  restingFrame,
  typeSchedule,
  TIMELINE_END,
  type Frame,
} from "@/lib/typography-engine/timeline";
import { tonePhoto } from "@/lib/image-processing/tone";
import { framingOf, photoSize, type FramingId } from "@/lib/framing";
import { preloadPortraitFonts } from "@/lib/language-library/font-support";
import { sourceRectFor, type CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { StyleMode } from "@/lib/typography-engine/types";

export interface PortraitState {
  /** The picture has been built and the sequence is running. */
  ready: boolean;
  /** WebGL2 was unavailable, or the atlas could not be built. */
  failed: string | null;
  /** Language under the finger, while the magnifier is held. */
  chip: string | null;
  /** How many languages this device can actually show. */
  languages: number;
}

const reduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function usePortrait(
  photo: DecodedPhoto | null,
  crop: CropTransform,
  colour: StyleMode,
  framing: FramingId,
) {
  const aspect = framingOf(framing).aspect;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const line1Ref = useRef<HTMLParagraphElement | null>(null);
  const line2Ref = useRef<HTMLParagraphElement | null>(null);
  const hintRef = useRef<HTMLParagraphElement | null>(null);
  const tagRef = useRef<HTMLParagraphElement | null>(null);

  const engine = useRef<PortraitRenderer | null>(null);
  const started = useRef(0);
  const frameRef = useRef<Frame | null>(null);
  // Two values, not one: the target the controls set, and the value actually
  // being drawn, which chases it. Without the second the variants snap.
  const colourMix = useRef(colour === "colour" ? 1 : 0);
  const colourNow = useRef(colourMix.current);
  const holding = useRef<{ x: number; y: number } | null>(null);
  const holdMix = useRef(0);
  // Which photograph the clock was last started for. Choosing a new photo
  // replays the sequence; changing the framing recomposes without replaying,
  // because the visitor is comparing shapes and a restart would hide the answer.
  const clockFor = useRef<DecodedPhoto | null>(null);
  // The engine is built once, so the framing the constructor needs is read
  // through a ref rather than captured.
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  // The renderer is built asynchronously, after the fonts have loaded, so a
  // photograph chosen before that moment would otherwise be handed to nothing.
  // This flag is what re-runs the hand-over once the engine exists.
  const [engineReady, setEngineReady] = useState(false);

  const [state, setState] = useState<PortraitState>({
    ready: false,
    failed: null,
    chip: null,
    languages: 0,
  });

  // --- build the engine once the canvas exists -----------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const fit = () => {
      const box = stage.getBoundingClientRect();
      // Cap the backing store so a 3× phone does not ask the GPU for a
      // 12-megapixel surface it will only shrink again.
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = Math.max(1, Math.round(box.width * dpr));
      const h = Math.max(1, Math.round(box.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    fit();

    let renderer: PortraitRenderer;
    let raf = 0;
    let dead = false;
    const observer = new ResizeObserver(fit);

    // The atlas is rasterised once from whatever fonts are loaded at that
    // moment, so the faces have to be in memory first. See font-support.ts.
    preloadPortraitFonts().then(() => {
      if (dead) return;
      try {
        renderer = new PortraitRenderer(canvas, aspectRef.current);
      } catch (err) {
        setState((s) => ({
          ...s,
          failed:
            err instanceof Error && /WebGL2/.test(err.message)
              ? "This browser cannot draw the portrait \u2014 it needs WebGL 2."
              : "The portrait could not be built on this device.",
        }));
        return;
      }
      engine.current = renderer;
      started.current = performance.now();
      setState((s) => ({ ...s, languages: renderer.atlas.kept }));
      setEngineReady(true);
      observer.observe(stage);
      schedule = typeSchedule(renderer.atlas.words[0].text);
      raf = requestAnimationFrame(tick);
    });

    let schedule: number[] = [];
    const still = reduced();

    const tick = () => {
      const now = performance.now();
      const t = (now - started.current) / 1000;
      const frame = still
        ? restingFrame(renderer.tourSpots)
        : frameAt({ t, schedule, spots: renderer.tourSpots, start: renderer.layout.start });

      // Ease between the two colour variants rather than snapping: the words
      // change hue one by one as the ease sweeps the contrast curve. Settling
      // takes about half a second; within a thousandth it is simply done, so
      // the value never crawls toward the target forever.
      const target = colourMix.current;
      if (still) {
        colourNow.current = target;
      } else if (Math.abs(target - colourNow.current) < 0.001) {
        colourNow.current = target;
      } else {
        colourNow.current += (target - colourNow.current) * 0.09;
      }
      const shade = colourNow.current;
      frameRef.current = frame;

      // The magnifier overrides the automatic tour while a finger is down.
      const held = holding.current;
      holdMix.current += ((held ? 1 : 0) - holdMix.current) * 0.18;
      if (holdMix.current > 0.002) {
        const shown = { ...frame };
        if (held) {
          shown.spotX = held.x;
          shown.spotY = held.y;
        }
        shown.spot = Math.max(frame.spot * (1 - holdMix.current), holdMix.current);
        renderer.draw(shown, t, shade);
      } else {
        renderer.draw(frame, t, shade);
      }

      if (line1Ref.current) line1Ref.current.style.opacity = String(frame.line1);
      if (line2Ref.current) line2Ref.current.style.opacity = String(frame.line2);
      if (hintRef.current) {
        hintRef.current.dataset.on = String(frame.settled && !held && t < TIMELINE_END + 14);
      }
      raf = requestAnimationFrame(tick);
    };

    return () => {
      dead = true;
      setEngineReady(false);
      cancelAnimationFrame(raf);
      observer.disconnect();
      renderer?.dispose();
      engine.current = null;
    };
    // The engine is built once per mount; the photo and colour reach it through
    // refs and effects below, so it is never torn down mid-sequence.
  }, []);

  // --- hand the photograph over --------------------------------------------
  useEffect(() => {
    const renderer = engine.current;
    if (!renderer || !photo) return;

    // The words are rearranged first: the tone map that follows is cut to the
    // same shape, and the two must agree or the picture lands off its own frame.
    renderer.setFraming(aspect);

    const { w, h } = photoSize(aspect);
    const frame = document.createElement("canvas");
    frame.width = w;
    frame.height = h;
    const ctx = frame.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#15101f";
    ctx.fillRect(0, 0, w, h);
    const rect = sourceRectFor(photo.width, photo.height, w, h, crop);
    ctx.drawImage(
      photo.bitmap as CanvasImageSource,
      rect.sx, rect.sy, rect.sw, rect.sh,
      0, 0, w, h,
    );

    renderer.setPhoto(tonePhoto(frame, aspect));
    if (clockFor.current !== photo) {
      clockFor.current = photo;
      started.current = performance.now();
    }
    setState((s) => ({ ...s, ready: true }));
  }, [photo, crop, aspect, engineReady]);

  useEffect(() => {
    colourMix.current = colour === "colour" ? 1 : 0;
  }, [colour]);

  const replay = useCallback(() => {
    started.current = performance.now();
  }, []);

  /**
   * Starts the film part-way in.
   *
   * The picture opens on four and a half seconds of a word being typed over
   * black. That is right when the page is the picture — you watch it begin.
   * It is wrong when something else has just finished handing over, because
   * then the hand-off lands on an empty rectangle and reads as a failure to
   * load. The envelope uses this to arrive at the moment the words start
   * gathering into a face, which is the part worth being shown.
   */
  const playFrom = useCallback((seconds: number) => {
    started.current = performance.now() - seconds * 1000;
  }, []);

  // --- the magnifier --------------------------------------------------------
  const moveHold = useCallback((clientX: number, clientY: number) => {
    const renderer = engine.current;
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!renderer || !canvas || !frame) return;
    const box = canvas.getBoundingClientRect();
    const px = clientX - box.left;
    const py = clientY - box.top;
    const [wx, wy] = renderer.toWorld(px, py, frame);
    holding.current = { x: wx, y: wy };

    const word = renderer.wordAt(wx, wy);
    setState((s) => (s.chip === (word?.lang ?? null) ? s : { ...s, chip: word?.lang ?? null }));
    if (tagRef.current) {
      tagRef.current.style.transform =
        `translate(${px}px, ${Math.max(6, py - 86)}px) translateX(-50%)`;
    }
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Capturing keeps the magnifier alive when the finger slides off the
      // picture. It throws if the pointer is already gone, and that must not
      // take the gesture with it — the chip matters more than the capture.
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        /* pointer already released */
      }
      moveHold(e.clientX, e.clientY);
    },
    [moveHold],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (holding.current) moveHold(e.clientX, e.clientY);
    },
    [moveHold],
  );

  const endHold = useCallback(() => {
    holding.current = null;
    setState((s) => (s.chip === null ? s : { ...s, chip: null }));
  }, []);

  return {
    canvasRef,
    stageRef,
    line1Ref,
    line2Ref,
    hintRef,
    tagRef,
    state,
    replay,
    playFrom,
    holdProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endHold,
      onPointerCancel: endHold,
      onPointerLeave: endHold,
    },
  };
}
