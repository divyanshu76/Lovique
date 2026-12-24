"use client";

/**
 * The envelope, as folded paper.
 *
 * Built out of CSS 3D rather than WebGL, and that is a considered choice,
 * not a shortcut: an envelope is four flat panels folded along three
 * creases. There is no curvature in it anywhere, so a renderer would buy
 * nothing but a second GL context — while CSS gives real perspective, real
 * depth sorting between the panels, and text that stays text, which matters
 * because the recipient's name is written on it.
 *
 * Layering is done with translateZ, in paper order: back, letter, flap,
 * pocket. The flap sits in front while it is closed and folds up and away
 * from the viewer; the letter is lifted toward the viewer as it is drawn
 * out, which is both what happens and what keeps it clear of the flap.
 */

import { forwardRef } from "react";
import { Stamp } from "./Stamp";
import { WaxSeal } from "./WaxSeal";
import { PAPER_TONES, shown, type GiftConfig } from "@/lib/gift/types";

export interface EnvelopeHandles {
  root: HTMLDivElement | null;
}

export const Envelope = forwardRef<
  HTMLDivElement,
  {
    gift: GiftConfig;
    /** Marks the seal broken so it can be flown apart in pieces. */
    broken?: boolean;
    onOpen?: () => void;
    interactive?: boolean;
    className?: string;
  }
>(function Envelope({ gift, broken = false, onOpen, interactive = false, className = "" }, ref) {
  const paper = PAPER_TONES[gift.paper];
  const initials = shown(gift, "sender")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("");

  return (
    <div
      ref={ref}
      className={`env ${className}`}
      style={
        {
          "--paper": paper.face,
          "--paper-fold": paper.fold,
        } as React.CSSProperties
      }
    >
      <div className="env-3d">
        {/* The body of the envelope: one sheet, seen from the front. */}
        <div className="env-panel env-back" />

        {/* The letter, tucked inside. The experience drives it out. */}
        <div className="env-letter" data-letter>
          <div className="env-letter-face" />
        </div>

        {/* The pocket: the two side flaps and the bottom one, folded in and
            overlapping. The seams between them are what you actually read as
            "this is an envelope". */}
        <div className="env-panel env-pocket">
          <div className="env-seam env-seam-left" />
          <div className="env-seam env-seam-right" />
          <div className="env-seam env-seam-bottom" />
        </div>

        {/* The face: who it is for, and what was written under it. */}
        <div className="env-face">
          <p className="env-to">{shown(gift, "recipient")}</p>
          <p className="env-note">{shown(gift, "envelopeMessage")}</p>
          <p className="env-from">— {shown(gift, "sender")}</p>
        </div>

        <Stamp art={gift.stamp} className="env-stamp" />

        {/* The mouth: the inside of the envelope, seen once the flap lifts.
            Darker, because it is in shadow, and lined — a lined envelope is
            the single cheapest signal of good stationery. */}
        <div className="env-mouth" aria-hidden="true">
          <div className="env-lining" />
        </div>

        {/* The flap, hinged along the top crease. Two faces, because once it
            folds back you are looking at its underside, and the underside of
            a flap is the gummed side, not the printed one. */}
        <div className="env-flap" data-flap>
          <div className="env-flap-face" />
          <div className="env-flap-back" />
          <div className="env-flap-lip" />
        </div>

        <div className="env-seal" data-seal>
          <WaxSeal tone={gift.wax} initials={initials} broken={broken} />
        </div>

      </div>

      {interactive ? (
        <button type="button" className="env-hit" onClick={onOpen}>
          <span className="sr-only">Open your letter</span>
        </button>
      ) : null}

      <div className="env-shadow" aria-hidden="true" />
    </div>
  );
});
