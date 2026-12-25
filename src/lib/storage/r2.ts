/**
 * Cloudflare R2, reached over its S3-compatible API.
 *
 * Everything here is server-only. The module throws if it is ever pulled
 * into a client bundle, because the one way to lose an account's object
 * storage is to let its secret reach a browser — and a stray `import` in a
 * component is how that happens, quietly, at build time.
 *
 * Nothing in the project assumes this is configured. `storageReady()` is
 * the switch: when the four variables are absent the gift flow falls back
 * to the link that carries only words, and no route here is ever reached.
 * That is deliberate. A half-configured deployment should behave like the
 * app did before R2 existed, not like a broken version of the app after.
 */
import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const ACCOUNT = process.env.R2_ACCOUNT_ID;
const KEY = process.env.R2_ACCESS_KEY_ID;
const SECRET = process.env.R2_SECRET_ACCESS_KEY;
const BUCKET = process.env.R2_BUCKET;
/*
  Normally derived from the account id. It is overridable because R2 has
  jurisdiction-specific endpoints (the EU one, for instance) that a
  deployment may be required to use, and because it lets the storage path
  be exercised against a local S3 without credentials for anything real.
*/
const ENDPOINT = process.env.R2_ENDPOINT;

export interface Store { bucket?: string; key?: string; secret?: string }

/** What people make: their photographs, voices, songs and letters. */
const GIFTS: Store = { bucket: BUCKET, key: KEY, secret: SECRET };

/**
 * The songs somebody has given leave to play, in a bucket of their own.
 *
 * Apart from the gifts in every way: no rule that clears gifts out can reach
 * it, and its key opens nothing else. That key only has to read, and nothing in
 * this app writes there: what puts and deletes below takes no store.
 */
export const LIBRARY: Store = {
  bucket: process.env.R2_MUSIC_BUCKET,
  key: process.env.R2_MUSIC_ACCESS_KEY_ID,
  secret: process.env.R2_MUSIC_SECRET_ACCESS_KEY,
};

/** True when everything a store needs is present. Nothing guesses a default. */
export function storageReady(store: Store = GIFTS): boolean {
  if (store !== GIFTS && store.bucket === BUCKET) return false;
  return Boolean(ACCOUNT && store.key && store.secret && store.bucket);
}

const clients = new Map<Store, S3Client>();

function s3(store: Store = GIFTS): S3Client {
  let client = clients.get(store);
  if (!storageReady(store)) {
    throw new Error("R2 is not configured on this deployment.");
  }
  client ??= new S3Client({
    // R2 has no regions, but the S3 protocol insists on one being named.
    region: "auto",
    endpoint: ENDPOINT || `https://${ACCOUNT}.r2.cloudflarestorage.com`,
    // R2 addresses buckets by path, not by subdomain.
    forcePathStyle: true,
    credentials: { accessKeyId: store.key!, secretAccessKey: store.secret! },
  });
  clients.set(store, client);
  return client;
}

export async function putObject(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      // Nothing in this bucket is ever meant to be world-readable. R2
      // buckets are private by default; this only makes the intent loud.
      CacheControl: "private, no-store",
    }),
  );
}

export async function getObject(key: string, store = GIFTS): Promise<Uint8Array | null> {
  try {
    const out = await s3(store).send(new GetObjectCommand({ Bucket: store.bucket, Key: key }));
    if (!out.Body) return null;
    return new Uint8Array(await out.Body.transformToByteArray());
  } catch (err) {
    if (missing(err)) return null;
    throw err;
  }
}

/** How large it is, without fetching it. Null if it is not there. */
export async function sizeOf(key: string, store = GIFTS): Promise<number | null> {
  try {
    return (await s3(store).send(new HeadObjectCommand({ Bucket: store.bucket, Key: key }))).ContentLength ?? null;
  } catch (err) {
    if (missing(err)) return null;
    throw err;
  }
}

export async function deleteObject(key: string): Promise<void> {
  try {
    await s3().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
  } catch (err) {
    if (!missing(err)) throw err;
  }
}

/** The first `most` keys under a prefix, in the bucket's own (alphabetical) order. */
export async function listKeys(prefix: string, most: number, after?: string, store = GIFTS): Promise<string[]> {
  const out = await s3(store).send(
    new ListObjectsV2Command({ Bucket: store.bucket, Prefix: prefix, MaxKeys: most, StartAfter: after }),
  );
  return (out.Contents ?? []).flatMap((o) => (o.Key ? [o.Key] : []));
}

/**
 * A URL that works for `seconds` and then does not.
 *
 * This is the only way anything in the bucket becomes readable from
 * outside, and the window is deliberately about as long as it takes a
 * browser to follow a redirect. A link that has been forwarded, logged by
 * a proxy or pasted into a chat is expired by the time anyone opens it.
 */
export function signedRead(key: string, seconds = 90): Promise<string> {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: BUCKET, Key: key }), {
    expiresIn: seconds,
  });
}

function missing(err: unknown): boolean {
  const name = (err as { name?: string })?.name;
  const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
    ?.httpStatusCode;
  return name === "NoSuchKey" || name === "NotFound" || status === 404;
}
