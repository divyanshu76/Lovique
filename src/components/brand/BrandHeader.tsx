"use client";

/**
 * The wordmark and the one line that says what this is.
 *
 * The wordmark is Nunito at 800 — rounded terminals, set tight, so it reads
 * as one object rather than as tracked-out capitals. The line beneath it is a
 * mincho italic: the contrast between the two is the whole identity.
 */

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { HowItWorks } from "./HowItWorks";
import { Social } from "./Social";
import { RISE, STAGGER, useStill } from "@/components/ui/motion";

export function BrandHeader() {
  const still = useStill();
  const [how, setHow] = useState(false);
  return (
    <>
    <motion.header
      className="top"
      variants={STAGGER}
      initial={still ? false : "hidden"}
      animate="shown"
    >
      <motion.div variants={RISE}>
        <Link href="/" className="wordmark">
          LOVIQUE
        </Link>
        <span className="tagline">Every pixel holds a little love.</span>
      </motion.div>
      <motion.div className="top-acts" variants={STAGGER}>
        <Social />
        <motion.button
          type="button"
          className="btn btn-soft btn-small"
          variants={RISE}
          onClick={() => setHow(true)}
          aria-haspopup="dialog"
          aria-expanded={how}
        >
          How it works
        </motion.button>
      </motion.div>
    </motion.header>
    <HowItWorks open={how} onClose={() => setHow(false)} />
    </>
  );
}
