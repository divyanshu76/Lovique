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
import { getObject } from "@/lib/storage/r2";
import { UNKEPT, openGift, refuse } from "@/lib/gift/access";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const record = await openGift(req, token, { what: "photo", perMinute: 120 });
  if (record instanceof NextResponse) return record;

  const bytes = await getObject(record.photo.key);
  // The record is there and its photograph is not. That is said, and never
  // covered over with some other picture.
  if (!bytes) return refuse(404);

  return new NextResponse(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": record.photo.type,
      ...UNKEPT,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
