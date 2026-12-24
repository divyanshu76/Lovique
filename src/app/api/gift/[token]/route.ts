/** Taking a gift back. */
import { NextResponse } from "next/server";
import { readGift, revokeGift } from "@/lib/gift/store";
import { secretMatches } from "@/lib/gift/record";
import { allow, caller } from "@/lib/gift/guard";
import { storageReady } from "@/lib/storage/r2";

export const runtime = "nodejs";

export async function DELETE(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!storageReady()) return new NextResponse(null, { status: 404 });
  const { token } = await ctx.params;
  if (!allow(`revoke:${caller(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const key = req.headers.get("x-manage-key") ?? "";
  const record = await readGift(token);
  // The same answer whether the gift is absent or the key is wrong, so this
  // route cannot be used to find out which tokens exist.
  if (!record || !key || !secretMatches(key, record.manageHash)) {
    return NextResponse.json({ error: "No." }, { status: 404 });
  }

  await revokeGift(record);
  return NextResponse.json({ ok: true });
}
