/**
 * Days on a calendar, as the "2027-01-03" that a form keeps.
 *
 * Only the days themselves. Which moment one of them means, and where, is
 * worked out in `gift/when.ts` and nowhere else, so nothing here knows what a
 * time zone is. The sums are done in UTC, where every day is as long as the last.
 */
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const parts = (day: string) => day.split("-").map(Number) as [number, number, number];

export const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => iso(dayMs(day) + n * DAY);
/** The same day of another month, or its last, where it has no such day. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = parts(day);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return iso(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}
/** Written this way, days are in order when their letters are. */
export const within = (day: string, min: string, max: string) => (day < min ? min : day > max ? max : day);
/** Monday is 0. */
export const weekday = (day: string) => (new Date(dayMs(day)).getUTCDay() + 6) % 7;

/** Six weeks, whatever the month, so that turning a page moves nothing else. */
export function weeksOf(day: string): (string | null)[][] {
  const month = day.slice(0, 7);
  const first = addDays(`${month}-01`, -weekday(`${month}-01`));
  return Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const at = addDays(first, w * 7 + d);
      return at.startsWith(month) ? at : null;
    }));
}
