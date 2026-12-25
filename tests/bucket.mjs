/**
 * A stand-in for the private bucket, in memory, speaking just enough S3.
 *
 * For tests only. It lets every part of hosting be exercised, including the
 * parts that go wrong, without a real bucket or anybody's credentials.
 */
import http from "node:http";

export async function openBucket(port = 0) {
  /** @type {Map<string, { type: string, bytes: Buffer }>} */
  const kept = new Map();
  let down = false;
  const server = http.createServer((req, res) => {
    const key = decodeURIComponent(req.url.split("?")[0]).split("/").slice(2).join("/");
    const parts = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      if (down) return res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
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
    kept,
    url: `http://127.0.0.1:${server.address().port}`,
    keys: (prefix) => [...kept.keys()].filter((k) => k.startsWith(prefix)),
    fail: (on) => void (down = on),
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
