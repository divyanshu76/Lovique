/** Trying the passcode. Slow on purpose, and counted. */
import { NextResponse } from "next/server";
import { readGift } from "@/lib/gift/store";
import { giftState, isCapsule, passcodeMatches, safeToken } from "@/lib/gift/record";
import { allow, boundedForm, forAll, forOne, refund } from "@/lib/gift/guard";
import { spendTry } from "@/lib/gift/tries";
import { grantPass } from "@/lib/gift/unlock";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  // Before it is made part of a counter's name, which should not be a stranger's
  // to write at any length they like.
  if (!safeToken(token)) return NextResponse.json({ error: "No." }, { status: 404 });
  /*
    Two counters, charged in the right order and only for real tries.

    The per-caller count comes first so that somebody who has already spent
    their allowance cannot go on draining the shared one. The shared count
    is the ceiling that holds, because it depends on nothing the client
    sends — but it was being charged by every request that arrived, so
    thirty empty POSTs could lock a gift for an hour without once guessing
    at the passcode. It is now charged below, after the request has been
    shown to be an actual attempt against a gift that exists and is
    actually locked, and given back when the answer is right: the recipient
    who fumbles twice and then succeeds should not have spent three.

    The lockout is still possible with thirty genuine wrong guesses, and
    that is the trade. A gift has one recipient who was told the code, so
    an hour's wait is a smaller harm than a code that can be walked; the
    sender can withdraw and reissue at any time.
  */
  if (!allow(forOne(`pass:${token}`, req), 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Try later." }, { status: 429 });
  }

  const form = await boundedForm(req, 4096).catch(() => null);
  const pass = form?.get("passcode");
  const record = await readGift(token);
  const state = giftState(record);
  if (state === "expired") return NextResponse.json({ error: "This gift has expired." }, { status: 410 });
  // A capsule can be unlocked before it opens: what that shows is the wait.
  if (!record || (state !== "ok" && state !== "locked") || !record.passHash) {
    return NextResponse.json({ error: "No." }, { status: 404 });
  }
  if (typeof pass !== "string") {
    return NextResponse.json({ error: "No passcode." }, { status: 400 });
  }

  const ceiling = forAll(`pass:${token}`);
  if (!allow(ceiling, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Try later." }, { status: 429 });
  }
  // A capsule can be guessed at for months, so its tries are also kept count of
  // where every server sees them and none forgets.
  const giveBack = isCapsule(token) ? await spendTry(token) : null;
  if (isCapsule(token) && !giveBack) {
    return NextResponse.json({ error: "Too many wrong tries. Try tomorrow, or ask for a new link." }, { status: 429 });
  }
  if (!passcodeMatches(pass, record.passHash)) {
    return NextResponse.json({ error: "That is not the passcode." }, { status: 403 });
  }

  await giveBack?.();
  refund(ceiling);
  await grantPass(token);
  return NextResponse.json({ ok: true });
}
