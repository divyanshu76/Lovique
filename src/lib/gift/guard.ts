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
import { isIP } from "node:net";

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

/**
 * Give a charge back.
 *
 * Counters that protect something shared get consumed by every attempt,
 * including the successful one. For a passcode that is the wrong shape:
 * the recipient who fumbles twice and then types it correctly should not
 * have spent three of the gift's thirty tries for the hour.
 */
export function refund(key: string) {
  const hit = buckets.get(key);
  if (hit && hit.n > 0) hit.n -= 1;
}

/**
 * The two kinds of counter, named so that neither can be mistaken for the other.
 *
 * They used to share a namespace, and a caller is whatever a header says it
 * is: one calling itself `all` or `gift` was counted on the shared counter,
 * and could use it up for everybody with requests that did nothing.
 */
export const forAll = (what: string) => `all|${what}`;
export const forOne = (what: string, req: Request) => `one|${what}|${caller(req)}`;
const MOST_BUCKETS = 20_000;

let sinceSweep = 0;

function sweep(now: number) {
  // Not on every arrival. Walking the whole list each time would make a flood
  // of new callers cost far more than the requests themselves.
  if (++sinceSweep < 500) return;
  sinceSweep = 0;
  for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
  // A new forged address on every request makes a new counter every time.
  // The oldest of those are let go rather than allowed to fill the memory,
  // but never the shared ones, which are the ones that hold.
  if (buckets.size <= MOST_BUCKETS) return;
  for (const k of buckets.keys()) {
    if (buckets.size <= MOST_BUCKETS * 0.9) break;
    if (!k.startsWith("all|")) buckets.delete(k);
  }
}

/**
 * How many gifts this process will store in an hour, whoever is asking.
 *
 * The per-caller limit rests on a header, and a header can be made up. This
 * one rests on nothing, so it is what actually bounds the storage bill.
 */
export function newGiftCeiling(): number {
  const n = Number(process.env.GIFT_MAX_PER_HOUR);
  return Number.isInteger(n) && n > 0 ? n : 200;
}

export class TooLarge extends Error {}

/**
 * Read a form, and stop the moment it is larger than it is allowed to be.
 *
 * Content-Length is only what the sender says, and a chunked request does
 * not say. So the bytes themselves are counted on their way past, and the
 * reading is abandoned at the limit instead of after it.
 */
export async function boundedForm(req: Request, max: number): Promise<FormData> {
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) throw new TooLarge();
  if (!req.body) throw new Error("empty");

  let seen = 0;
  let over = false;
  const counted = req.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > max) {
          over = true;
          controller.error(new TooLarge());
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  try {
    return await new Response(counted, {
      headers: { "content-type": req.headers.get("content-type") ?? "" },
    }).formData();
  } catch (err) {
    // Whatever the parser made of being cut off, the reason is this one.
    throw over ? new TooLarge() : err;
  }
}

/**
 * Who is asking, as far as that can be known from here.
 *
 * Every candidate is a header, and a header is written by whoever is
 * talking to this process. Behind a proxy that overwrites it, it means
 * something; reachable directly, it means nothing at all, because the
 * sender chooses it. So which header to believe is a deployment fact, not
 * something this code can work out, and it is read from the environment:
 *
 *   TRUST_PROXY=cloudflare  cf-connecting-ip, which Cloudflare replaces
 *   TRUST_PROXY=<n>         the nth X-Forwarded-For entry from the right
 *   unset                   the last hop, and treat the answer as a guess
 *
 * Unset is the honest default rather than a safe one. The limits that
 * actually hold are the ones that never look at this value: the per-gift
 * passcode ceiling and the global cap on new gifts.
 *
 * Never stored, and never written next to anything identifying.
 */
export function caller(req: Request): string {
  const trust = process.env.TRUST_PROXY?.trim().toLowerCase();
  if (trust === "cloudflare") {
    return address(req.headers.get("cf-connecting-ip"));
  }
  const hops = req.headers.get("x-forwarded-for")?.split(",") ?? [];
  const depth = Number(trust);
  const i = Number.isInteger(depth) && depth > 0 ? hops.length - depth : hops.length - 1;
  return address(hops[i]);
}

/** An IP address and nothing else, or one name for everything that is not. */
function address(said: string | null | undefined): string {
  const text = said?.trim() ?? "";
  if (isIP(text)) return text;
  // Some proxies add the port: 1.2.3.4:5678, or [2001:db8::1]:5678.
  const bare = text.replace(/^\[(.+)\](?::\d+)?$/, "$1").replace(/^([\d.]+):\d+$/, "$1");
  return isIP(bare) ? bare : "local";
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
