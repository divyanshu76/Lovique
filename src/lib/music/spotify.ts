/**
 * A song on Spotify, played by Spotify's own small player, in sight.
 *
 * To the rest of the record player it is a tape like any other: it can be
 * started, stopped, and asked where it is. What it says of itself is only ever
 * what Spotify's player has reported, through the calls and events that are
 * published for it. If somebody presses play on Spotify's card, that is play.
 *
 * How much is heard is for Spotify to say. Somebody signed in to it there may
 * hear the whole song. Anybody else hears the preview that Spotify has chosen,
 * which is under half a minute. So the length is not known until it plays, and
 * there is no choosing a part. It has no volume to set from outside either.
 *
 * The card is shown as it comes, and nothing is laid over it. Nothing is asked
 * of Spotify until somebody has asked for the song.
 */
import type { Tape } from "@/lib/audio/sound";

interface Update { isPaused: boolean; isBuffering: boolean; duration: number; position: number }
interface Controller {
  play(): void;
  resume(): void;
  pause(): void;
  seek(seconds: number): void;
  destroy(): void;
  addListener(name: string, fn: (e?: { data?: Partial<Update> }) => void): void;
}
interface Api {
  createController(place: HTMLElement, how: { uri: string; width: string; height: number }, made: (c: Controller) => void): void;
}
type Page = Window & { onSpotifyIframeApiReady?: (api: Api) => void; SpotifyIframeConfig?: unknown };

const SCRIPT = "https://open.spotify.com/embed/iframe-api/v1";
/** The smallest that Spotify makes it. */
const TALL = 80;
/** After it has been told something, how long what it says may still be from before. */
const SETTLES = 900;
/** With no sound by then, it is waiting for something. */
const WAITS = 8000;
/**
 * How long there is for it to come. It is three things, one after another, and on a slow line each can take ten
 * seconds. When there is no line at all the browser says so at once, and nobody waits for this.
 */
const ANSWERS = 45_000;
/** The first script fetches a second from here, under this name. */
const SECOND = { from: "https://embed-cdn.spotifycdn.com", id: "spotify-iframeapi-script" };

let api: Api | null = null;
let asked: Promise<Api> | null = null;
function answer(): Promise<Api> {
  if (api) return Promise.resolve(api);
  if (asked) return asked;
  const lost = (e: Event) => (e.target as Element | null)?.id === SECOND.id && no(new Error("second"));
  let no: (why: Error) => void = () => {}, late = 0;
  asked = new Promise<Api>((done, fails) => {
    no = fails;
    (window as Page).onSpotifyIframeApiReady = (it) => done((api = it));
    const soon = document.createElement("link");
    soon.rel = "preconnect";
    soon.href = SECOND.from;
    document.head.append(soon);
    document.addEventListener("error", lost, true);
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onerror = () => { script.remove(); no(new Error("script")); };
    document.head.append(script);
    late = window.setTimeout(() => no(new Error("late")), ANSWERS);
  }).catch((err) => {
    // So that pressing play again asks again. Its script does nothing if it finds that it was there before.
    asked = null;
    document.getElementById(SECOND.id)?.remove();
    delete (window as Page).SpotifyIframeConfig;
    throw err;
  }).finally(() => {
    window.clearTimeout(late);
    document.removeEventListener("error", lost, true);
  });
  return asked;
}

const SILENT = "Spotify did not answer. Check the connection, and press play to try again.";
const named = (name: string) => Object.assign(new Error(name), { name });

/** The song's own page, for whoever wants all of it. */
export const songAddress = (track: string) => `https://open.spotify.com/track/${track}`;

export class SpotifyTape extends EventTarget implements Tape {
  /** Why it will not play, in words. */
  fault: string | null = null;
  ended = false;
  /** In seconds, and 0 until Spotify has said. */
  length = 0;
  readonly volume = 1;
  readonly muted = false;
  private player: Controller | null = null;
  private shown = false;
  private wants = false;
  private heard = false;
  /** Whether it has played since it was put there, or last ran out. */
  private begun = false;
  private told = 0;
  /** When it last said that it was fetching. Until it is done with that, it is not the browser that holds it back. */
  private fetching = 0;
  private said = { seconds: 0, at: 0 };
  /** The last that was heard of it, for telling a pause from a pause that is over. */
  private halted = true;
  private waiting: { done: () => void; no: (err: Error) => void } | null = null;
  private clock = 0;
  private gone = false;

  constructor(private track: string, private place: () => HTMLElement | null) {
    super();
  }

  // --- what a tape can be asked
  get paused() { return !this.wants; }
  get readyState() { return this.heard ? 4 : 0; }
  /** It reports about once a second. In between, a playing song goes on by the clock. */
  get currentTime() {
    const { seconds, at } = this.said;
    return this.heard ? Math.min(this.length, seconds + Math.min(1.6, (performance.now() - at) / 1000)) : seconds;
  }
  set currentTime(seconds: number) {
    this.ended = false;
    this.said = { seconds, at: performance.now() };
    if (!this.begun) return;
    this.told = performance.now();
    this.player?.seek(Math.round(seconds));
  }

