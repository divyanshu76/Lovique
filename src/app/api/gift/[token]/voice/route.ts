/**
 * The recording, behind the same door as the photograph.
 *
 * It answers in ranges. That is not a nicety: Safari asks for the first two
 * bytes of any sound before it will play it, and gives up on a server that
 * sends the whole thing back.
 */
import { NextResponse } from "next/server";
import { getObject } from "@/lib/storage/r2";
import { UNKEPT, openGift, refuse } from "@/lib/gift/access";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const record = await openGift(req, token, { what: "voice", perMinute: 240 });
  if (record instanceof NextResponse) return record;
  const bytes = record.voice && (await getObject(record.voice.key));
  if (!record.voice || !bytes) return refuse(404);

  const headers = {
    "Content-Type": record.voice.type,
    ...UNKEPT,
    "Accept-Ranges": "bytes",
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
  };
  const all = bytes.byteLength;
  const asked = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!asked || (!asked[1] && !asked[2])) {
    return new NextResponse(bytes as unknown as BodyInit, { headers });
  }
  // "-500" is the last five hundred, and not the first.
  const from = asked[1] ? Number(asked[1]) : Math.max(0, all - Number(asked[2]));
  const to = asked[1] && asked[2] ? Math.min(all - 1, Number(asked[2])) : all - 1;
  if (from > to) {
    return new NextResponse(null, { status: 416, headers: { ...UNKEPT, "Content-Range": `bytes */${all}` } });
  }
  return new NextResponse(bytes.slice(from, to + 1) as unknown as BodyInit, {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${from}-${to}/${all}` },
  });
}
