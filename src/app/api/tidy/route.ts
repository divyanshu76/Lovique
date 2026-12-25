/**
 * The daily clearing out, run by the host's own scheduler (see vercel.json).
 *
 * It takes no instructions. There is nothing to say to it, and all it can ever
 * do is delete what has already closed. Where CRON_SECRET is set the scheduler
 * sends it and nobody else can begin the work; where it is not, anybody could
 * ask, so it is only done so often.
 */
import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { UNKEPT, refuse } from "@/lib/gift/access";
import { allow, forAll } from "@/lib/gift/guard";
import { tidy } from "@/lib/gift/tidy";
import { storageReady } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const digest = (s: string) => createHash("sha256").update(s).digest();

export async function GET(req: Request) {
  if (!storageReady()) return refuse(404);
  const secret = process.env.CRON_SECRET;
  if (secret && !timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return refuse(404);
  }
  if (!allow(forAll("tidy"), 4, 60 * 60 * 1000)) return refuse(429);
  const done = await tidy();
  console.info(JSON.stringify({ event: "gift.tidy", ...done }));
  // To the scheduler, how it went. To a stranger, only that it did.
  return NextResponse.json(secret ? done : { ok: done.failed === 0 }, { status: done.failed ? 500 : 200, headers: UNKEPT });
}
