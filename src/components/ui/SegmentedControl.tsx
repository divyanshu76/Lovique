"use client";

/**
 * A row of mutually exclusive choices.
 *
 * Buttons in a labelled group rather than a switch or a select: every option is
 * named and visible, so nobody has to open anything or guess what the other
 * state would be. `aria-pressed` is what tells a screen reader which one is on.
 *
 * Shared by the colour and framing controls. They look alike because they are
 * the same control, not because two files happen to agree.
 */

import type { CSSProperties } from "react";

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  /** Longer description, shown on hover and read out in place of the label. */
  hint?: string;
  /** A dab of the actual colour, where the choice is one. */
  swatch?: string;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const at = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div
      role="group"
      aria-label={label}
      className="seg"
      style={{ "--n": options.length, "--at": at } as CSSProperties}
    >
      {/* One raised piece that slides along the well, rather than one that
          vanishes here and appears there. */}
      <span className="seg-thumb" aria-hidden="true" />
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          // The visible text has to come first in the accessible name, or
          // someone driving the page by voice says "4:3" and nothing matches.
          aria-label={option.hint ? `${option.label}, ${option.hint}` : undefined}
          title={option.hint}
          onClick={() => onChange(option.id)}
        >
          {option.swatch ? (
            <span className="seg-dab" style={{ background: option.swatch }} aria-hidden="true" />
          ) : null}
          {option.label}
        </button>
      ))}
    </div>
  );
}
