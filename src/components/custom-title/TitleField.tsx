"use client";

/**
 * The closing words.
 *
 * These are not part of the mosaic — they are a caption over it, the last line
 * of the little film the portrait plays. Forty characters is roughly one line
 * at the caption's size on a phone, which is why the limit is where it is.
 */

export const TITLE_MAX = 40;
export const TITLE_DEFAULT = "until it became you";

export function TitleField({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const left = TITLE_MAX - value.length;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor="ending" className="label">
          Words at the end
        </label>
        {/* Only once it is worth knowing — a counter at 40 of 40 is noise. */}
        {left <= 12 ? (
          <span className="text-xs tabular-nums text-[var(--ink-2)]" aria-live="polite">
            {left} left
          </span>
        ) : null}
      </div>
      <input
        id="ending"
        className="field"
        maxLength={TITLE_MAX}
        autoComplete="off"
        placeholder={TITLE_DEFAULT}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
