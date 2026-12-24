"use client";

/**
 * The letter, once it is out and unfolded.
 *
 * A letter that has been in an envelope has been folded in three, so it
 * opens with two creases across it and it opens from the middle outwards.
 * Both are here: the creases are real gradients that stay faintly visible
 * afterwards, and the panels swing on their own hinges.
 */

import { forwardRef } from "react";
import { shown, type GiftConfig } from "@/lib/gift/types";

export const Letter = forwardRef<HTMLDivElement, { gift: GiftConfig; className?: string }>(
  function Letter({ gift, className = "" }, ref) {
    return (
      <div ref={ref} className={`letter ${className}`} data-letter-open>
        <div className="letter-sheet">
          <div className="letter-crease letter-crease-top" aria-hidden="true" />
          <div className="letter-crease letter-crease-bottom" aria-hidden="true" />

          <p className="letter-salut">{shown(gift, "recipient")},</p>
          <div className="letter-body">
            {shown(gift, "letterMessage")
              .split(/\n{2,}/)
              .map((para, i) => (
                <p key={i}>{para}</p>
              ))}
          </div>
          <p className="letter-sign">{shown(gift, "sender")}</p>
        </div>
      </div>
    );
  },
);
