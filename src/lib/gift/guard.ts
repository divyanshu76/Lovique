/**
 * Rate limiting, and what it is honestly worth here.
 *
 * This counts in the memory of one server process. On a single instance it
 * stops the obvious things: someone filling the bucket with uploads, or
 * walking passcodes on a gift. Spread over several instances each gets its
 * own allowance, and a serverless deployment may hand out a fresh one per
 * cold start. It is a speed bump, not a wall, and the README says to put a
 * real limiter at the edge before this is pointed at the public internet.
 *
 * The passcode allowance is the one that matters: a four-digit code falls
 * in an afternoon without it.
 */
const buckets = new Map<string, { n: number; until: number }>();

export function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hit = buckets.get(key);
  if (!hit || hit.until < now) {
    buckets.set(key, { n: 1, until: now + windowMs });
    sweep(now);
    return true;
  }
  if (hit.n >= limit) return false;
  hit.n += 1;
  return true;
}

function sweep(now: number) {
  if (buckets.size < 500) return;
  for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
}

/** Best guess at who is asking, for limiting only. Never stored. */
/**
 * Who is asking, as well as that can be known from here.
 *
 * This read the first entry of X-Forwarded-For, which was wrong in a way
 * that mattered: that entry is whatever the client wrote. Anyone could send
 * a different one on every request and get a fresh allowance each time, so
 * the passcode limiter counted to ten over and over and never stopped
 * anybody. Only the last hop is written by infrastructure rather than by
 * the sender, so that is the one to read; Cloudflare's own header is
 * better still, because Cloudflare replaces it rather than appending.
 *
 * Even then this is only meaningful behind a proxy that overwrites the
 * header. Directly exposed, every one of these is forgeable, which is why
 * the passcode limiter no longer depends on this value alone.
 */
export function caller(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const hops = req.headers.get("x-forwarded-for")?.split(",") ?? [];
  const last = hops[hops.length - 1]?.trim();
  return last || "local";
}

/**
 * What kind of image this actually is, read from its first bytes.
 *
 * A Content-Type header is whatever the sender decided to write. The only
 * thing worth trusting is the file, so an upload that claims to be a JPEG
 * and does not begin like one is refused rather than stored.
 */
export function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes.length > 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
