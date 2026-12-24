"use client";

/**
 * The letter, once it is out.
 *
 * It went into the envelope folded in three, so it is unfolded in three: the
 * top third lifts away from you, then the bottom third drops. Each third is a
 * window onto the same sheet, with blank paper on its back, and when all three
 * are flat they are pixel for pixel the letter underneath — which is then
 * shown in their place. What is left on the page is one ordinary piece of
 * text, that can be selected, zoomed and read aloud.
 */

import { shown, type GiftConfig } from "@/lib/gift/types";

function Sheet({ gift }: { gift: GiftConfig }) {
  return (
    <div className="letter-sheet">
      <p className="letter-salut">{shown(gift, "recipient")},</p>
      <div className="letter-body">
        {shown(gift, "letterMessage")
          .split(/\n{2,}/)
          .map((para, i) => (
            <p key={i}>{para}</p>
          ))}
      </div>
      <p className="letter-sign">{shown(gift, "sender")}</p>
      <span className="letter-crease letter-crease-top" aria-hidden="true" />
      <span className="letter-crease letter-crease-bottom" aria-hidden="true" />
    </div>
  );
}

export function Letter({ gift }: { gift: GiftConfig }) {
  return (
    <div className="letter" data-letter-open>
      <div className="letter-real" data-letter-real>
        <Sheet gift={gift} />
      </div>
      <div className="letter-folds" data-letter-folds aria-hidden="true">
        {(["mid", "top", "low"] as const).map((third) => (
          <div key={third} className={`fold fold-${third}`} data-fold={third}>
            <div className="fold-front">
              <Sheet gift={gift} />
              <i className="fold-shade" />
            </div>
            <div className="fold-back" />
          </div>
        ))}
      </div>
    </div>
  );
}
