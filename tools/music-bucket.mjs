/**
 * The bucket of songs, from this computer. For `npm run song`.
 *
 * The site has a key that can only read. What is here uses another, which can
 * write to that one bucket, and which is only ever in `.env.local` on the
 * computer of whoever looks after the songs. The site never reads it and it has
 * no business in Vercel.
 *
 * Everything goes straight to R2, so Vercel's limit on a request has nothing to
 * do with it, and everything that is sent is fetched back and compared.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { mp3Cut } from "@/lib/gift/audio";
import { LIBRARY, getObject, listKeys, sizeOf, storageReady } from "@/lib/storage/r2";

const { R2_ACCOUNT_ID, R2_ENDPOINT, R2_BUCKET, R2_MUSIC_BUCKET, R2_MUSIC_UPLOAD_ACCESS_KEY_ID, R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY } = process.env;
const GIFTS = R2_BUCKET || "lovique-gifts";
const endpoint = R2_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
const print = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** What has to be in `.env.local` and is not. Names, and never what is in them. */
export const lacking = (...names) => names.filter((n) => !process.env[n]);
export const TO_SEND = ["R2_ACCOUNT_ID", "R2_MUSIC_BUCKET", "R2_MUSIC_UPLOAD_ACCESS_KEY_ID", "R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY"];
export const TO_READ = ["R2_ACCOUNT_ID", "R2_MUSIC_BUCKET", "R2_MUSIC_ACCESS_KEY_ID", "R2_MUSIC_SECRET_ACCESS_KEY"];

const client = (accessKeyId, secretAccessKey) => new S3Client({ region: "auto", endpoint, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey } });

/** The bucket, with the key that may write to it. It will not open the one the gifts are in. */
export function openMusic() {
  if (R2_MUSIC_BUCKET === GIFTS) throw new Error("R2_MUSIC_BUCKET is the bucket the gifts are in. Nothing was sent.");
  const s3 = client(R2_MUSIC_UPLOAD_ACCESS_KEY_ID, R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY);
  const Bucket = R2_MUSIC_BUCKET;
  const get = async (Key) => {
    try {
      return Buffer.from(await (await s3.send(new GetObjectCommand({ Bucket, Key }))).Body.transformToByteArray());
    } catch (err) {
      if (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  };
  return {
    get,
    /** Sent, fetched back, and the same. False if it was there already, just as it is. */
    async put(Key, bytes, ContentType) {
      const same = async () => {
        const there = await get(Key);
        return there !== null && print(there) === print(bytes);
      };
      if (await same()) return false;
      await s3.send(new PutObjectCommand({ Bucket, Key, Body: bytes, ContentType, CacheControl: "private, no-store" }));
      if (!(await same())) throw new Error(`${Key} did not arrive as it was sent`);
      return true;
    },
    drop: (Key) => s3.send(new DeleteObjectCommand({ Bucket, Key })),
    async all() {
      const out = await s3.send(new ListObjectsV2Command({ Bucket, MaxKeys: 1000 }));
      return new Map((out.Contents ?? []).map((o) => [o.Key, o.Size]));
    },
  };
}

/** True if it was turned away for having no leave. Anything else that goes wrong is thrown. */
const refused = (doing) =>
  doing.then(() => false, (err) => {
    if (err.name === "AccessDenied" || err.$metadata?.httpStatusCode === 403) return true;
    throw err;
  });

/**
 * Tries the real thing: a tone nobody owns goes up with one key and is fetched
 * with the other, by the code the site fetches songs with. Then what that key
 * must not be able to do is tried as well. Of the gifts nothing is read but
 * whether they can be listed, which they must not be. The tone is taken away.
 */
export async function tryBucket(say) {
  const tone = await readFile(fileURLToPath(new URL("../tests/audio/ramp.mp3", import.meta.url)));
  const music = openMusic();
  const key = `check/${randomUUID()}.mp3`, stray = `check/${randomUUID()}.txt`;
  let good = true;
  const check = async (what, doing) => {
    const so = await doing().catch((err) => `${err.name}: ${err.message}`);
    if (so !== true) good = false;
    say(`${so === true ? "✔" : "✖"} ${what}${typeof so === "string" ? `  (${so})` : ""}`);
  };
  const reader = client(process.env.R2_MUSIC_ACCESS_KEY_ID, process.env.R2_MUSIC_SECRET_ACCESS_KEY);
  try {
    await check(`${(tone.length / 1024 / 1024).toFixed(1)} MB of sound goes up, and comes back the same`, () => music.put(key, tone, "audio/mpeg"));
    let got = null;
    await check("the site's own code fetches it with the site's own key", async () => {
      if (!storageReady(LIBRARY)) return false;
      got = await getObject(key, LIBRARY);
      return got !== null && print(got) === print(tone) && (await sizeOf(key, LIBRARY)) === tone.length && (await listKeys("check/", 1000, undefined, LIBRARY)).includes(key);
    });
    await check("a part from the middle can be cut out of what it fetched", async () => {
      const cut = got && mp3Cut(got, 40, 25);
      return Boolean(cut) && Math.abs(cut.length / tone.length - 25 / 90) < 0.01;
    });
    await check("the site's key cannot write", () => refused(reader.send(new PutObjectCommand({ Bucket: R2_MUSIC_BUCKET, Key: stray, Body: "x" }))));
    await check("the site's key cannot delete", () => refused(reader.send(new DeleteObjectCommand({ Bucket: R2_MUSIC_BUCKET, Key: key }))));
    await check("nobody gets it without a key", async () => {
      const { status } = await fetch(`${endpoint}/${R2_MUSIC_BUCKET}/${key}`);
      return status >= 400 && status < 500;
    });
    for (const [whose, s3] of [["the site's key for songs", reader], ["the key for uploading", client(R2_MUSIC_UPLOAD_ACCESS_KEY_ID, R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY)]]) {
      await check(`${whose} does not open the gifts`, () => refused(s3.send(new ListObjectsV2Command({ Bucket: GIFTS, MaxKeys: 1 }))));
    }
  } finally {
    await check("and it is gone again", async () => {
      await Promise.all([music.drop(key), music.drop(stray)]);
      return (await music.get(key)) === null;
    });
  }
  return good;
}
