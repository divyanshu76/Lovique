/**
 * The whole site on this computer, with the owner's own files in the record player.
 *
 *   npm run listen     then open http://localhost:4311
 *
 * For hearing every song in the real player before there is leave to play it to
 * anybody else. It answers this computer only, and nobody can be sent a link to it.
 *
 * The songs are the copies that `npm run song -- import` made in `licensed/`. They
 * are put in a bucket that is only in memory. The site will not play a song without
 * an agreement, so each gets one here that says it is for this computer. Those are
 * never written to a file and never sent to the real bucket, and the records in
 * `production/music/songs` go on saying what is so. No song goes in a video, because
 * a video can be sent on. Gifts made here are gone when it stops.
 */
import { spawn } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SONGS, openBucket } from "../tests/bucket.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const HERE = path.join(root, "licensed");
const PORT = process.env.PORT || "4311";

const bucket = await openBucket();
const leave = { status: "licensed", holder: "Nobody", reference: "Heard on this computer only", allows: ["host", "stream", "commercial"] };
const missing = [];
for (const file of await readdir(path.join(root, "production/music/songs"))) {
  const id = file.slice(0, -5);
  const [audio, said] = await Promise.all([readFile(path.join(HERE, id, "audio.mp3")), readFile(path.join(HERE, id, "song.json"), "utf8").then(JSON.parse)]).catch(() => []);
  if (!audio) {
    missing.push(id);
    continue;
  }
  bucket.songs.set(`songs/${id}/audio.mp3`, { type: "audio/mpeg", bytes: audio });
  bucket.songs.set(`songs/${id}/song.json`, {
    type: "application/json",
    bytes: Buffer.from(JSON.stringify({
      ...said, isrc: "ZZTST2600001", version: { kind: "published" }, recording: leave, composition: [leave], synchronization: { status: "not licensed" },
      territory: "world", from: "2020-01-01", until: "no end",
      upload: { status: "uploaded", on: "2020-01-01" }, verification: { status: "verified", by: "Nobody", on: "2020-01-01" },
    })),
  });
}
if (missing.length) console.log(`Not imported, so not on the shelf: ${missing.join(", ")}. Try: npm run song -- import`);

const site = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", PORT], {
  cwd: root,
  stdio: "inherit",
  // Everything of the real storage is written over, or Next would take it from .env.local.
  env: {
    ...process.env, ...SONGS, R2_ENDPOINT: bucket.url, R2_ACCOUNT_ID: "here", R2_BUCKET: "gifts", R2_ACCESS_KEY_ID: "here", R2_SECRET_ACCESS_KEY: "here",
    R2_MUSIC_UPLOAD_ACCESS_KEY_ID: "", R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY: "", GIFT_COOKIE_SECRET: "here",
  },
});
console.log(`${bucket.songs.size / 2} songs, on this computer only: http://localhost:${PORT}`);
site.on("exit", (code) => process.exit(code ?? 0));
for (const end of ["SIGINT", "SIGTERM"]) process.on(end, () => site.kill());
