/**
 * Sending a sound, in ranges.
 *
 * That is not a nicety: Safari asks for the first two bytes of any sound before
 * it will play it, and gives up on a server that sends the whole thing back.
 */
import "server-only";
import { NextResponse } from "next/server";
import { UNKEPT } from "./access";

export function sendSound(req: Request, bytes: Uint8Array, type: string): NextResponse {
  const headers = {
    "Content-Type": type,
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
