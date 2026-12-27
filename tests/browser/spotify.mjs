/**
 * Something that answers as Spotify's player does, so that the tests do not
 * depend on Spotify or play anybody's song. What it says, and when, was taken
 * down from the real one: a first word that knows nothing, then a report about
 * once a second, and at the end the last second said twice and then silence.
 */
const SCRIPT = `(() => {
  if (window.SpotifyIframeConfig?.loading) return; // as the real one does
  const all = (window.__spot = { made: [], long: window.__spotLong ?? 12, deaf: window.__spotDeaf ?? false });
  const api = { createController(seat, { uri, height }, made) {
    const heard = {}, tell = (name, data) => (heard[name] ?? []).forEach((fn) => fn({ data }));
    const frame = document.createElement("iframe");
    frame.srcdoc = "<body style='margin:0;background:#1ed760;font:16px sans-serif'>" + uri + "</body>";
    frame.style.cssText = "width:100%;height:" + height + "px";
    frame.title = "Spotify";
    frame.loading = "lazy"; // as the real one is: it is not fetched until it is near the screen
    const near = () => { const r = frame.getBoundingClientRect(); return frame.loading === "eager" || (r.height > 0 && r.top < innerHeight && r.bottom > 0); };
    const me = { uri, frame, at: 0, on: false, calls: [], gone: false };
    let clock = 0, since = 0;
    const where = () => (me.on ? me.at + performance.now() - since : me.at);
    const say = (more = {}) => tell("playback_update", { isPaused: !me.on, isBuffering: false, duration: all.long * 1000, position: Math.min(where(), all.long * 1000), playingURI: uri, ...more });
    const halt = () => { me.at = where(); me.on = false; clearInterval(clock); };
    const go = () => {
      if (all.deaf || me.on) return;
      say({ isPaused: false, isBuffering: true, duration: 0, position: 0 });
      setTimeout(() => {
        if (me.gone || me.on) return;
        me.on = true; since = performance.now(); say();
        clock = setInterval(() => { if (where() < all.long * 1000) return say(); say(); say(); halt(); me.at = 0; }, 400);
      }, 150);
    };
    Object.assign(me, { press: () => { const deaf = all.deaf; all.deaf = false; go(); all.deaf = deaf; }, halt: () => { halt(); say(); } });
    const does = (name, fn) => (...a) => { me.calls.push([name, ...a]); fn(...a); };
    all.made.push(me);
    seat.replaceWith(frame);
    made({
      addListener: (name, fn) => (heard[name] ??= []).push(fn),
      play: does("play", () => { halt(); me.at = 0; go(); }), resume: does("resume", go), pause: does("pause", () => { if (me.on) me.halt(); }),
      seek: does("seek", (s) => { me.at = s * 1000; since = performance.now(); if (me.on) say(); }),
      destroy: does("destroy", () => { halt(); me.gone = true; frame.remove(); }),
    });
    const come = setInterval(() => { if (!near()) return; clearInterval(come); tell("ready", {}); }, 60);
  } };
  window.onSpotifyIframeApiReady?.(api);
})();`;

/** Its first script, when the second does not come. */
const HALF = `window.SpotifyIframeConfig = { loading: 1 }; const a = document.createElement("script"); a.id = "spotify-iframeapi-script"; a.src = "https://embed-cdn.spotifycdn.com/second.js"; document.head.append(a);`;

/** Put it in front of this browser. What comes back is every request there was for Spotify. */
export async function spotify(ctx, { down = false, half = false, slow = 0, long = 12 } = {}) {
  const asked = Object.assign([], { down, half, slow });
  await ctx.addInitScript((s) => (window.__spotLong = s), long);
  await ctx.route(/^https:\/\/([^/]*\.)?(spotify\.com|scdn\.co|spotifycdn\.com)\//, async (r) => {
    asked.push({ url: r.request().url(), from: (await r.request().allHeaders()).referer ?? "" });
    if (asked.down || r.request().url().endsWith("/second.js")) return r.abort();
    if (asked.half) return r.fulfill({ contentType: "text/javascript", body: HALF });
    if (asked.slow) await new Promise((on) => setTimeout(on, asked.slow));
    return r.fulfill({ contentType: "text/javascript", body: SCRIPT });
  });
  return asked;
}
/** What the players that were made are doing now. */
export const cards = (page) => page.evaluate(() => (window.__spot?.made ?? []).map(({ uri, on, gone, calls }) => ({ song: uri.split(":")[2], on, gone, calls: calls.map((c) => c.join(" ")) })));
/** Spotify's card, all of it: whether it is in sight, with nothing of ours on it, at its own size. */
export const uncovered = (page) =>
  page.evaluate(() => {
    const f = document.querySelector(".spot-seat iframe");
    if (!f) return "there is none";
    const r = f.getBoundingClientRect(), out = [];
    if (Math.round(r.height) !== 80 || r.width < 230) out.push(`it is ${r.width} by ${r.height}`);
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`it is off the screen: ${r.top} to ${r.bottom} of ${innerHeight}`);
    for (const x of [0.02, 0.3, 0.5, 0.7, 0.98]) for (const y of [0.05, 0.5, 0.95]) {
      const on = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
      if (on !== f) out.push(`${on?.className || on?.tagName} is on it at ${x}, ${y}`);
    }
    for (let e = f; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 1) out.push(`${e.className} is faint`);
    return out.join("; ");
  });
