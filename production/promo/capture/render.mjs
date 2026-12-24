/**
 * `node capture/render.mjs [story] [landscape]`: renders, then sets the sound
 * to the loudness social players expect. The picture is encoded once only.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { HERE } from "./studio.mjs";

const FILMS = { story: ["Story", "lovique-instagram-story.mp4"], landscape: ["Landscape", "lovique-landscape-promo.mp4"] };
const out = path.join(HERE, "renders");
mkdirSync(path.join(out, "work"), { recursive: true });

for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FILMS)) {
  const [id, file] = FILMS[name];
  const raw = path.join(out, "work", `${name}.mov.mp4`);
  execFileSync(process.execPath, [path.join(HERE, "node_modules", "@remotion", "cli", "remotion-cli.js"), "render", "compositions/index.ts", id, raw,
    "--codec=h264", "--crf=18", "--x264-preset=medium", "--pixel-format=yuv420p", "--color-space=bt709", "--audio-bitrate=320k", "--concurrency=4", "--log=error"], { cwd: HERE, stdio: "inherit" });

  const target = "I=-15:TP=-1.5:LRA=11";
  const heard = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", raw, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const m = JSON.parse(heard.slice(heard.lastIndexOf("{"), heard.lastIndexOf("}") + 1));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-c:v", "copy", "-af",
    `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`,
    "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-map_metadata", "-1", "-metadata", "title=LOVIQUE", path.join(out, file)]);
  rmSync(raw);
  console.log("done", file);
}
