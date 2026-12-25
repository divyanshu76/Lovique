"use client";

/**
 * The frame the picture is shown in, and the few things that sit on top of it.
 *
 * The canvas is not here. It belongs to the portrait scene, which places it
 * inside this element when the element appears and takes it back when it goes
 * — so moving between rooms moves one picture instead of building another.
 *
 * The captions are plain HTML rather than drawn text: they need to be
 * selectable, translatable and readable by a screen reader, and they change
 * while the picture does not.
 */

import type { CSSProperties, ReactNode } from "react";
import type { PortraitHandle } from "@/hooks/usePortrait";
import { MID_CAPTION } from "@/lib/typography-engine/playback";

export function PortraitStage({
  portrait,
  title,
  description,
  over,
}: {
  portrait: PortraitHandle;
  /** The visitor's own closing words. */
  title: string;
  /** Described to screen readers, since the canvas itself says nothing. */
  description: string;
  /** Laid over the picture, the same size. Beside it in the page and not inside
      it, so that touching this is not also touching the picture. */
  over?: ReactNode;
}) {
  const { state, stageRef, line1Ref, line2Ref, hintRef, tagRef } = portrait;
  return (
    <div className="stage-wrap">
      <div
        className="stage"
        ref={stageRef}
        data-preparing={state.preparing && state.ready}
        // The shape of the picture that is actually on the canvas, not the one
        // just asked for: the frame and the picture change in the same step.
        style={{ "--aspect": state.aspect } as CSSProperties}
      >
        <p className="sr-only">{description}</p>

        {/* Keyed by picture, so each new one lifts out of the dark once. */}
        {state.ready ? <span key={state.picture} className="stage-lift" aria-hidden="true" /> : null}

        {state.failed ? <p className="stage-failed">{state.failed}</p> : null}

        <p className="line" ref={line1Ref} style={{ opacity: 0 }}>
          {MID_CAPTION}
        </p>
        <p className="line" ref={line2Ref} style={{ opacity: 0 }}>
          {title}
        </p>

        <p
          className="tag"
          ref={tagRef}
          style={{ opacity: state.chip ? 1 : 0 }}
          aria-live="polite"
        >
          {state.chip ?? ""}
        </p>

        <p className="hint" ref={hintRef}>
          Touch and hold the photo
        </p>

        <p className="stage-busy" role="status" data-on={state.preparing || (!state.ready && !state.failed)}>
          {state.preparing || !state.ready ? "Turning the photo into words\u2026" : ""}
        </p>
      </div>
      {over ? (
        <div className="stage-over" style={{ "--aspect": state.aspect } as CSSProperties}>
          {over}
        </div>
      ) : null}
    </div>
  );
}
