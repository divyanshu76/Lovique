"use client";

/**
 * A textarea as tall as what is in it, and never shorter than its `rows`.
 *
 * The scrollbar is switched off here and not in the stylesheet, in the same
 * breath as the height is set, so there is never a moment when something could
 * be hidden with no way of reaching it.
 */
import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

export function GrowingTextarea({ value, className = "", ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const fit = useRef(() => {
    const el = area.current, holder = box.current;
    if (!el || !holder) return;
    // Let go of for the measuring, the page would be shorter for a moment, and
    // somebody near the foot of it would be moved. So the space is held open.
    holder.style.minHeight = `${holder.offsetHeight}px`;
    el.style.height = "auto";
    const edges = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + edges}px`;
    el.style.overflowY = "hidden";
    holder.style.minHeight = "";
  });

  useLayoutEffect(() => {
    const el = area.current!;
    const was = el.offsetHeight;
    fit.current();
    // The browser brings the line being written into view before there is room
    // for it. Where that room is off the screen, follow it down.
    const more = el.offsetHeight - was;
    const below = el.getBoundingClientRect().bottom + 12 - (window.visualViewport?.height ?? window.innerHeight);
    if (more > 0 && below > 0 && document.activeElement === el && el.selectionEnd === value.length) {
      window.scrollBy({ top: Math.min(more, below), behavior: "instant" });
    }
  }, [value]);

  // The same words need another height in another width, or in another font.
  useLayoutEffect(() => {
    const again = () => fit.current();
    let width = 0;
    const watch = new ResizeObserver(([e]) => {
      if (e.contentRect.width === width) return;
      width = e.contentRect.width;
      again();
    });
    watch.observe(box.current!);
    document.fonts.addEventListener("loadingdone", again);
    window.addEventListener("resize", again);
    return () => {
      watch.disconnect();
      document.fonts.removeEventListener("loadingdone", again);
      window.removeEventListener("resize", again);
    };
  }, []);

  return (
    <div ref={box} className="grows">
      <textarea ref={area} className={`field ${className}`} value={value} {...rest} />
    </div>
  );
}
