/**
 * Gets the eleven songs ready for the music bucket.
 *
 *   npm run song                          how far each of the eleven is
 *   npm run song -- import                makes a small copy of every WAV in songs/, to be played
 *   npm run song -- import <id> <file>    the same for one, from another file, such as the label's own
 *   npm run song -- check <id>            says what is missing, or lays out what to upload
 *
 * Which file is which song is written down in production/music/songs/<id>.json
 * with the file's fingerprint. A file is never matched by being next in the
 * folder, and one that has changed since is not taken for the one it was.
 * The WAVs are only read. What is made goes in licensed/<id>/, and what to
 * upload is laid out in licensed/ready/songs/<id>/.
 *
 * It works on this computer only and sends nothing anywhere. Git ignores
 * `songs/` and `licensed/`, because recordings and agreements do not belong in
 * the repository. Making a copy gives nobody leave to play it.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { sniffMusic, wavParts } from "@/lib/gift/audio";
import { CATALOGUE } from "@/lib/music/catalogue";
import { heightsOf } from "@/lib/music/clip";
import { artworkKey, audioKey, readLicence } from "@/lib/music/licence";

const root = fileURLToPath(new URL("..", import.meta.url));
const HERE = process.env.LICENSED_DIR || path.join(root, "licensed");
const MASTERS = process.env.SONGS_DIR || path.join(root, "songs");
const KNOWN = process.env.RECORDS_DIR || path.join(root, "production/music/songs");
const run = promisify(execFile);
const [what, id, given] = process.argv.slice(2);
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const list = (all) => all.map((w) => `  - ${w}`).join("\n");
const ofSong = (song, name) => path.join(HERE, song, name);
const readyAt = (song) => path.join(HERE, "ready", "songs", song);
const print = (bytes) => createHash("sha256").update(bytes).digest("hex");
const today = () => new Date().toISOString().slice(0, 10);
const known = async (song) => JSON.parse(await readFile(path.join(KNOWN, `${song}.json`), "utf8"));

/** The song's own record if one has been begun, and otherwise what is known about it. */
async function record(song) {
  const text = await readFile(ofSong(song, "song.json"), "utf8").catch(() => null);
  return text === null ? { said: await known(song), begun: false } : { said: JSON.parse(text), begun: true };
}

/** What is wrong with a WAV, looked at from end to end. Nothing, if it is an empty list. */
async function examine(at, bytes) {
  const wav = wavParts(bytes);
  if (!wav) return { wrong: ["it is not a WAV file, whatever it is called"] };
  const view = new DataView(wav.format.buffer, wav.format.byteOffset, 16);
  const about = { seconds: Math.round((wav.data.length / wav.each) * 100) / 100, rate: view.getUint32(4, true), channels: view.getUint16(2, true), bits: wav.bits };
  const wrong = [];
  if (about.rate < 44_100) wrong.push(`it is ${about.rate} Hz, and a master is 44100 or more`);
  if (about.channels !== 2) wrong.push(`it has ${about.channels} channels, and not two`);
  await run("ffmpeg", ["-v", "error", "-xerror", "-i", at, "-f", "null", "-"]).then(({ stderr }) => stderr.trim() && wrong.push(stderr.trim()), (err) => wrong.push(`it cannot be read to the end: ${String(err.stderr || err.message).trim().split("\n")[0]}`));
  return { about, wrong };
}

async function bringIn(song, file) {
  const { said } = await record(song);
  const master = file ? { ...said.master, use: null, match: "given", why: "Whoever ran the import said that this is the song." } : said.master;
  const at = file ? path.resolve(file) : path.join(MASTERS, master.file);
  const bytes = await readFile(at).catch(() => null);
  if (!bytes) return { song, wrong: [`${path.basename(at)} is not there`] };
  const sha256 = print(bytes);
  // Another file under the same name is another file.
  if (!file && sha256 !== master.sha256) return { song, wrong: ["it is not the file that was matched to this song. Listen to it, and then import it by name"] };
  const { about, wrong } = await examine(at, bytes);
  if (wrong.length) return { song, wrong };

  const [from, to] = master.use ?? [0, about.seconds];
  await mkdir(path.join(HERE, song), { recursive: true });
  const small = ofSong(song, "audio.mp3"), half = ofSong(song, "making.mp3");
  // Every frame by itself and all of one size, so that parts can be cut from it
  // anywhere, and nothing written in it about the song or the file it came from.
  await run("ffmpeg", ["-v", "error", "-y", "-ss", String(from), "-to", String(to), "-i", at, "-map", "0:a:0", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
    "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "160k", "-reservoir", "0", "-write_xing", "0", "-id3v2_version", "0", half]);
  await rename(half, small);
  const made = await readFile(small);
  const heard = sniffMusic(made);
  if (heard?.type !== "audio/mpeg" || Math.abs(heard.seconds - (to - from)) > 0.2) return { song, wrong: [`the copy is ${heard?.seconds?.toFixed(1)} s long, and should be ${(to - from).toFixed(1)}`] };
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", small, "-ac", "1", "-ar", "11025", "-f", "f32le", "-"], { encoding: "buffer", maxBuffer: 1 << 28 });
  const heights = heightsOf([new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~3)))]);

  const art = await readFile(path.join(root, "public/covers", `${song}.webp`));
  const next = {
    ...said,
    master: { ...master, file: path.basename(at), ...about, bytes: bytes.length, sha256, use: [from, to] },
    audio: { key: audioKey(song), type: "audio/mpeg", seconds: Math.floor(heard.seconds * 10) / 10, bytes: made.length, sha256: print(made), heights },
    artwork: { key: artworkKey(song), type: "image/webp", by: "LOVIQUE", bytes: art.length, sha256: print(art) },
    upload: { status: "not uploaded", on: null },
  };
  await writeFile(ofSong(song, "song.json"), `${JSON.stringify(next, null, 2)}\n`);
  return { song, wrong: [], next };
}

