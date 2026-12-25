/**
 * Looks at a song somebody has given leave to play, before it is put in the bucket.
 *
 *   npm run licence -- <id> <the recording>                    what to write under "file"
 *   npm run licence -- <id> <the recording> <library.json>     whether it would be played
 *
 * It reads two files on this computer and sends nothing anywhere. The site is
 * silent about an agreement that does not say enough, and just does not play the
 * song. This says why. Keep recordings and agreements out of the repository: the
 * folder `licensed/` is ignored by git for that.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sniffMusic } from "@/lib/gift/audio";
import { entryOf } from "@/lib/music/catalogue";
import { LARGEST, readLicence } from "@/lib/music/licence";

const [id, recording, agreed] = process.argv.slice(2);
const stop = (why) => {
  console.error(why);
  process.exit(1);
};

if (!id || !recording) stop("npm run licence -- <id> <the recording> [library.json]");
const entry = entryOf(id);
if (!entry?.film) stop(`"${id}" is not one of the twenty. The names are in src/lib/music/catalogue.ts.`);
const known = JSON.parse(await readFile(new URL("../production/music/recordings.json", import.meta.url), "utf8")).songs[id];

const bytes = await readFile(recording).catch(() => stop(`There is no file at ${recording}`));
const heard = sniffMusic(bytes);
if (!heard) stop("That is not an MP3, M4A, Ogg or WebM recording.");
if (bytes.length > LARGEST) stop(`That is ${bytes.length} bytes and ${LARGEST} is the most. Ask for a shorter cut, or a lower bit rate.`);
const file = {
  type: heard.type,
  seconds: heard.seconds === null ? null : Math.round(heard.seconds * 10) / 10,
  bytes: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
};
console.log(`${entry.title}, ${entry.film}\n\n"file": ${JSON.stringify(file, null, 2)}\n`);
if (file.seconds === null) console.log("How long it is could not be read. Write it in yourself.\n");
if (!agreed) process.exit(0);

let all;
try {
  all = JSON.parse(await readFile(agreed, "utf8"));
} catch (err) {
  stop(`${agreed} cannot be read, and with it like that no song at all would play: ${err.message}`);
}
if (!all || !Object.hasOwn(all, id)) stop(`There is nothing under "${id}" in ${agreed}.`);
const { licence, wrong } = readLicence(all[id]);
if (!licence) stop(`It would not be played:\n${wrong.map((w) => `  - ${w}`).join("\n")}`);
if (licence.bytes !== file.bytes || licence.sha256 !== file.sha256) stop("It would not be played: the agreement is for another file than this one.");
if (licence.type !== file.type) stop(`It would not be played properly: this is ${file.type}, and the agreement says ${licence.type}.`);

if (known?.isrc !== all[id].isrc) {
  console.log(`Look again: ${all[id].isrc} is not the code we found for this recording (${known?.isrc ?? "none was found"}). It may be another version of the song.\n`);
}
const day = (at) => (Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : "no end");
console.log(`It would be played, if what is written there is so:
  where   ${licence.where?.join(", ") ?? "everywhere"}
  from    ${day(licence.from)}
  until   ${day(licence.until)}${licence.until < Date.now() ? "   which is past" : ""}
  video   ${licence.sync ? "yes" : 'no. That takes "sync" from every one of them, and leave for the whole world'}

Put the recording at music/library/${id} first, and library.json at music/library.json after it.`);
