"use client";

/**
 * The one button in the product.
 *
 * Every action on the page is one of three weights — the thing you came to do,
 * the thing you might do next, and the thing you probably will not do — so
 * there are three variants and no other knobs. Keeping the class names in one
 * place is what stops the panel and the cropper from drifting apart.
 */

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion } from "motion/react";
import { PRESS, useStill } from "./motion";

export type ButtonVariant = "primary" | "soft" | "quiet";

export function buttonClass(variant: ButtonVariant = "primary", extra = ""): string {
  const base =
    variant === "quiet" ? "link" : variant === "soft" ? "btn btn-soft" : "btn";
  return extra ? `${base} ${extra}` : base;
}

/**
 * React's drag and animation handlers collide with Motion's, which mean
 * different things by the same names. The button needs neither, so they come
 * off rather than being cast away.
 */
type Native = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  | "onDrag" | "onDragStart" | "onDragEnd" | "onDragEnter" | "onDragExit"
  | "onDragLeave" | "onDragOver" | "onDrop"
  | "onAnimationStart" | "onAnimationEnd" | "onAnimationIteration"
>;

interface Props extends Native {
  variant?: ButtonVariant;
  /** Sits before the label. Decorative: it is never the only thing shown. */
  icon?: ReactNode;
}

export function Button({
  variant = "primary",
  icon,
  className = "",
  children,
  ...rest
}: Props) {
  const still = useStill();
  return (
    <motion.button
      type="button"
      className={buttonClass(variant, className)}
      {...(still ? {} : PRESS)}
      {...rest}
    >
      {icon}
      {children}
    </motion.button>
  );
}

/* --- icons ---------------------------------------------------------------
   Inline, because three 16-pixel glyphs are not worth a dependency or a
   network request. `aria-hidden`: the label beside them already says it. */

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function PhotoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <circle cx="8.5" cy="10" r="1.6" />
      <path d="M21 16l-5-4.5L8 19" />
    </svg>
  );
}

export function ReplayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v4.5h-4.5" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** An envelope, for wrapping the picture up and handing it on. */
export function GiftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.4" y="3.2" width="13.2" height="9.6" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M1.8 4 8 8.6 14.2 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
