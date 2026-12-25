"use client";

/**
 * One thing that can be tucked in with the gift, and the switch that does it.
 *
 * Off, it is a title and a sentence. The controls are only there once somebody
 * has asked for them, so that a form with nothing extra in it stays as short as
 * it was.
 */
import { useId, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useStill } from "@/components/ui/motion";

export function Extra({
  icon,
  title,
  text,
  on,
  onToggle,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  const still = useStill();
  return (
    <section className="extra" data-on={on} aria-labelledby={`${id}-t`}>
      <div className="extra-head">
        <span className="extra-mark" aria-hidden="true">{icon}</span>
        <h3 id={`${id}-t`} className="extra-title">{title}</h3>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={`${id}-t`}
          aria-describedby={`${id}-d`}
          className="switch"
          onClick={() => onToggle(!on)}
        >
          <span className="switch-knob" />
        </button>
        <p id={`${id}-d`} className="extra-text">{text}</p>
      </div>
      <AnimatePresence initial={false}>
        {on ? (
          <motion.div
            className="extra-fold"
            initial={still ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={still ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={still ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: still ? 0.12 : 0.36, ease: [0.22, 0.61, 0.36, 1] }}
          >
            <div className="extra-body">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const SecretIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" {...line}>
    <path d="M12 3.2l1.7 5.1L19 10l-5.3 1.7L12 16.8l-1.7-5.1L5 10l5.3-1.7z" />
    <path d="M18.5 16v4M16.5 18h4" />
  </svg>
);
export const VoiceIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" {...line}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </svg>
);
export const CapsuleIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" {...line}>
    <path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5.500 8 8.500s-8 3.500-8 8.500M16 3.500c0 5-8 5.500-8 8.500s8 3.500 8 8.500" />
  </svg>
);
