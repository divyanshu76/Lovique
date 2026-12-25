/**
 * Turning "nine in the morning on the fourteenth, in Kolkata" into a moment.
 *
 * Pure, and the same on both sides. The editor uses it to say back what was
 * chosen; the server uses it again, on its own, to decide what is stored. What
 * the browser worked out is never sent, so it cannot be argued with.
 */

/** Zones that the runtime can actually do sums in, and nothing else. */
export function validZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.length > 64) return false;
  // "+05:30" is accepted by some runtimes and not others, and knows no summer.
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** What a clock on the wall there reads at this moment, as if it were UTC. */
function wallAt(ms: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(ms);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
}

export type Moment = { ok: true; ms: number } | { ok: false; why: "malformed" | "zone" | "skipped" };

/**
 * The moment that a date and a time name in a zone.
 *
 * Twice a year this is not a simple question. When the clocks go forward there
 * is an hour that never happens, and that is said rather than guessed at. When
 * they go back there is one that happens twice, and the first of the two is
 * meant: a gift should not be late.
 */
export function momentOf(date: unknown, time: unknown, zone: unknown): Moment {
  const d = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  const t = typeof time === "string" ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time) : null;
  if (!d || !t) return { ok: false, why: "malformed" };
  if (!validZone(zone)) return { ok: false, why: "zone" };
  const wall = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  // The thirty-first of February is a real string and not a real day.
  if (new Date(wall).toISOString().slice(0, 10) !== date) return { ok: false, why: "malformed" };

  const DAY = 86_400_000;
  const found = [wall - DAY, wall + DAY]
    .map((near) => wall - (wallAt(near, zone) - near))
    .filter((ms) => wallAt(ms, zone) === wall);
  return found.length ? { ok: true, ms: Math.min(...found) } : { ok: false, why: "skipped" };
}

/** The date and the time there, in the two shapes a form field takes. */
export function fieldsAt(ms: number, zone: string): { date: string; time: string } {
  const iso = new Date(wallAt(ms, zone)).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/*
  The language is fixed. The page around these is in English, and the server
  and the browser have to write the same thing or React throws the page away.
*/
export const dayIn = (ms: number, zone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "long", year: "numeric" }).format(ms);
export const weekdayIn = (ms: number, zone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long" }).format(ms);
export const timeIn = (ms: number, zone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(ms).replace(/\s/g, " ");
/** Browsers still answer with names that the places themselves have left behind. */
const NOW_CALLED: Record<string, string> = {
  Calcutta: "Kolkata", Saigon: "Ho Chi Minh City", Katmandu: "Kathmandu", Rangoon: "Yangon", Kiev: "Kyiv",
};
/** "Asia/Kolkata" as a place: "Kolkata". */
export const placeOf = (zone: string) => {
  const last = zone.split("/").pop()!.replace(/_/g, " ");
  return NOW_CALLED[last] ?? last;
};
/** "GMT+5:30", as it will be on that day and not as it is today. */
export const offsetIn = (ms: number, zone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(ms).find((p) => p.type === "timeZoneName")?.value ?? "";

export interface Left { days: number; hours: number; minutes: number; seconds: number }
/** Never below nothing, whatever is asked. */
export function leftOf(ms: number): Left {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { days: Math.floor(s / 86_400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}
