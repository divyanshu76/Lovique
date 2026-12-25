/**
 * Wrong passcodes, counted where a restart does not forget them.
 *
 * `guard.ts` counts in the memory of one server, which is enough for a gift
 * that is over in twenty minutes. A capsule can be guessed at for a year, and
 * thirty an hour for a year is every four-digit code many times over. So for a
 * capsule each try is also written down in the bucket.
 *
 * A try is an object of its own, and not a number that is read and written
 * back: two at the same moment would then count as one. It is written before
 * the passcode is looked at and taken away again if it was right.
 *
 * Somebody with the link can use the tries up and keep the right person out.
 * That is the same trade as in the unlock route, and it takes them ten days.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { deleteObject, listKeys, putObject } from "@/lib/storage/r2";

export const A_DAY = 20;
export const IN_ALL = 200;
const under = (token: string) => `capsule/tries/${token}/`;

/** Something to call if the try was right, or null if there are none left. */
export async function spendTry(token: string, now = Date.now()): Promise<(() => Promise<void>) | null> {
  const today = `${under(token)}${new Date(now).toISOString().slice(0, 10)}/`;
  const mine = `${today}${randomBytes(12).toString("hex")}`;
  await putObject(mine, new Uint8Array([1]), "application/octet-stream");
  const all = await listKeys(under(token), IN_ALL + 1);
  if (all.length > IN_ALL || all.filter((k) => k.startsWith(today)).length > A_DAY) {
    await deleteObject(mine);
    return null;
  }
  return () => deleteObject(mine);
}

export async function forgetTries(token: string): Promise<void> {
  await Promise.all((await listKeys(under(token), 1000)).map(deleteObject));
}
