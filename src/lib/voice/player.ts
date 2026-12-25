/**
 * Playing it back.
 *
 * One sound, however many places on the page show it: the card beside the
 * letter and the one beside the portrait are the same recording at the same
 * moment. Nothing is fetched until somebody presses play, and it has nothing
 * to do with the portrait's own clock, so neither can hold the other up.
 */
export interface SoundState {
  at: "idle" | "loading" | "playing" | "paused" | "ended" | "trouble";
  seconds: number;
  trouble: string | null;
}

export class VoiceSound {
  private state: SoundState = { at: "idle", seconds: 0, trouble: null };
  private heard = new Set<() => void>();
  private audio: HTMLAudioElement | null = null;

  constructor(private src: string) {}

  now = () => this.state;
  listen = (fn: () => void) => {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  };
  private say(change: Partial<SoundState>) {
    this.state = { ...this.state, trouble: null, ...change };
    for (const fn of this.heard) fn();
  }

  toggle = () => {
    if (this.state.at === "playing" || this.state.at === "loading") this.audio?.pause();
    else this.play();
  };

  again = () => {
    if (this.audio) this.audio.currentTime = 0;
    this.play();
  };

  private play() {
    // Told to load and play inside the press itself. Safari counts the sound as
    // asked for only if nothing was waited for in between.
    if (this.state.at === "trouble") this.drop();
    const audio = (this.audio ??= this.make());
    if (this.state.at === "ended") audio.currentTime = 0;
    this.say({ at: "loading" });
    audio.play().catch((err: Error) => {
      // Pausing before it had begun is not something going wrong.
      if (err.name !== "AbortError" && audio === this.audio) void this.wrong(err.name);
    });
  }

  private make(): HTMLAudioElement {
    const audio = new Audio();
    audio.preload = "none";
    audio.src = this.src;
    const on = (type: string, fn: () => void) => audio.addEventListener(type, () => audio === this.audio && fn());
    on("playing", () => this.say({ at: "playing" }));
    on("waiting", () => this.say({ at: "loading" }));
    on("pause", () => !audio.ended && this.state.at !== "trouble" && this.say({ at: "paused", seconds: audio.currentTime }));
    on("timeupdate", () => this.state.at !== "trouble" && this.say({ seconds: audio.currentTime }));
    on("ended", () => this.say({ at: "ended", seconds: audio.currentTime }));
    on("error", () => void this.wrong("error"));
    return audio;
  }

  /** The player only knows that it failed. Whether it was the road or the file is worth telling apart. */
  private async wrong(name: string) {
    if (this.state.at === "trouble") return;
    const audio = this.audio;
    this.say({ at: "trouble", trouble: "The recording could not be played." });
    if (name === "NotAllowedError") return this.say({ at: "trouble", trouble: "Your browser stopped it. Press play once more." });
    const status = await fetch(this.src, { headers: { range: "bytes=0-1" }, cache: "no-store" }).then((r) => r.status, () => 0);
    if (audio !== this.audio) return; // they have already tried again
    this.say({
      at: "trouble",
      trouble:
        status === 410 || status === 404
          ? "The recording is no longer here."
          : status === 200 || status === 206
            ? "This browser cannot play this recording. Try opening the gift in another one."
            : "The recording did not arrive. Press play to try again.",
    });
  }

  private drop() {
    const audio = this.audio;
    this.audio = null;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }

  /** Quiet, and back to the beginning. It can be played again after. */
  reset = () => {
    this.drop();
    this.say({ at: "idle", seconds: 0 });
  };
}
