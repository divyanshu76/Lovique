/**
 * How much of the photograph the portrait is made of.
 *
 * The portrait lives in a world one unit tall and `aspect` units wide, and the
 * framing is what sets that width. This is not a CSS container: changing it
 * re-lays the words, re-crops the source photograph and re-runs the tone map,
 * so a wider framing genuinely becomes a wider picture built from more words
 * rather than the same picture letterboxed.
 *
 * Height is the fixed side on purpose. The 250 rows of text are what carry the
 * picture's detail, so holding the height constant means every framing gets the
 * same vertical resolution and a wider one simply gets more words per row —
 * never fewer, and never smaller.
 */

export type FramingId = "portrait" | "square" | "landscape";

export interface Framing {
  id: FramingId;
  /** Shown on the control. */
  label: string;
  /** Width ÷ height. The portrait world is this wide and 1 tall. */
  aspect: number;
  /** What choosing it does, for the control's title and for screen readers. */
  hint: string;
}

export const FRAMINGS: readonly Framing[] = [
  {
    id: "portrait",
    label: "4:5",
    aspect: 4 / 5,
    hint: "Portrait — head and shoulders, the most detail in a face",
  },
  {
    id: "square",
    label: "1:1",
    aspect: 1,
    hint: "Square — a balanced, profile-style composition",
  },
  {
    id: "landscape",
    label: "4:3",
    aspect: 4 / 3,
    hint: "Landscape — more of the room around them",
  },
];

export const DEFAULT_FRAMING: FramingId = "portrait";

export function framingOf(id: FramingId): Framing {
  return FRAMINGS.find((f) => f.id === id) ?? FRAMINGS[0];
}

/**
 * The height, in pixels, of the canvas the photograph is tone-mapped on.
 *
 * Fixed for the same reason the world's height is: it is the detail the rows of
 * text actually sample. A wider framing gets a wider canvas, not a shorter one.
 */
export const PHOTO_H = 1200;

/** The tone-map canvas for a framing. Even widths keep the 2D scaler happy. */
export function photoSize(aspect: number): { w: number; h: number } {
  return { w: 2 * Math.round((PHOTO_H * aspect) / 2), h: PHOTO_H };
}
