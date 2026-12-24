"use client";

/**
 * Warm ivory or full colour.
 *
 * Warm ivory lights every word from the same warm source; full colour gives
 * each word the hue of the pixel it stands on. Both read the same tone map, so
 * the picture's contrast is identical and only its colour changes.
 */

import { SegmentedControl, type SegmentOption } from "@/components/ui/SegmentedControl";
import type { StyleMode } from "@/lib/typography-engine/types";

export const STYLES: readonly SegmentOption<StyleMode>[] = [
  // The hints do not repeat the label: it is already read out before them.
  { id: "warm", label: "Warm ivory", hint: "one light, candle-coloured" },
  { id: "colour", label: "Full colour", hint: "each word takes its colour from the photo" },
];

export function StyleToggle({
  value,
  onChange,
}: {
  value: StyleMode;
  onChange: (next: StyleMode) => void;
}) {
  return (
    <div>
      <span className="label">Colour</span>
      <div className="mt-2">
        <SegmentedControl label="Colour" options={STYLES} value={value} onChange={onChange} />
      </div>
    </div>
  );
}
