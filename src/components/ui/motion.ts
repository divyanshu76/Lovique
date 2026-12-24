"use client";

import { useReducedMotion } from "motion/react";

/**
 * The interface's movement vocabulary, in one place.
 *
 * The garden behind the page is simulated — one wind field, read by everything
 * in it. The interface is not: a button does not belong to the weather, and
 * tying it to the same clock would make it feel like scenery rather than
 * something you can press. So the UI gets its own small set of springs, and
 * the two layers stay independent on purpose.
 *
 * Everything here is short and travels a short distance. The page already has
 * a garden moving in it; the controls earn their place by being calm.
 */

export const RISE = {
  hidden: { opacity: 0, y: 14 },
  shown: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 210, damping: 26, mass: 0.9 },
  },
};

/** Lets a parent deal its children in, a beat apart. */
export const STAGGER = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

export const PANEL = {
  hidden: { opacity: 0, y: 20, scale: 0.985 },
  shown: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring" as const, stiffness: 180, damping: 24 },
  },
};

export const PRESS = {
  whileHover: { y: -1.5, scale: 1.015 },
  whileTap: { scale: 0.975 },
  transition: { type: "spring" as const, stiffness: 420, damping: 28 },
};

/**
 * True when the reader has asked for less movement.
 *
 * Returning the variants unchanged but with no travel is better than skipping
 * the animation wholesale: the elements still arrive in order, so the page
 * reads the same way, it just does not move to get there.
 */
export function useStill(): boolean {
  return useReducedMotion() ?? false;
}

/**
 * The same question, outside React.
 *
 * GSAP timelines are built in effects, where a hook result is already in
 * hand but a plain read is simpler and cannot go stale mid-sequence.
 */
export function prefersStill(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
