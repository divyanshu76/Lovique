"use client";

/**
 * React's side of the portrait.
 *
 * Deliberately thin. The render loop, the clock and the pointer live in
 * `scene.ts`; this hands it a place to draw, tells it what was chosen, and
 * passes back the handful of facts the interface needs. No per-frame value
 * ever becomes React state.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PortraitScene, type Captions, type PortraitState } from "@/lib/typography-engine/scene";
import { framingOf, type FramingId } from "@/lib/framing";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { StyleMode } from "@/lib/typography-engine/types";

export type { PortraitState };

/** Everything a stage needs in order to frame the picture. */
export interface PortraitHandle {
  state: PortraitState;
  stageRef: (el: HTMLDivElement | null) => void;
  line1Ref: (el: HTMLElement | null) => void;
  line2Ref: (el: HTMLElement | null) => void;
  hintRef: (el: HTMLElement | null) => void;
  tagRef: (el: HTMLElement | null) => void;
  replay: () => void;
  playFrom: (seconds: number) => void;
  animate: (seconds: number) => void;
  sleep: (asleep: boolean) => void;
}

export function usePortrait(
  photo: DecodedPhoto | null,
  crop: CropTransform,
  colour: StyleMode,
  framing: FramingId,
): PortraitHandle {
  const aspect = framingOf(framing).aspect;
  const scene = useRef<PortraitScene | null>(null);
  const host = useRef<HTMLDivElement | null>(null);
  const captions = useRef<Captions>({ line1: null, line2: null, hint: null, tag: null });
  const asleep = useRef(false);
  // Only what the scene is born with; later changes arrive through effects.
  const first = useRef({ aspect, colour });

  const [state, setState] = useState<PortraitState>({
    ready: false,
    preparing: false,
    failed: null,
    chip: null,
    languages: 0,
    aspect,
    picture: 0,
    still: false,
  });

  useEffect(() => {
    const { aspect: a, colour: c } = first.current;
    const made = new PortraitScene(a, c === "colour" ? 1 : 0, captions.current, setState);
    scene.current = made;
    made.sleep(asleep.current);
    made.attach(host.current);
    return () => {
      made.dispose();
      scene.current = null;
    };
  }, []);

  // These run after the effect above, in the order written, so the scene is
  // always there by the time they look for it.
  useEffect(() => {
    if (photo) void scene.current?.setPhoto(photo, crop, aspect);
  }, [photo, crop, aspect]);

  useEffect(() => {
    scene.current?.setColour(colour === "colour" ? 1 : 0);
  }, [colour]);

  const stageRef = useCallback((el: HTMLDivElement | null) => {
    host.current = el;
    scene.current?.attach(el);
  }, []);
  const line1Ref = useCallback((el: HTMLElement | null) => void (captions.current.line1 = el), []);
  const line2Ref = useCallback((el: HTMLElement | null) => void (captions.current.line2 = el), []);
  const hintRef = useCallback((el: HTMLElement | null) => void (captions.current.hint = el), []);
  const tagRef = useCallback((el: HTMLElement | null) => void (captions.current.tag = el), []);

  const replay = useCallback(() => scene.current?.replay(), []);
  const playFrom = useCallback((s: number) => scene.current?.playFrom(s), []);
  const animate = useCallback((s: number) => scene.current?.animate(s), []);
  const sleep = useCallback((on: boolean) => {
    asleep.current = on;
    scene.current?.sleep(on);
  }, []);

  return useMemo(
    () => ({
      state, stageRef, line1Ref, line2Ref, hintRef, tagRef, replay, playFrom, animate, sleep,
    }),
    [state, stageRef, line1Ref, line2Ref, hintRef, tagRef, replay, playFrom, animate, sleep],
  );
}
