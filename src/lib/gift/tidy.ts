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
 *
 * An ordinary gift needs none of this, since a rule on the bucket sees to it,
 * unless a song came with it: songs are kept where that rule does not go. Such
 * a gift leaves a slip too, naming the song and nothing else.
 */
import "server-only";
import { deleteObject, getObject, listKeys, putObject } from "@/lib/storage/r2";
import { giftState, type GiftRecord } from "./record";
import { filesOf, readGift, removeFiles, removeRecord, songFile } from "./store";
import { forgetTries } from "./tries";

const DUE = "capsule/due/";
/** What a slip says by its name. Nothing, if it is not one. */
const read = (slip: string) => {
  const [, date = "", token = ""] = /^capsule\/due\/(\d{4}-\d{2}-\d{2})\/([A-Za-z0-9_-]+)\.json$/.exec(slip) ?? [];
  return { slip, date, token };
};
const DAY = 86_400_000;
const A_PAGE = 200;
const AT_ONCE = 10;
/** The route is given a minute. What is not reached is first in line tomorrow. */
const LONG_ENOUGH = 40_000;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Leave a slip: look at this one again once this day is over. */
export async function lookAgain(token: string, onDay: number, files: string[]): Promise<void> {
  await putObject(`${DUE}${dayOf(onDay)}/${token}.json`, new TextEncoder().encode(JSON.stringify({ files })), "application/json");
}
export const tomorrow = (now: number) => now + DAY;

/** What the bucket's own rule will not clear away. */
export const needsTidying = (record: GiftRecord) =>
  record.capsule ? filesOf(record) : [songFile(record)].filter((k): k is string => k !== null);

export interface Tidied { looked: number; cleared: number; kept: number; failed: number }

export async function tidy(now = Date.now()): Promise<Tidied> {
  const done: Tidied = { looked: 0, cleared: 0, kept: 0, failed: 0 };
  const today = dayOf(now);
  const began = performance.now();
  // On from the last one seen, so that those that will not go are walked past
  // and cannot hold up everything behind them.
  for (let after: string | undefined; ; ) {
    const page = await listKeys(DUE, A_PAGE, after);
    // Only days that are over, so nothing half made is ever taken for an orphan.
    const due = page.map(read).filter((s) => s.date !== "" && s.date < today);
    for (let i = 0; i < due.length; i += AT_ONCE) {
      if (performance.now() - began > LONG_ENOUGH) return done;
      await Promise.all(due.slice(i, i + AT_ONCE).map(async ({ slip, token }) => {
        done.looked++;
        try {
          done[await settle(slip, token, now)]++;
        } catch (err) {
          // Left where it is, to be found again tomorrow.
          done.failed++;
          console.error(JSON.stringify({ event: "gift.tidy.failed", why: String((err as Error)?.name) }));
        }
      }));
    }
    const last = page.at(-1);
    if (!last || page.length < A_PAGE || read(last).date >= today) return done;
    after = last;
  }
}

async function settle(slip: string, token: string, now: number): Promise<"cleared" | "kept"> {
  const record = await readGift(token);
  const state = giftState(record, now);
  if (record && (state === "ok" || state === "locked")) {
    await lookAgain(token, Date.parse(record.expiresAt), needsTidying(record));
    await deleteObject(slip);
    return "kept";
  }
  const files = new Set(record ? needsTidying(record) : []);
  for (const key of await namedOn(slip)) files.add(key);
  if (!(await removeFiles([...files].filter((k) => /^(capsule|music\/gift)\//.test(k))))) throw new Error("NotAllDeleted");
  await forgetTries(token);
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
