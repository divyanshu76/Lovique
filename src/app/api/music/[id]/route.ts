/** Hearing one of the films' songs before choosing it, where there is leave to play it. */
import { getObject } from "@/lib/storage/r2";
import { refuse } from "@/lib/gift/access";
import { allow, forOne } from "@/lib/gift/guard";
import { sendSound } from "@/lib/gift/stream";
import { libraryKey, licences } from "@/lib/music/library";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!allow(forOne("library", req), 240, 60_000)) return refuse(429);
  const all = await licences();
  const licence = Object.hasOwn(all, id) ? all[id] : null;
  const bytes = licence && (await getObject(libraryKey(id)));
  return licence && bytes ? sendSound(req, bytes, licence.type) : refuse(404);
}