  play(): Promise<void> {
    this.waiting?.no(named("AbortError"));
    this.waiting = null;
    if (this.gone || this.fault) return Promise.reject(named("NotSupportedError"));
    this.wants = true;
    this.ended = false;
    this.told = performance.now();
    this.show();
    const started = new Promise<void>((done, no) => { this.waiting = { done, no }; });
    this.go();
    return started;
  }
  pause() {
    this.said = { seconds: this.currentTime, at: performance.now() };
    this.wants = this.heard = false;
    this.told = performance.now();
    this.waiting?.no(named("AbortError"));
    this.waiting = null;
    if (this.begun) this.player?.pause();
  }

  /** Put into the place there is for it, once there is one and it is wanted. */
  show() {
    const place = this.place();
    if (this.shown || this.gone || !place || !this.wants) return;
    this.shown = true;
    const seat = document.createElement("div");
    place.replaceChildren(seat);
    const late = window.setTimeout(() => this.fail(SILENT), ANSWERS);
    answer().then((it) => {
      if (this.gone) return window.clearTimeout(late);
      it.createController(seat, { uri: `spotify:track:${this.track}`, width: "100%", height: TALL }, (player) => {
        if (this.gone) return player.destroy();
        player.addListener("ready", () => {
          window.clearTimeout(late);
          if (this.gone || this.player) return;
          this.player = player;
          this.told = performance.now();
          this.clock = window.setInterval(this.tick, 250);
          this.go();
        });
        player.addListener("playback_update", (e) => e?.data && this.hear(e.data as Update));
      });
    }, () => { window.clearTimeout(late); this.fail(SILENT); });
  }

  /** Taken out of the page. There is no putting it back. */
  eject() {
    this.pause();
    this.gone = true;
    window.clearInterval(this.clock);
    this.player?.destroy();
    this.player = null;
    this.place()?.replaceChildren();
  }

  private go() {
    if (!this.player || !this.wants) return;
    if (this.begun) this.player.resume();
    else this.player.play();
  }

  // --- what it says
  private tell(type: string) { this.dispatchEvent(new Event(type)); }
  private fail(why: string) {
    if (this.fault || this.gone) return;
    this.fault = why;
    this.wants = this.heard = false;
    this.waiting?.no(named("NotSupportedError"));
    this.waiting = null;
    this.tell("error");
  }

  private hear({ isPaused, isBuffering, duration, position }: Update) {
    if (this.gone || this.fault) return;
    const now = performance.now(), settled = now - this.told > SETTLES;
    if (duration > 0) this.length = duration / 1000;
    this.halted = isPaused;
    if (isPaused) {
      // It also says that it is paused when it has run out.
      if (this.heard && this.length && this.currentTime >= this.length - 0.7) return this.finish();
      if (this.wants && settled && this.begun) this.stopped(position / 1000);
      return;
    }
    if (isBuffering || !duration) {
      this.fetching = now;
      if (this.wants && this.heard) {
        this.said = { seconds: this.currentTime, at: now };
        this.heard = false;
        this.tell("waiting");
      }
      return;
    }
    if (!this.wants) {
      // Still from before it was told to stop, or it has just run out, or else pressed on Spotify's card.
      if (!settled || position >= duration) return;
      this.wants = true;
    }
    this.begun = true;
    this.said = { seconds: position / 1000, at: now };
    if (position >= duration - 20) return this.finish();
    if (!this.heard) {
      this.heard = true;
      this.ended = false;
      this.waiting?.done();
      this.waiting = null;
      this.tell("playing");
    } else this.tell("timeupdate");
  }

  private tick = () => {
    const now = performance.now();
    if (this.heard) {
      // Told only when something changes, it does not always say that the end has come.
      if (now - this.said.at > 1500 && this.currentTime >= this.length - 0.05) this.finish();
      else this.tell("timeupdate");
    } else if (this.wants && this.waiting && now - Math.max(this.told, this.fetching) > WAITS) {
      // The browser will not let a page start it, most likely. Pressing the card still does.
      this.waiting.no(named("NotAllowedError"));
      this.waiting = null;
    } else if (this.wants && this.begun && this.halted && now - this.told > 3000) this.stopped(this.said.seconds);
  };

  private stopped(seconds: number) {
    this.wants = this.heard = false;
    this.said = { seconds, at: performance.now() };
    this.tell("pause");
  }
  private finish() {
    this.said = { seconds: this.length, at: performance.now() };
    this.wants = this.heard = this.begun = false;
    this.ended = true;
    this.told = performance.now();
    this.tell("ended");
  }
}
