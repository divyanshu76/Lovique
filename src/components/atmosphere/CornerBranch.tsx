"use client";

/**
 * A flowering cherry branch, tucked into a corner.
 *
 * Two still images: the limb, and the blossom nearest you. They are painted
 * ahead of time by `tools/bake-branches.mjs`, which is where the growing and
 * the petals live now. All that happens here is a sway — two transforms the
 * compositor can carry out without repainting a pixel. On a phone it is a gust
 * every so often rather than a constant breeze, and never while scrolling.
 */

import { useEffect, useRef } from "react";
import { isScrolling, sceneryGap } from "@/lib/render/pulse";

type Corner = "top-left" | "top-right" | "bottom-right";

/** Out of step with each other, so the corners are never seen to nod together. */
const REST: Record<Corner, number> = {
  "top-left": 11_000,
  "top-right": 14_300,
  "bottom-right": 12_700,
};

export function CornerBranch({ corner }: { corner: Corner }) {
  const limb = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      !window.matchMedia("(pointer: coarse)").matches ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const gust = () => {
      const el = limb.current;
      if (!el || document.hidden || isScrolling() || sceneryGap(true) > 40) return;
      el.animate(
        ["rotate(0deg)", "rotate(0.9deg)", "rotate(-0.45deg)", "rotate(0.2deg)", "rotate(0deg)"].map(
          (transform) => ({ transform, easing: "ease-in-out" }),
        ),
        { duration: 4200 },
      );
    };
    const id = window.setInterval(gust, REST[corner]);
    return () => window.clearInterval(id);
  }, [corner]);

  return (
    <div className={`corner-branch corner-${corner}`} aria-hidden="true">
      <div ref={limb} className="branch-breeze">
        {(["far", "near"] as const).map((part) => (
          // Decoration at a fixed size, already in the right format: there is
          // nothing for an image optimiser to do to it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={part}
            src={`/branch/${corner}-${part}.webp`}
            className={`branch-${part}`}
            width={704}
            height={528}
            alt=""
            decoding="async"
            draggable={false}
          />
        ))}
      </div>
    </div>
  );
}
