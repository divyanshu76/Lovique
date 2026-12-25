/**
 * The hidden message, asked for only when somebody has begun to look for it.
 *
 * The page says that there is one and how it is found. It does not say what it
 * says: that would put the words in the page's source, for anyone who opened
 * it to read before they had scratched at anything.
 *
 * What this is worth, plainly: whoever may open the gift may read this. It is
 * a surprise that the server keeps, not a second lock.
 */
import { NextResponse } from "next/server";
import { UNKEPT, openGift, refuse } from "@/lib/gift/access";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const record = await openGift(req, token, { what: "secret", perMinute: 60 });
  if (record instanceof NextResponse) return record;
  if (!record.secret) return refuse(404);
  return NextResponse.json({ message: record.secret.message }, { headers: UNKEPT });
}
