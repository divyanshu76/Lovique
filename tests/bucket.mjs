/**
 * A stand-in for the private bucket, in memory, speaking just enough S3.
 *
 * For tests only. It lets every part of hosting be exercised, including the
 * parts that go wrong, without a real bucket or anybody's credentials.
 *
 * The bucket called "songs" is a second one, as in life: another key opens it,
 * neither key opens the other's, and it can be read and not written. A third key
 * can write to it, and is not one that the app is ever told.
 */
import http from "node:http";

/** What the app is told, for the bucket of songs. */
export const SONGS = { R2_MUSIC_BUCKET: "songs", R2_MUSIC_ACCESS_KEY_ID: "reader", R2_MUSIC_SECRET_ACCESS_KEY: "reader" };

export const UPLOADER = { R2_MUSIC_UPLOAD_ACCESS_KEY_ID: "writer", R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY: "writer" };

export async function openBucket(port = 0) {
  /** @type {Map<string, { type: string, bytes: Buffer }>} */
  const gifts = new Map();
  /** @type {Map<string, { type: string, bytes: Buffer }>} */
  const songs = new Map();
  /** Everything that was asked of the songs, and everything turned away. */
  const asked = [], refused = [];
  let down = false;
  /** @type {(method: string, key: string) => boolean} */
  let breaks = () => false;
  const server = http.createServer((req, res) => {
    const [, name, ...rest] = decodeURIComponent(req.url.split("?")[0]).split("/");
    const key = rest.join("/");
    const kept = name === "songs" ? songs : gifts;
    const who = /Credential=(\w+)\//.exec(req.headers.authorization ?? "")?.[1];
    const ofSongs = who === "reader" || who === "writer";
    if (kept === songs) asked.push(`${req.method} ${key}`);
    const parts = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      if (down) return res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      if (!who || ofSongs !== (kept === songs) || (who === "reader" && !["GET", "HEAD"].includes(req.method))) {
        refused.push(`${req.method} ${name}/${key}`);
        return res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      }
      if (breaks(req.method, key)) return res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      const query = new URL(req.url, "http://x").searchParams;
      if (req.method === "GET" && query.get("list-type") === "2") {
        const found = [...kept.keys()].filter((k) => k.startsWith(query.get("prefix") ?? "") && k > (query.get("start-after") ?? "")).sort().slice(0, Number(query.get("max-keys") ?? 1000));
        return res.writeHead(200, { "content-type": "application/xml" }).end(
          `<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${found.map((k) => `<Contents><Key>${k}</Key><Size>${kept.get(k).bytes.length}</Size></Contents>`).join("")}</ListBucketResult>`);
      }
      if (req.method === "PUT") {
        const chunked = /aws-chunked/.test(req.headers["content-encoding"] ?? "");
        const bytes = Buffer.concat(parts);
        kept.set(key, { type: req.headers["content-type"], bytes: chunked ? unchunk(bytes) : bytes });
        return res.writeHead(200, { ETag: '"x"' }).end();
      }
      if (req.method === "DELETE") {
        kept.delete(key);
        return res.writeHead(204).end();
      }
      const hit = kept.get(key);
      if (!hit) {
        return res.writeHead(404, { "content-type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>");
      }
      res.writeHead(200, { "content-type": hit.type, "content-length": hit.bytes.length }).end(hit.bytes);
    });
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return {
    kept: gifts,
    songs,
    asked,
    refused,
    url: `http://127.0.0.1:${server.address().port}`,
    keys: (prefix) => [...gifts.keys()].filter((k) => k.startsWith(prefix)),
    fail: (on) => void (down = on),
    /** Refuse only some of what is asked. No argument puts it right again. */
    breakOn: (/** @type {(method: string, key: string) => boolean} */ when = () => false) => void (breaks = when),
    close: () => {
      server.closeAllConnections();
      return new Promise((r) => server.close(r));
    },
  };
}

/** The SDK sends a body in signed pieces: a length in hex, then that many bytes. */
function unchunk(body) {
  const out = [];
  for (let i = 0; ; ) {
    const end = body.indexOf("\r\n", i);
    const n = parseInt(body.subarray(i, end).toString(), 16);
    if (!n) return Buffer.concat(out);
    out.push(body.subarray(end + 2, end + 2 + n));
    i = end + 4 + n;
  }
}
