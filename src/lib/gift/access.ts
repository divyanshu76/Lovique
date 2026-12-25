/**
 * The one door that everything in a gift is behind.
 *
 * The photograph, the voice and the hidden message are three routes and one
 * question: may this be given out, to this caller, at this moment? It is asked
 * in one place, so that a rule added for one of them cannot be forgotten for
 * the others, and asked again on every request, so that the answer is never
 * older than the request is.
 */
import "server-only";
import { NextResponse } from "next/server";
import { storageReady } from "@/lib/storage/r2";
import { allow, forOne } from "./guard";
import { giftState, type GiftRecord } from "./record";
import { readGift } from "./store";
import { holdsPass } from "./unlock";

/** Private, and never kept by anything in between. A shared cache holding a
    photograph would undo these checks; one holding a refusal would outlast it. */
export const UNKEPT = { "Cache-Control": "private, no-store" };
export const refuse = (status: number) => new NextResponse(null, { status, headers: UNKEPT });

export async function openGift(
  req: Request,
  token: string,
  { what, perMinute, sealed = false }: {
    /** Names the counter. */
    what: string;
    perMinute: number;
    /** Whether a capsule that has not opened yet will do. */
    sealed?: boolean;
  },
): Promise<GiftRecord | NextResponse> {
  if (!storageReady()) return refuse(404);
  if (!allow(forOne(what, req), perMinute, 60_000)) return refuse(429);

  const record = await readGift(token);
  const state = giftState(record);
  if (state === "expired") return refuse(410);
  // One answer for missing and revoked. Telling them apart would let someone
  // with a guessed token learn that it was once real.
  if (!record || state === "missing" || state === "revoked") return refuse(404);
  if (record.passHash && !(await holdsPass(token))) return refuse(401);
  if (state === "locked" && !sealed) return refuse(423);
  return record;
}
