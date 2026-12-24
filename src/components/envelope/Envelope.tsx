"use client";

/**
 * The envelope.
 *
 * Five sheets of paper in the order they are really in: the lined back, the
 * letter, the pocket folded up around it, and the flap over everything, held
 * down by wax. The paper itself is made ahead of time (tools/bake-envelope.mjs)
 * and arrives as pictures; what happens here is only where each sheet is.
 *
 * Which sheet is in front is decided by plain stacking order and not by 3D
 * depth. Browsers disagree about sorting intersecting planes — Safari most of
 * all — and an envelope never needs it: nothing in it ever passes *through*
 * anything. The one exception is the flap, which starts in front of the letter
 * and ends behind it. It changes places while it is edge-on, when there is
 * nothing of it to see.
 *
 * The flap is a chain of narrow strips, each hinged to the one before, so that
 * it can bend as it is lifted. Paper held at one edge never moves as a board.
 */

import { WaxSeal } from "./WaxSeal";
import { shown, type GiftConfig } from "@/lib/gift/types";
import type { ReactNode } from "react";

export const FLAP_STRIPS = 6;

/** First letter as a person would count it, so an accent or a flag survives. */
function initialOf(gift: GiftConfig): string {
  const name = gift.sender.trim();
  return (name ? [...name.normalize("NFC")][0] : "L").toLocaleUpperCase();
}

function Strip({ at, tone }: { at: number; tone: string }): ReactNode {
  if (at >= FLAP_STRIPS) return null;
  const n = FLAP_STRIPS;
  // Each strip is a window onto the one picture, a hair taller than its share,
  // so that the next one overlaps it instead of leaving a seam.
  const slice = (index: number, spare: string) => ({
    height: `calc((100% - var(--lap)) * ${n})`,
    top: `calc((100% - var(--lap)) * ${-index} + ${spare})`,
  });
  return (
    <div className="flap-strip" data-strip={at}>
      <div className="flap-face">
        <i
          style={{
            ...slice(at, "0px"),
            backgroundImage: `url(/envelope/${tone}-flap.webp)`,
          }}
        />
      </div>
      <div className="flap-face flap-back">
        <i
          style={{
            ...slice(n - 1 - at, "var(--lap)"),
            backgroundImage: `url(/envelope/${tone}-lining.webp)`,
          }}
        />
        <b
          className="flap-dim"
          style={{ ...slice(n - 1 - at, "var(--lap)"), maskImage: `url(/envelope/${tone}-lining.webp)` }}
        />
      </div>
      <Strip at={at + 1} tone={tone} />
    </div>
  );
}

function Sheet({ src, className }: { src: string; className: string }) {
  return (
    // Fixed artwork in its final format and size; an optimiser would only
    // stand between the envelope and its paper.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/envelope/${src}.webp`} className={className} alt="" draggable={false} decoding="async" />
  );
}

export function Envelope({
  gift,
  onOpen,
  interactive = false,
}: {
  gift: GiftConfig;
  onOpen?: () => void;
  interactive?: boolean;
}) {
  const tone = gift.paper;
  return (
    <div className="env">
      <div className="env-ground" data-env-ground aria-hidden="true" />
      <div className="env-body" data-env-body>
        <Sheet src={`${tone}-inside`} className="env-sheet env-inside" />

        <div className="env-flap" data-flap aria-hidden="true">
          <Strip at={0} tone={tone} />
        </div>

        <div className="env-letter" data-letter aria-hidden="true">
          <span className="env-letter-fold" />
        </div>

        <div className="env-front">
          <Sheet src={`${tone}-pocket`} className="env-sheet" />
          <Sheet src="cast" className="env-cast" />
          <div className="env-hand">
            <p className="env-to">{shown(gift, "recipient")}</p>
            <p className="env-note">{shown(gift, "envelopeMessage")}</p>
            <p className="env-from">{shown(gift, "sender")}</p>
          </div>
        </div>

        <div className="env-seal" data-seal>
          <WaxSeal tone={gift.wax} art={gift.stamp} initial={initialOf(gift)} />
        </div>
      </div>

      {interactive ? (
        <button type="button" className="env-hit" onClick={onOpen}>
          <span className="sr-only">Open your letter</span>
        </button>
      ) : null}
    </div>
  );
}
