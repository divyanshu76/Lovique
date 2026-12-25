/** The artwork of one of the films' songs, where there is leave to show it. */
import { NextResponse } from "next/server";
import { UNKEPT, refuse } from "@/lib/gift/access";
import { allow, forOne } from "@/lib/gift/guard";
import { licensedFile, placeOf } from "@/lib/music/library";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!allow(forOne("cover", req), 240, 60_000)) return refuse(429);
  const cover = await licensedFile(id, "cover", placeOf(req.headers));
  if (!cover) return refuse(404);
  return new NextResponse(cover.bytes as unknown as BodyInit, {
    headers: { "Content-Type": cover.type, ...UNKEPT, "X-Content-Type-Options": "nosniff" },
  });
}
