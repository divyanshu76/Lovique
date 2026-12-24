/** Trying the passcode. Slow on purpose, and counted. */
import { NextResponse } from "next/server";
import { readGift } from "@/lib/gift/store";
import { giftState, passcodeMatches } from "@/lib/gift/record";
import { allow, caller } from "@/lib/gift/guard";
import { grantPass } from "@/lib/gift/unlock";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  /*
    Two counters, and the second is the one that matters.

    The per-caller count was the only one, and a caller is identified by a
    header. Anyone willing to vary that header had an unlimited number of
    ten-try allowances, which is to say no limit at all on guessing a short
    passcode. This ceiling is per gift and depends on nothing the client
    controls: thirty wrong answers an hour and that gift stops answering,
    whoever is asking and from wherever.

    The cost is real and deliberate — someone can lock a gift for an hour
    by guessing at it. A gift has one recipient who was told the code, so
    an hour's wait is a smaller harm than a guessable code, and the sender
    can always withdraw and reissue.
  */
  if (!allow(`pass:gift:${token}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Try later." }, { status: 429 });
  }
  if (!allow(`pass:${caller(req)}:${token}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Try later." }, { status: 429 });
  }

  const form = await req.formData().catch(() => null);
  const pass = form?.get("passcode");
  const record = await readGift(token);
  if (!record || giftState(record) !== "ok" || !record.passHash) {
    return NextResponse.json({ error: "No." }, { status: 404 });
  }
  if (typeof pass !== "string" || !passcodeMatches(pass, record.passHash)) {
    return NextResponse.json({ error: "That is not the passcode." }, { status: 403 });
  }
  await grantPass(token);
  return NextResponse.json({ ok: true });
}
