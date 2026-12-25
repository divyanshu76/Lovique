"use client";

/**
 * A field that opens something to choose from, in the clay of the page.
 *
 * What opens is hung from the body and not from the field: the form folds and
 * unfolds, and a fold cuts off whatever sticks out of it. It is placed on the
 * page and not on the screen, so it scrolls with the field it belongs to.
 *
 * It takes the keyboard while it is open and gives it back when it shuts.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useStill } from "./motion";

/** From the field, and from the edge of the screen. */
const GAP = 8, EDGE = 10;

export function PickField({
  id,
  label,
  shown,
  hint,
  icon,
  title,
  describedBy,
  wrong,
  children,
}: {
  id: string;
  label: string;
  /** What is chosen, in words, or nothing yet. */
  shown: string;
  hint: string;
  icon: ReactNode;
  /** What the thing that opens is called. */
  title: string;
  describedBy?: string;
  wrong?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  // Given back as it shuts, before a press that shut it has gone on to put the
  // keyboard somewhere of its own.
  useLayoutEffect(() => {
    if (!open) return;
    const from = field.current;
    return () => from?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div>
      <span className="label" id={`${id}-label`} onClick={() => field.current?.focus()}>{label}</span>
      <button
        ref={field}
        id={id}
        type="button"
        className="field pick-field"
        data-empty={!shown}
        data-wrong={wrong}
        aria-labelledby={`${id}-label ${id}`}
        aria-describedby={describedBy}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span>{shown || hint}</span>
        {icon}
      </button>
      {typeof document === "undefined" ? null : createPortal(
        <AnimatePresence>
          {open ? <Sheet key="sheet" field={field} title={title} close={close}>{children(close)}</Sheet> : null}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

function Sheet({ field, title, close, children }: {
  field: RefObject<HTMLButtonElement | null>; title: string; close: () => void; children: ReactNode;
}) {
  const still = useStill();
  const sheet = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const place = () => {
      const el = sheet.current, at = field.current?.getBoundingClientRect();
      if (!el || !at) return;
      const wide = document.documentElement.clientWidth, high = window.innerHeight;
      const { offsetWidth: w, offsetHeight: h } = el;
      const under = at.bottom + GAP, over = at.top - GAP - h;
      // Under the field if there is room, over it if not, and wherever it is
      // all to be seen if there is room for neither.
      const top = under + h <= high - EDGE ? under : over >= EDGE ? over : Math.max(EDGE, Math.min(under, high - h - EDGE));
      el.style.left = `${Math.max(EDGE, Math.min(at.left, wide - w - EDGE)) + window.scrollX}px`;
      el.style.top = `${top + window.scrollY}px`;
      el.style.transformOrigin = top < at.top ? "50% 100%" : "50% 0";
    };
    place();
    sheet.current?.querySelector<HTMLElement>("[data-start]")?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [field]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const on = e.target as Node;
      // The field shuts it for itself.
      if (!sheet.current?.contains(on) && !field.current?.contains(on)) close();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [field, close]);

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
    if (e.key !== "Tab") return;
    const stops = [...sheet.current!.querySelectorAll<HTMLElement>("button, [tabindex]")].filter((el) => el.tabIndex >= 0);
    const [first, last] = [stops[0], stops.at(-1)];
    if (document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  };

  const away = still ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 };
  return (
    <motion.div
      ref={sheet}
      className="pick"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={keys}
      initial={away}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ ...away, transition: { duration: still ? 0.01 : 0.14 } }}
      transition={still ? { duration: 0.01 } : { type: "spring", stiffness: 420, damping: 30 }}
    >
      {children}
    </motion.div>
  );
}
