/**
 * Gets a song somebody has given leave to play ready for the music bucket.
 *
 *   npm run song                    how far each of the twenty is
 *   npm run song -- new <id>        begins licensed/<id>/song.json, with the credits we know
 *   npm run song -- check <id>      says what is missing, or lays out what to upload
 *
 * Beside song.json go the recording, as recording.m4a or .mp3, and the artwork
 * if there is leave for it, as cover.jpg, .png or .webp. What to upload is then
 * laid out in licensed/ready/songs/<id>/.
 *
 * It works on this computer only and sends nothing anywhere. Git ignores
 * `licensed/`, because recordings and agreements do not belong in the repository.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sniffMusic } from "@/lib/gift/audio";
import { sniffImage } from "@/lib/gift/guard";
import { readLicence } from "@/lib/music/licence";

const HERE = process.env.LICENSED_DIR || fileURLToPath(new URL("../licensed", import.meta.url));
const KNOWN = JSON.parse(await readFile(new URL("../production/music/recordings.json", import.meta.url), "utf8")).songs;
const [what, id] = process.argv.slice(2);
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const list = (all) => all.map((w) => `  - ${w}`).join("\n");
const readyAt = (song) => path.join(HERE, "ready", "songs", song);

/** The song as it stands in its folder: the record filled in, its files, and what is wrong. */
async function look(song) {
  const at = path.join(HERE, song);
  const names = await readdir(at).catch(() => []);
  if (!names.includes("song.json")) return null;
  let said;
  try {
    said = JSON.parse(await readFile(path.join(at, "song.json"), "utf8"));
  } catch (err) {
    return { wrong: [`song.json cannot be read: ${err.message}`] };
  }
  if (!said || typeof said !== "object" || Array.isArray(said)) return { wrong: ["song.json has to be one song, in { }"] };

  const wrong = [];
  const only = async (name) => {
    const found = names.filter((n) => path.parse(n).name === name);
    if (found.length > 1) wrong.push(`there are ${found.length} files called ${name}. Leave one`);
    return found.length === 1 ? readFile(path.join(at, found[0])) : null;
  };
  const measured = (type, bytes) => ({ type, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });

  const audio = await only("recording");
  const heard = audio && sniffMusic(audio);
  if (!audio) wrong.push("there is no recording. Put it beside song.json, as recording.m4a or recording.mp3");
  else if (!heard) wrong.push("the recording is not an MP3, M4A, Ogg or WebM file");
  const file = heard && { ...measured(heard.type, audio), seconds: heard.seconds === null ? said.file?.seconds : Math.round(heard.seconds * 10) / 10 };

  const picture = await only("cover");
  const type = picture && sniffImage(picture);
  if (picture && !type) wrong.push("the cover is not a JPEG, PNG or WebP picture");
  if (picture && !said.cover) wrong.push('there is a cover, and nothing under "cover" says who lets you show it. Take it away and the song keeps the picture drawn for it');
  if (!picture && said.cover) wrong.push('"cover" says you may show its artwork, and there is none. Put it beside song.json, or take "cover" out');
  const cover = type && said.cover ? { ...said.cover, ...measured(type, picture) } : null;

  const record = { ...said, file: file || undefined, cover: cover || undefined };
  const read = readLicence(song, record);
  // A file that is not there has been said once already.
  wrong.push(...read.wrong.filter((w) => file || !w.startsWith("file.")));
  return { record, audio, picture: cover && picture, licence: read.licence, wrong };
}

if (!what) {
  for (const [song, { title, film }] of Object.entries(KNOWN)) {
    const found = await look(song);
    const how = !found ? "not begun" : found.wrong.length ? `${found.wrong.length} missing or wrong` : "ready to upload";
    console.log(`${song.padEnd(26)}${how.padEnd(22)}${title}, ${film}`);
  }
  process.exit(0);
}
if (!["new", "check"].includes(what) || !id) stop("npm run song -- new <id>\nnpm run song -- check <id>");
if (!Object.hasOwn(KNOWN, id)) stop(`"${id}" is not one of the twenty. "npm run song" lists them.`);
const known = KNOWN[id];

if (what === "new") {
  const nobody = () => ({ holder: "", reference: "", allows: [] });
  const { title, film, singers, isrc } = known;
  const blank = {
    id, title, film, singers, isrc: isrc ?? "",
    recording: nobody(), works: [nobody()], cover: null,
    where: [], from: "", until: "", checked: { by: "", on: "" },
  };
  await mkdir(path.join(HERE, id), { recursive: true });
  const to = path.join(HERE, id, "song.json");
  await writeFile(to, `${JSON.stringify(blank, null, 2)}\n`, { flag: "wx" }).catch((err) => stop(err.code === "EEXIST" ? `${to} is there already, and was left as it is.` : err.message));
  console.log(`Begun: ${to}

Fill it in from the signed agreements, put the recording beside it, and then: npm run song -- check ${id}
Nobody has given leave until those agreements say so. What to write is in production/music/LICENSING.md.${known.note ? `\n\n${known.note}` : ""}`);
  process.exit(0);
}

const found = await look(id);
if (!found) stop(`There is no song.json in ${path.join(HERE, id)}. Begin with: npm run song -- new ${id}`);
// One laid out before may no longer be what the agreement says.
for (const name of ["song.json", "audio", "cover"]) await rm(path.join(readyAt(id), name), { force: true });
if (found.wrong.length) stop(`${known.title} would not be played:\n${list(found.wrong)}`);

const { record, licence } = found;
const unlike = ["title", "film", "isrc"].filter((k) => known[k] !== record[k]).map((k) => `${k} is "${record[k]}", and we found ${known[k] ? `"${known[k]}"` : "none"}`);
if (unlike.length) console.log(`Look again. This may be another recording, unless the label says otherwise:\n${list(unlike)}\n`);

await mkdir(readyAt(id), { recursive: true });
await writeFile(path.join(readyAt(id), "audio"), found.audio);
if (found.picture) await writeFile(path.join(readyAt(id), "cover"), found.picture);
await writeFile(path.join(readyAt(id), "song.json"), `${JSON.stringify(record, null, 2)}\n`);

const day = (at) => (Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : "no end");
console.log(`${licence.title}, ${licence.film}, would be played, if what is written there is so:
  length  ${licence.seconds} seconds
  where   ${licence.where?.join(", ") ?? "everywhere"}
  from    ${day(licence.from)}
  until   ${day(licence.until)}${licence.until <= Date.now() ? "   which is past, so it would not" : ""}
  cover   ${licence.cover ? "its own artwork" : "the one drawn for it here"}
  video   ${licence.sync ? "yes" : 'no. That takes "sync" from every one of them, and leave for the whole world'}

To put it on the site, upload what is in
  ${readyAt(id)}
to songs/${id}/ in the music bucket, song.json last. Never to the bucket the gifts are in.`);
