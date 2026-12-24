/** From raw takes to what the film uses: trimmed, sized, and easy to seek. */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HERE, ROOT } from "./studio.mjs";

const from = (f) => path.join(HERE, "recordings", f);
const to = (...f) => path.join(HERE, "assets", ...f);
for (const d of ["clips", "site"]) mkdirSync(to(d), { recursive: true });

// name: [take, first frame, frames, width]
const CLIPS = {
  home: ["home", 0, 225, 1080], crop: ["crop", 0, 227, 1080], mosaic: ["mosaic", 12, 250, 1536], colour: ["colour", 6, 86, 1080],
  hold: ["hold", 0, 160, 1200], download: ["download", 4, 110, 1080], write: ["write", 0, 200, 1080],
  gift: ["gift", 10, 702, 1080], how: ["how", 0, 122, 1080], share: ["share", 50, 130, 1080], wake: ["keepsake", 264, 100, 864], print: ["keepsake", 376, 165, 864],
};
const only = process.argv.slice(2);
const file = path.join(HERE, "compositions", "touches.json");
const touches = only.length ? JSON.parse(readFileSync(file)) : {};
for (const [name, [take, first, n, width]] of Object.entries(CLIPS)) {
  if (only.length && !only.includes(name)) continue;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", from(`${take}.mp4`), "-vf",
    `fps=30,trim=start_frame=${first}:end_frame=${first + n},setpts=PTS-STARTPTS,scale=${width}:-2:flags=lanczos`,
    "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "14", "-g", "10", "-bf", "0", "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", to("clips", `${name}.mp4`)]);
  if (take === "keepsake") continue;
  // Where the finger was, as fractions of the picture, for the frames it was down.
  const log = JSON.parse(readFileSync(from(`${take}.json`)));
  const down = log.hands.slice(first, first + n).flatMap(([x, y, d], i) => (d ? [[i, +(x / log.width).toFixed(4), +(y / log.height).toFixed(4)]] : []));
  touches[name] = down;
}
writeFileSync(file, JSON.stringify(touches));

const pub = path.join(ROOT, "public");
for (const f of ["nunito-latin-normal-800-7", "mincho-latin-normal-500-3", "mincho-latin-normal-600-5"]) copyFileSync(path.join(pub, "fonts", `${f}.woff2`), to("site", `${f}.woff2`));
for (const f of ["top-left-far", "top-left-near", "top-right-far", "top-right-near"]) copyFileSync(path.join(pub, "branch", `${f}.webp`), to("site", `${f}.webp`));
