/** Hearing one of the films' songs before choosing it, where there is leave to play it. */
import { refuse } from "@/lib/gift/access";
import { allow, forOne } from "@/lib/gift/guard";
import { sendSound } from "@/lib/gift/stream";
import { licensedFile, placeOf } from "@/lib/music/library";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!allow(forOne("library", req), 240, 60_000)) return refuse(429);
  const sound = await licensedFile(id, "audio", placeOf(req.headers));
  return sound ? sendSound(req, sound.bytes, sound.type) : refuse(404);
}
