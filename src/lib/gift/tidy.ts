/**
 * Clearing out capsules that are over.
 *
 * Nothing here decides whether a gift opens. That is worked out from the clock
 * on every request, so if this never ran again every capsule would still open
 * and close on its day. What would go wrong is that the files stayed.
 *
 * Every capsule leaves a slip of paper behind under the date it should be
 * looked at again:
 *
 *   capsule/due/2027-03-16/<token>.json   { files: [...] }
 *
 * The bucket lists keys in order, so what is due is always at the front and
 * the looking stops at the first date that has not come. The first slip is
 * always for the day after the capsule is made. Whatever is found then that
 * was never finished is an orphan and goes; whatever is healthy has its slip
 * moved to the day after it closes.
 *
 * Everything can be done twice. The slip goes last, so work that is
 * interrupted is found again, and only files with a slip or a record that
 * names them are ever touched.
 */
import "server-only";
import { deleteObject, getObject, listKeys, putObject } from "@/lib/storage/r2";
import { giftState, isCapsule } from "./record";
import { filesOf, readGift, removeFiles, removeRecord } from "./store";

const DUE = "capsule/due/";
const DAY = 86_400_000;
/** Enough for any day this will see, and short enough to finish in one go. */
const AT_ONCE = 200;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Leave a slip: look at this one again once this day is over. */
export async function lookAgain(token: string, onDay: number, files: string[]): Promise<void> {
  await putObject(`${DUE}${dayOf(onDay)}/${token}.json`, new TextEncoder().encode(JSON.stringify({ files })), "application/json");
}
export const tomorrow = (now: number) => now + DAY;

export interface Tidied { looked: number; cleared: number; kept: number; failed: number }

export async function tidy(now = Date.now()): Promise<Tidied> {
  const done: Tidied = { looked: 0, cleared: 0, kept: 0, failed: 0 };
  const today = dayOf(now);
  for (const slip of await listKeys(DUE, AT_ONCE)) {
    const [, date, token] = /^capsule\/due\/(\d{4}-\d{2}-\d{2})\/([A-Za-z0-9_-]+)\.json$/.exec(slip) ?? [];
    if (!date) continue;
    // Only days that are over, so nothing half made is ever taken for an orphan.
    if (date >= today) break;
    done.looked++;
    try {
      done[await settle(slip, token, now)]++;
    } catch (err) {
      // Left where it is, to be found again tomorrow.
      done.failed++;
      console.error(JSON.stringify({ event: "gift.tidy.failed", why: String((err as Error)?.name) }));
    }
  }
  return done;
}

async function settle(slip: string, token: string, now: number): Promise<"cleared" | "kept"> {
  const record = isCapsule(token) ? await readGift(token) : null;
  const state = giftState(record, now);
  if (record && (state === "ok" || state === "locked")) {
    await lookAgain(token, Date.parse(record.expiresAt), filesOf(record));
    await deleteObject(slip);
    return "kept";
  }
  const files = new Set(record ? filesOf(record) : []);
  for (const key of await namedOn(slip)) files.add(key);
  if (!(await removeFiles([...files].filter((k) => k.startsWith("capsule/"))))) throw new Error("NotAllDeleted");
  await removeRecord(token);
  await deleteObject(slip);
  return "cleared";
}

async function namedOn(slip: string): Promise<string[]> {
  const bytes = await getObject(slip);
  if (!bytes) return [];
  try {
    const { files } = JSON.parse(new TextDecoder().decode(bytes)) as { files?: unknown };
    return Array.isArray(files) ? files.filter((f): f is string => typeof f === "string") : [];
  } catch {
    return [];
  }
}