const ALL = CATALOGUE.map((e) => e.id);
if (id && !ALL.includes(id)) stop(`"${id}" is not one of the eleven. "npm run song" lists them.`);

if (!what) {
  for (const song of ALL) {
    const { said, begun } = await record(song);
    const { wrong } = readLicence(song, { ...said, upload: { status: "uploaded" } });
    const how = !begun ? "not imported" : wrong.length ? `imported, ${wrong.length} missing or wrong` : "ready to check";
    console.log(`${song.padEnd(22)}${how.padEnd(34)}${said.title}, ${said.artist}`);
  }
} else if (what === "import") {
  if (id && given === undefined) stop("npm run song -- import\nnpm run song -- import <id> <file>");
  const todo = id ? [id] : [...ALL];
  const done = [];
  // Three at a time: each holds a whole recording in memory.
  await Promise.all([1, 2, 3].map(async () => {
    for (let song = todo.shift(); song; song = todo.shift()) done.push(await bringIn(song, given).catch((err) => ({ song, wrong: [err.message.split("\n")[0]] })));
  }));
  done.sort((a, b) => ALL.indexOf(a.song) - ALL.indexOf(b.song));
  for (const { song, wrong, next } of done) {
    if (!next) {
      console.log(`${song}: NOT IMPORTED\n${list(wrong)}`);
      continue;
    }
    const { master, audio } = next;
    console.log(`${song}: ${master.seconds} s, ${master.rate} Hz, ${master.channels} channels, ${master.bits} bits, whole
  from ${master.file}
  to   ${audio.seconds} s of MP3, ${(audio.bytes / 1024 / 1024).toFixed(1)} MB
  ${master.match === "unsure" ? "LISTEN FIRST: " : ""}${master.why}`);
  }
  if (!id) {
    const used = new Set(await Promise.all(ALL.map(async (song) => (await known(song)).master.file)));
    const over = (await readdir(MASTERS).catch(() => [])).filter((name) => !used.has(name));
    if (over.length) console.log(`\nIn the folder, and belonging to none of the eleven:\n${list(over)}`);
  }
  const good = done.filter((d) => d.next).length;
  console.log(`\n${good} of ${done.length} imported. Nobody has given leave for any song because of this, and none of them plays on the site.`);
  if (good < done.length) process.exitCode = 1;
} else if (what === "check" && id) {
  const { said, begun } = await record(id);
  if (!begun) stop(`${id} has not been imported. Begin with: npm run song -- import`);
  // One laid out before may no longer be what the agreement says.
  for (const name of ["song.json", "audio.mp3", "cover.webp"]) await rm(path.join(readyAt(id), name), { force: true });
  const audio = await readFile(ofSong(id, "audio.mp3")).catch(() => null);
  const art = await readFile(path.join(root, "public/covers", `${id}.webp`));
  // The copy that goes up says that it is up, because it is the last to go.
  const last = { ...said, upload: { status: "uploaded", on: today() } };
  const { licence, wrong } = readLicence(id, last);
  if (!audio || print(audio) !== said.audio.sha256) wrong.unshift("audio.mp3 is not the one that was imported. Import it again");
  if (said.master.match === "unsure") wrong.push('master.match is "unsure". Listen to the file, and write "heard" there once it is known to be the song');
  if (wrong.length) stop(`${said.title} would not be played:\n${list(wrong)}`);
  await mkdir(readyAt(id), { recursive: true });
  await writeFile(path.join(readyAt(id), "audio.mp3"), audio);
  await writeFile(path.join(readyAt(id), "cover.webp"), art);
  await writeFile(path.join(readyAt(id), "song.json"), `${JSON.stringify(last, null, 2)}\n`);
  const day = (at) => (Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : "no end");
  console.log(`${said.title}, ${said.artist}, would be played, if what is written there is so:
  length  ${licence.seconds} seconds, of which a gift has 10 to 30
  where   ${licence.where?.join(", ") ?? "everywhere"}
  from    ${day(licence.from)}
  until   ${day(licence.until)}${licence.until <= Date.now() ? "   which is past, so it would not" : ""}
  video   ${licence.sync ? "yes" : 'no. That takes "sync" from every one of them, synchronization "licensed", and leave for the whole world'}

To put it on the site, upload what is in
  ${readyAt(id)}
to songs/${id}/ in the music bucket, song.json last. Never to the bucket the gifts are in.`);
} else stop("npm run song\nnpm run song -- import\nnpm run song -- import <id> <file>\nnpm run song -- check <id>");
