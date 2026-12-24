/** A stand-in for the private bucket, in memory, so that hosting can be filmed
    without touching a real one. Everything in it is gone when it stops. */
import http from "node:http";
const kept = new Map();
http.createServer((req, res) => {
  const key = decodeURIComponent(req.url.split("?")[0]);
  if (req.method === "PUT") {
    const parts = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      let b = Buffer.concat(parts);
      if (/aws-chunked/.test(req.headers["content-encoding"] ?? "") || /STREAMING/.test(req.headers["x-amz-content-sha256"] ?? "")) {
        const out = [];
        for (let i = 0; ; ) {
          const e = b.indexOf("\r\n", i);
          const n = parseInt(b.subarray(i, e).toString(), 16);
          if (!n) break;
          out.push(b.subarray(e + 2, e + 2 + n));
          i = e + 4 + n;
        }
        b = Buffer.concat(out);
      }
      kept.set(key, { type: req.headers["content-type"], b });
      res.setHeader("ETag", '"x"');
      res.end();
    });
    return;
  }
  if (req.method === "DELETE") { kept.delete(key); res.statusCode = 204; return res.end(); }
  const v = kept.get(key);
  if (!v) { res.statusCode = 404; res.setHeader("content-type", "application/xml"); return res.end("<Error><Code>NoSuchKey</Code></Error>"); }
  res.setHeader("content-type", v.type ?? "application/octet-stream");
  res.setHeader("content-length", v.b.length);
  res.end(req.method === "HEAD" ? undefined : v.b);
}).listen(9000, "127.0.0.1");
