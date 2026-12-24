/** Trying the passcode. Slow on purpose, and counted. */
import { NextResponse } from "next/server";
import { readGift } from "@/lib/gift/store";
import { giftState, passcodeMatches } from "@/lib/gift/record";
import { allow, caller } from "@/lib/gift/guard";
import { grantPass } from "@/lib/gift/unlock";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  // Ten tries an hour per caller per gift. A four-digit code is only
  // meaningful while guessing it is slow.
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
