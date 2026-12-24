"use client";

/**
 * The picture, and the few things that sit on top of it.
 *
 * Everything inside the stage is either the canvas or a caption over it. The
 * captions are plain HTML rather than drawn text: they need to be selectable,
 * translatable and readable by a screen reader, and they change while the
 * picture does not.
 *
 * The stage is given the framing's aspect ratio exactly, which is what
 * guarantees the whole portrait is always on screen — the renderer fills the
 * stage's height with the picture's height, so matching shapes means no crop.
 */

import type { CSSProperties } from "react";
import type { PortraitState } from "@/hooks/usePortrait";

export const MID_CAPTION = "I love you, in every language I could find";

export interface StageProps {
  stageRef: React.Ref<HTMLDivElement>;
  canvasRef: React.Ref<HTMLCanvasElement>;
  line1Ref: React.Ref<HTMLParagraphElement>;
  line2Ref: React.Ref<HTMLParagraphElement>;
  hintRef: React.Ref<HTMLParagraphElement>;
  tagRef: React.Ref<HTMLParagraphElement>;
  state: PortraitState;
  /** The visitor's own closing words. */
  title: string;
  /** Width ÷ height of the chosen framing. */
  aspect: number;
  /** True for a moment while the picture is being replaced, for the fade. */
  swapping: boolean;
  holdProps: React.DOMAttributes<HTMLDivElement>;
  /** Described to screen readers, since the canvas itself says nothing. */
  description: string;
}

export function PortraitStage({
  stageRef,
  canvasRef,
  line1Ref,
  line2Ref,
  hintRef,
  tagRef,
  state,
  title,
  aspect,
  swapping,
  holdProps,
  description,
}: StageProps) {
  return (
    <div className="stage-wrap">
      <div
        className="stage"
        ref={stageRef}
        data-swapping={swapping}
        style={{ "--aspect": aspect } as CSSProperties}
        {...holdProps}
      >
        <canvas ref={canvasRef} aria-hidden="true" />
        <p className="sr-only">{description}</p>

        {state.failed ? (
          <p className="absolute inset-0 grid place-items-center px-8 text-center text-[var(--ink-2)]">
            {state.failed}
          </p>
        ) : null}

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
      </div>
    </div>
  );
}
