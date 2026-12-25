/**
 * Hearing part of a song before choosing it, where there is leave to play it.
 *
 * Ten to thirty seconds, and it has to be said which. There is no asking for
 * the whole of one, here or anywhere.
 */
import { refuse } from "@/lib/gift/access";
import { allow, forOne } from "@/lib/gift/guard";
import { sendSound } from "@/lib/gift/stream";
import { licensedPart, placeOf } from "@/lib/music/library";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!allow(forOne("library", req), 240, 60_000)) return refuse(429);
  const asked = new URL(req.url).searchParams;
  const number = (name: string) => (asked.get(name) ? Number(asked.get(name)) : null);
  const part = await licensedPart(id, number("start"), number("length"), placeOf(req.headers));
  return part ? sendSound(req, part.bytes, part.type) : refuse(404);
}
