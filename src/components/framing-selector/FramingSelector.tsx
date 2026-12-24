"use client";

/**
 * How much of the photograph becomes the portrait.
 *
 * This is not a CSS container. Choosing a framing re-crops the source, re-runs
 * the tone map and re-lays the words, so 4:3 is genuinely a wider picture made
 * of more words — see lib/framing.ts.
 */

import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FRAMINGS, type FramingId } from "@/lib/framing";

export function FramingSelector({
  value,
  onChange,
}: {
  value: FramingId;
  onChange: (next: FramingId) => void;
}) {
  return (
    <div>
      <span className="label">Framing</span>
      <div className="mt-2">
        <SegmentedControl
          label="Framing"
          options={FRAMINGS.map((f) => ({ id: f.id, label: f.label, hint: f.hint }))}
          value={value}
          onChange={onChange}
        />
      </div>
    </div>
  );
}
