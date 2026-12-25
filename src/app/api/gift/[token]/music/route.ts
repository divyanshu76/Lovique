/**
 * The gift's song, behind the same door as the photograph.
 *
 * Either a file that came with the gift, or one of the films' songs. For the
 * second it is asked every time whether there is still leave to play it, so
 * that an agreement that ends is over in the gifts already sent as well. The
 * site's own songs are not behind any door and are not asked for here.
 */
import { NextResponse } from "next/server";
import { getObject } from "@/lib/storage/r2";
import { openGift, refuse } from "@/lib/gift/access";
import { sendSound } from "@/lib/gift/stream";
import { libraryKey, licences } from "@/lib/music/library";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const record = await openGift(req, token, { what: "music", perMinute: 240 });
  if (record instanceof NextResponse) return record;
  const { music } = record;
  if (!music) return refuse(404);
  const from = music.kind === "own" ? music : { key: libraryKey(music.id), type: (await licences())[music.id]?.type };
  const bytes = from.type && (await getObject(from.key));
  if (!from.type || !bytes) return refuse(404);
  return sendSound(req, bytes, from.type);
}
