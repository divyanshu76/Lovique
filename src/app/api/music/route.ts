/** Which of the films' songs can be played just now. Usually none. */
import { NextResponse } from "next/server";
import { UNKEPT } from "@/lib/gift/access";
import { openTerms } from "@/lib/music/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ licensed: await openTerms() }, { headers: UNKEPT });
}
