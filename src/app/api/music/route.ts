/** Which of the films' songs can be played just now, where this is asked from. */
import { NextResponse } from "next/server";
import { UNKEPT } from "@/lib/gift/access";
import { openTerms, placeOf } from "@/lib/music/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json({ licensed: await openTerms(placeOf(req.headers)) }, { headers: UNKEPT });
}
