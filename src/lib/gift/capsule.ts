/**
 * How far ahead a gift may be sealed, and how long it stays open after.
 *
 * Nothing to do with the twenty minutes that an ordinary link lasts. The two
 * clocks are set separately and read separately: a capsule cannot run out
 * before it has opened, because its end is counted from its opening.
 */
import { momentOf } from "./when";
import { NOTE_LIMIT, tidyText } from "./extras";

const DAY = 86_400_000;
const setting = (name: string, least: number, most: number, usual: number) => {
  const said = process.env[name]?.trim();
  const n = said ? Number(said) : NaN;
  return Number.isFinite(n) ? Math.min(most, Math.max(least, Math.round(n))) : usual;
};

export const capsuleMaxDays = () => setting("CAPSULE_MAX_DAYS", 1, 1826, 366);
export const capsuleOpenDays = () => setting("CAPSULE_OPEN_DAYS", 1, 90, 30);
/** Less than this and it would have opened before the link could be sent. */
const SOONEST = 60_000;

export interface Capsule {
  /** ISO, in UTC. The only thing that decides whether it opens. */
  opensAt: string;
  /** Where the sender meant. For writing the date out, never for deciding. */
  zone: string;
  /** A line for the page that waits. The only words of theirs shown early. */
  note: string;
}

/** The capsule as it will be kept and when it closes, or what is wrong. */
export function readCapsule(raw: unknown, now: number): { capsule: Capsule; closes: number } | string {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o) return "The day it opens could not be read.";
  const when = momentOf(o.date, o.time, o.zone);
  if (!when.ok) {
    return {
      malformed: "That is not a date and a time.",
      zone: "That time zone is not one we know.",
      skipped: "The clocks go forward that night, and that time never happens. Choose one an hour later.",
    }[when.why];
  }
  if (when.ms < now + SOONEST) return "Choose a time that is still to come.";
  const most = capsuleMaxDays();
  if (when.ms > now + most * DAY) return `A gift can be sealed for ${most} days at most.`;
  const note = typeof o.note === "string" ? tidyText(o.note.slice(0, NOTE_LIMIT * 2)).replace(/\n+/g, " ") : "";
  if (note.length > NOTE_LIMIT) return `The note can be ${NOTE_LIMIT} characters at most.`;
  return {
    capsule: { opensAt: new Date(when.ms).toISOString(), zone: o.zone as string, note },
    closes: when.ms + capsuleOpenDays() * DAY,
  };
}
