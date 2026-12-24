"use client";

/**
 * What the page says before a photograph has been chosen.
 *
 * Kept apart from the editor controls because they never appear together: the
 * panel shows one or the other, and splitting them keeps each readable.
 */

import { motion } from "motion/react";
import { RISE, STAGGER, useStill } from "@/components/ui/motion";
import { PhotoPicker } from "@/components/photo-upload/PhotoPicker";
import { Button, PhotoIcon, ReplayIcon, buttonClass } from "@/components/ui/Button";

export function Hero({
  languages,
  busy,
  onPick,
  onReplay,
}: {
  languages: number;
  busy: boolean;
  onPick: (file: File) => void;
  onReplay: () => void;
}) {
  const still = useStill();
  return (
    // The lines arrive in reading order, a beat apart, so the eye is led down
    // the card instead of meeting all of it at once.
    <motion.div
      className="contents"
      variants={STAGGER}
      initial={still ? false : "hidden"}
      animate="shown"
    >
      <motion.h1 variants={RISE} className="font-display text-[clamp(1.95rem,6vw,2.9rem)] font-semibold leading-[1.14] tracking-tight">
        Their photo, written in{" "}
        {/*
          The emphasis is italic as well as coloured. Sakura pink is far too
          pale to carry a word, so this is the same hue taken deep enough to
          read — and the italic means the emphasis survives without the colour.
        */}
        <em className="not-italic font-[600] italic text-[var(--rose-deep)]">
          “I&nbsp;love&nbsp;you”
        </em>
      </motion.h1>

      <motion.p variants={RISE} className="text-[1.05rem] leading-relaxed text-[var(--ink-2)]">
        Thousands of them, in {languages || 60} languages, until they become the person
        you love. Free, and your photo never leaves this device.
      </motion.p>

      <motion.div variants={RISE} className="contents">
      <PhotoPicker onPick={onPick} disabled={busy} className={buttonClass("primary", "w-full")}>
        <PhotoIcon />
        {busy ? "Opening…" : "Choose a photo"}
      </PhotoPicker>

      <Button variant="quiet" icon={<ReplayIcon />} onClick={onReplay} className="!flex items-center gap-2">
        Play again
      </Button>
      </motion.div>

      <motion.p variants={RISE} id="how" className="text-sm leading-relaxed text-[var(--ink-2)]">
        Pick a photo, fill the frame with their face, and watch it rewrite itself in
        words. Touch and hold the picture to read them.
      </motion.p>
    </motion.div>
  );
}
