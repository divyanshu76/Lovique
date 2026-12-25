"use client";

/**
 * Two short wheels and a switch. Every minute can be chosen, as it could in the
 * browser's own, and each choice counts at once: shutting it is only shutting it.
 */
import { useId, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { Button } from "./Button";
import { PickField } from "./PickField";
import { SegmentedControl } from "./SegmentedControl";
import { prefersStill } from "./motion";

const two = (n: number) => String(n).padStart(2, "0");
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

/** "21:30" as "9:30 PM", the way the rest of the page writes it. */
function wordsFor(value: string): string {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  return `${h % 12 || 12}:${two(m)} ${h < 12 ? "AM" : "PM"}`;
}

export function TimePicker({ value, onChange, ...field }: {
  id: string; label: string; describedBy?: string; wrong?: boolean;
  /** "21:30", or nothing. */
  value: string;
  onChange: (time: string) => void;
}) {
  const [hour, minute] = (value || "09:00").split(":").map(Number);
  const half = hour < 12 ? "am" : "pm";
  const set = (h: number, m: number) => onChange(`${two(h)}:${two(m)}`);
  return (
    <PickField {...field} shown={wordsFor(value)} hint="Choose a time" title="Clock" icon={<TimeIcon />}>
      {(close) => (
        <div className="pick-time">
          <p className="pick-now" aria-live="polite">{wordsFor(value) || "Choose a time"}</p>
          <div className="pick-wheels">
            <Wheel label="Hour" values={HOURS} value={hour % 12 || 12} show={String} onPick={(h) => set((h % 12) + (half === "pm" ? 12 : 0), minute)} onDone={close} start />
            <span aria-hidden="true">:</span>
            <Wheel label="Minute" values={MINUTES} value={minute} show={two} onPick={(m) => set(hour, m)} onDone={close} />
          </div>
          <SegmentedControl
            label="Morning or afternoon"
            value={half}
            onChange={(to) => set((hour % 12) + (to === "pm" ? 12 : 0), minute)}
            options={[{ id: "am", label: "AM" }, { id: "pm", label: "PM" }]}
          />
          <Button className="btn-small" onClick={close}>Done</Button>
        </div>
      )}
    </PickField>
  );
}

function Wheel({ label, values, value, show, onPick, onDone, start }: {
  label: string; values: number[]; value: number; show: (n: number) => string;
  onPick: (n: number) => void; onDone: () => void; start?: boolean;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ was: "", at: 0 });
  const smooth = useRef(false);

  // The chosen one is kept in the middle, with some of what is on either side.
  useLayoutEffect(() => {
    const ul = list.current, li = ul?.querySelector<HTMLElement>("[aria-selected='true']");
    if (ul && li) ul.scrollTo({ top: li.offsetTop - (ul.clientHeight - li.offsetHeight) / 2, behavior: smooth.current && !prefersStill() ? "smooth" : "instant" });
    smooth.current = false;
  }, [value]);

  const keys = (e: KeyboardEvent) => {
    const at = values.indexOf(value), all = values.length;
    const by = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }[e.key];
    let to: number | undefined;
    if (by) to = values[(at + by + all) % all];
    else if (e.key === "Home") to = values[0];
    else if (e.key === "End") to = values[all - 1];
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return onDone();
    } else if (/^\d$/.test(e.key)) {
      // Two digits typed together are one number.
      const now = performance.now();
      const both = now - typed.current.at < 900 ? typed.current.was + e.key : e.key;
      const said = values.includes(Number(both)) ? both : e.key;
      typed.current = { was: said, at: now };
      if (values.includes(Number(said))) to = Number(said);
    }
    if (to === undefined) return;
    e.preventDefault();
    onPick(to);
  };

  return (
    <div className="wheel">
      <ul
        ref={list}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`${id}-${value}`}
        data-start={start || undefined}
        onKeyDown={keys}
      >
        {values.map((n) => (
          <li key={n} id={`${id}-${n}`} role="option" aria-selected={n === value} onClick={() => { smooth.current = true; onPick(n); }}>
            {show(n)}
          </li>
        ))}
      </ul>
    </div>
  );
}

const TimeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="8.500" /><path d="M12 7.500V12l3 2" />
  </svg>
);
