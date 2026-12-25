/**
 * The photograph, served only to someone who has got past the checks.
 *
 * The bytes are proxied rather than handed over as a signed URL, and that
 * is the stronger choice of the two. A signed URL is a bearer token in the
 * address bar: copy it out of the network tab inside its lifetime and it
 * works for anyone, with no further check and no way to take it back. This
 * route re-reads the record on every single request, so revoking a gift
 * stops the next byte rather than the next hour's worth — and because it is
 * same-origin, the picture can be drawn to a canvas without the bucket
 * needing CORS opened up to the web.
 */
import { NextResponse } from "next/server";
import { getObject, storageReady } from "@/lib/storage/r2";
import { readGift } from "@/lib/gift/store";
import { giftState } from "@/lib/gift/record";
import { allow, forOne } from "@/lib/gift/guard";
import { holdsPass } from "@/lib/gift/unlock";

export const runtime = "nodejs";

/** Private, and never kept by anything in between. A shared cache holding the
    picture would undo the checks below; one holding a refusal would outlast it. */
const UNKEPT = { "Cache-Control": "private, no-store" };

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!storageReady()) return new NextResponse(null, { status: 404 });
  const { token } = await ctx.params;
  if (!allow(forOne("photo", req), 120, 60_000)) {
    return new NextResponse(null, { status: 429 });
  }

  const record = await readGift(token);
  const state = giftState(record);
  if (state === "expired") return new NextResponse(null, { status: 410, headers: UNKEPT });
  // One answer for missing and revoked. Telling them apart would let someone
  // with a guessed token learn that it was once real.
  if (state !== "ok" || !record) return new NextResponse(null, { status: 404, headers: UNKEPT });

  if (record.passHash && !(await holdsPass(token))) {
    return new NextResponse(null, { status: 401 });
  }

  const bytes = await getObject(record.photo.key);
  // The record is there and its photograph is not. That is said, and never
  // covered over with some other picture.
  if (!bytes) return new NextResponse(null, { status: 404, headers: UNKEPT });

  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": record.photo.type,
      ...UNKEPT,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
