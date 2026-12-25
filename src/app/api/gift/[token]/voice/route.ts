/** The recording, behind the same door as the photograph. */
import { NextResponse } from "next/server";
import { getObject } from "@/lib/storage/r2";
import { openGift, refuse } from "@/lib/gift/access";
import { sendSound } from "@/lib/gift/stream";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const record = await openGift(req, token, { what: "voice", perMinute: 240 });
  if (record instanceof NextResponse) return record;
  const bytes = record.voice && (await getObject(record.voice.key));
  if (!record.voice || !bytes) return refuse(404);
  return sendSound(req, bytes, record.voice.type);
}
