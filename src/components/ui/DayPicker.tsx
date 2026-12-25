"use client";

/** A month at a time. Arrows go by days and weeks, Page Up and Down by months. */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PickField } from "./PickField";
import { addDays, addMonths, dayMs, weekday, weeksOf, within } from "@/lib/calendar";

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const words = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
  return (day: string) => f.format(dayMs(day));
};
const short = words({ day: "numeric", month: "short", year: "numeric" });
const whole = words({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthName = words({ month: "long", year: "numeric" });

export function DayPicker({ value, min, max, onChange, ...field }: {
  id: string; label: string; describedBy?: string; wrong?: boolean;
  /** "2027-01-03", or nothing. */
  value: string;
  /** The first and the last day that can be chosen. The first is today. */
  min: string;
  max: string;
  onChange: (day: string) => void;
}) {
  return (
    <PickField {...field} shown={value && short(value)} hint="Choose a day" title="Calendar" icon={<DayIcon />}>
      {(close) => (
        <Month value={value} min={min} max={max} onPick={(day) => { onChange(day); close(); }} />
      )}
    </PickField>
  );
}

function Month({ value, min, max, onPick }: { value: string; min: string; max: string; onPick: (day: string) => void }) {
  // The day the arrows are on. The month shown is the one it is in.
  const [at, setAt] = useState(() => within(value || min, min, max));
  const [way, setWay] = useState(0);
  const grid = useRef<HTMLTableElement>(null);
  const follow = useRef(false);
  const month = at.slice(0, 7);

  const go = (to: string, byKey: boolean) => {
    const next = within(to, min, max);
    follow.current = byKey;
    if (next.slice(0, 7) !== month) setWay(next > at ? 1 : -1);
    setAt(next);
  };
  useEffect(() => {
    if (follow.current) grid.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus({ preventScroll: true });
  }, [at]);

  const keys = (e: KeyboardEvent) => {
    const to = {
      ArrowLeft: () => addDays(at, -1), ArrowRight: () => addDays(at, 1),
      ArrowUp: () => addDays(at, -7), ArrowDown: () => addDays(at, 7),
      PageUp: () => addMonths(at, -1), PageDown: () => addMonths(at, 1),
      Home: () => addDays(at, -weekday(at)), End: () => addDays(at, 6 - weekday(at)),
    }[e.key];
    if (!to) return;
    e.preventDefault();
    go(to(), true);
  };

  // Not `disabled`: a button that switches itself off while it is being pressed
  // drops the keyboard on the floor.
  const turn = (n: number, name: string, d: string) => {
    const none = n < 0 ? month <= min.slice(0, 7) : month >= max.slice(0, 7);
    return (
      <button type="button" className="pick-turn" aria-label={name} aria-disabled={none} onClick={() => none || go(addMonths(at, n), false)}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
      </button>
    );
  };

  return (
    <div className="pick-day">
      <div className="pick-head">
        {turn(-1, "Previous month", "M14.5 6l-6 6 6 6")}
        <h4 id="pick-month" aria-live="polite">{monthName(at)}</h4>
        {turn(1, "Next month", "M9.500 6l6 6-6 6")}
      </div>
      <table ref={grid} role="grid" aria-labelledby="pick-month" onKeyDown={keys}>
        <thead>
          <tr>{WEEK.map((d) => <th key={d} scope="col" abbr={d}>{d.slice(0, 2)}</th>)}</tr>
        </thead>
        <tbody key={month} data-way={way}>
          {weeksOf(at).map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => (
                <td key={j} role="gridcell" aria-selected={day ? day === value : undefined}>
                  {day ? (
                    <button
                      type="button"
                      tabIndex={day === at ? 0 : -1}
                      data-start={day === at || undefined}
                      aria-label={whole(day)}
                      aria-current={day === min ? "date" : undefined}
                      aria-disabled={day < min || day > max}
                      onClick={() => { if (day >= min && day <= max) onPick(day); }}
                    >
                      {Number(day.slice(8))}
                    </button>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pick-foot">
        {value ? <button type="button" className="link" onClick={() => onPick("")}>Clear</button> : <span />}
        <button type="button" className="link" onClick={() => onPick(min)}>Today</button>
      </div>
    </div>
  );
}

const DayIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3.5" y="5" width="17" height="15.500" rx="3.500" /><path d="M8 3v4M16 3v4M3.500 10.500h17" />
  </svg>
);
