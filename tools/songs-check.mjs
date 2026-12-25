/**
 * Asks Spotify whether each song of the catalogue is still there, by the lookup
 * it publishes for that, and says what it is called.
 *
 *   npm run songs:check
 *
 * It cannot tell whether one is closed to some countries: that is only heard by
 * playing it there.
 */
import { CATALOGUE } from "../src/lib/music/catalogue.ts";

const plain = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const rows = await Promise.all(CATALOGUE.map(async ({ id, title, spotify }) => {
  if (!spotify) return { id, ok: true, says: "is not on Spotify" };
  const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${spotify}`)}`).catch(() => null);
  if (!res?.ok) return { id, ok: false, says: res ? `is not there (${res.status})` : "Spotify could not be reached" };
  const said = (await res.json()).title;
  return { id, ok: plain(said).startsWith(plain(title)), says: said };
}));
for (const { id, ok, says } of rows) console.log(`${ok ? "ok " : "NO "} ${id.padEnd(20)} ${says}`);
if (rows.some((r) => !r.ok)) process.exitCode = 1;
