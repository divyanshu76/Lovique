/** Asking whether a gift is open yet, and taking one back. */
import { NextResponse } from "next/server";
import { filesOf, readGift, revokeGift } from "@/lib/gift/store";
import { giftState, isCapsule, secretMatches } from "@/lib/gift/record";
import { lookAgain, tomorrow } from "@/lib/gift/tidy";
import { UNKEPT, openGift } from "@/lib/gift/access";
import { allow, forOne } from "@/lib/gift/guard";
import { storageReady } from "@/lib/storage/r2";

export const runtime = "nodejs";

/**
 * What the page that waits asks, when its own count reaches nothing and
 * whenever it has been away. It is told the server's time as well, because the
 * clock on the device in front of it may say anything.
 *
 * Being told "open" opens nothing. Everything inside is asked for separately,
 * and each of those is decided again.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const record = await openGift(req, token, { what: "when", perMinute: 60, sealed: true });
  if (record instanceof NextResponse) return record;
  const now = Date.now();
  return NextResponse.json(
    { open: giftState(record, now) === "ok", now, opensAt: record.capsule?.opensAt ?? null },
    { headers: UNKEPT },
  );
}

export async function DELETE(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!storageReady()) return new NextResponse(null, { status: 404 });
  const { token } = await ctx.params;
  if (!allow(forOne("revoke", req), 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const key = req.headers.get("x-manage-key") ?? "";
  const record = await readGift(token);
  // The same answer whether the gift is absent or the key is wrong, so this
  // route cannot be used to find out which tokens exist.
  if (!record || !key || !secretMatches(key, record.manageHash)) {
    return NextResponse.json({ error: "No." }, { status: 404 });
  }

  // Closed either way. `deleted` is whether the files went with it, or are
  // waiting for the clearing out: asking again also tries again.
  const deleted = await revokeGift(record);
  if (isCapsule(token)) {
    // Its slip may be filed a year from now. This has the rest of it cleared
    // tomorrow instead. The gift is already closed, so failing here is a thing
    // to write down and not a thing to tell the sender went wrong.
    await lookAgain(token, tomorrow(Date.now()), filesOf(record)).catch((err: Error) =>
      console.error(JSON.stringify({ event: "gift.slip.failed", why: err.name })),
    );
  }
  return NextResponse.json({ ok: true, deleted });
}
