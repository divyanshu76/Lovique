/**
 * The passcode, once entered, remembered for this browser only.
 *
 * A cookie scoped to the gift's own path, signed with the deployment's
 * secret so it cannot be forged, and gone when the browser closes. It is
 * not a login: it says nothing about who the reader is, only that this
 * browser typed the code at some point.
 */
import "server-only";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";

const SECRET =
  process.env.GIFT_COOKIE_SECRET ??
  // Falls back to the storage secret so a deployment that configured R2 is
  // never accidentally running with an empty signing key.
  process.env.R2_SECRET_ACCESS_KEY ??
  "";

const name = (token: string) => `gp_${token.slice(0, 12)}`;

function stamp(token: string): string {
  return createHmac("sha256", SECRET).update(token).digest("hex");
}

export async function holdsPass(token: string): Promise<boolean> {
  if (!SECRET) return false;
  const got = (await cookies()).get(name(token))?.value;
  if (!got) return false;
  const a = Buffer.from(got, "utf8");
  const b = Buffer.from(stamp(token), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function grantPass(token: string): Promise<void> {
  (await cookies()).set(name(token), stamp(token), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    /*
      Site-wide, not scoped to the gift's page.

      Scoping it to `/gift/<token>` was the obvious thing and it was wrong:
      the picture is served from `/api/gift/<token>/photo`, which is not
      under that path, so the browser never sent the cookie and every
      passcode-protected gift unlocked its page and then refused its own
      photograph. The name already carries the token, so one gift's cookie
      still cannot open another's.
    */
    path: "/",
  });
}
