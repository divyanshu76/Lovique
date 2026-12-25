"use client";

/** Choosing the day. Everything it says back is in the place the sender chose. */
import { useEffect, useMemo, useState } from "react";
import { NOTE_LIMIT, type Extras } from "@/lib/gift/extras";
import { dayIn, fieldsAt, leftOf, momentOf, offsetIn, placeOf, timeIn, weekdayIn } from "@/lib/gift/when";

type Value = Extras["capsule"];

export const hereZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** In words, to the nearest thing worth saying. */
export function untilWords(ms: number): string {
  const { days, hours, minutes } = leftOf(ms);
  const n = (v: number, what: string) => `${v} ${what}${v === 1 ? "" : "s"}`;
  if (days > 1) return n(days, "day");
  if (days === 1) return hours ? `1 day and ${n(hours, "hour")}` : "1 day";
  if (hours) return minutes ? `${n(hours, "hour")} and ${n(minutes, "minute")}` : n(hours, "hour");
  return n(Math.max(1, minutes), "minute");
}

export function CapsuleSettings({
  value,
  onChange,
  maxDays,
  openDays,
}: {
  value: Value;
  onChange: (next: Value) => void;
  maxDays: number;
  openDays: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf?.("timeZone") ?? [];
    return [...new Set([value.zone, ...all, "UTC"])]
      .map((id) => ({ id, label: id.includes("/") ? `${placeOf(id)}, ${id.split("/")[0].replace(/_/g, " ")}` : id }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [value.zone]);

  const set = (change: Partial<Value>) => onChange({ ...value, ...change });
  const when = momentOf(value.date, value.time, value.zone);
  const wrong = !value.date
    ? null
    : !when.ok
      ? when.why === "skipped"
        ? "The clocks go forward that night, and that time never happens. Choose one an hour later."
        : "Choose a date and a time."
      : when.ms < now + 60_000
        ? "That has already gone by. Choose a time that is still to come."
        : when.ms > now + maxDays * 86_400_000
          ? `A gift can be sealed for ${maxDays} days at most.`
          : null;

  return (
    <>
      <div className="when-row">
        <div>
          <label className="label" htmlFor="gift-day">The day</label>
          <input
            id="gift-day" type="date" className="field" value={value.date}
            min={fieldsAt(now, value.zone).date} max={fieldsAt(now + maxDays * 86_400_000, value.zone).date}
            aria-describedby="gift-when" aria-invalid={wrong !== null}
            onChange={(e) => set({ date: e.target.value })}
          />
        </div>
        <div>
          <label className="label" htmlFor="gift-time">The time</label>
          <input
            id="gift-time" type="time" className="field" value={value.time}
            aria-describedby="gift-when" aria-invalid={wrong !== null}
            onChange={(e) => set({ time: e.target.value.slice(0, 5) })}
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="gift-zone">Where they will be</label>
        <select id="gift-zone" className="field field-select" value={value.zone} onChange={(e) => set({ zone: e.target.value })}>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
        </select>
        <p className="extra-about">
          The day and the time are read off a clock there. It is set to where you are now.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="gift-note">A line for while they wait</label>
        <input
          id="gift-note" type="text" className="field" value={value.note} maxLength={NOTE_LIMIT}
          placeholder="Leave empty for none"
          onChange={(e) => set({ note: e.target.value.slice(0, NOTE_LIMIT) })}
        />
      </div>
      <div id="gift-when" className="when" data-wrong={wrong !== null} role="status">
        {wrong ? <p>{wrong}</p> : !value.date || !when.ok ? <p>Choose the day it should open.</p> : (
          <>
            <p className="when-day">{weekdayIn(when.ms, value.zone)}, {dayIn(when.ms, value.zone)}</p>
            <p>
              {timeIn(when.ms, value.zone)} in {placeOf(value.zone)} ({offsetIn(when.ms, value.zone)}).
              That is in {untilWords(when.ms - now)}, and it stays open for {openDays} days after.
            </p>
          </>
        )}
      </div>
    </>
  );
}
