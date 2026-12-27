/**
 * Something that can be heard, and the rule that there is only ever one.
 *
 * One sound, however many places on the page show it: the card beside the
 * letter and the one beside the portrait are the same recording at the same
 * moment. Nothing is fetched until it is asked for, and it has nothing to do
 * with the portrait's own clock, so neither can hold the other up.
 */
export interface SoundState {
  /** `blocked` is a browser that will not let a page start a sound by itself. */
  at: "idle" | "loading" | "playing" | "paused" | "ended" | "trouble" | "blocked";
  seconds: number;
  trouble: string | null;
}
export const QUIET: SoundState = { at: "idle", seconds: 0, trouble: null };

/** What a sound is played from: the browser's own player, or one that can be asked the same things. */
export interface Tape extends EventTarget {
  play(): Promise<void>;
  pause(): void;
  currentTime: number;
  volume: number;
  muted: boolean;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly readyState: number;
}

/* Whoever is speaking has the floor, and starting to is asking the last one to
   stop. Finishing gives it back to nobody: what was interrupted stays quiet
   until somebody wants it again. */
interface Speaker { hush: () => void }
let speaking: Speaker | null = null;
export function takeFloor(who: Speaker) {
  const last = speaking;
  speaking = who;
  if (last && last !== who) last.hush();
}
export function leaveFloor(who: Speaker) {
  if (speaking === who) speaking = null;
}
/** Quiet, please: for the microphone, which would hear it. */
export const clearFloor = () => {
  speaking?.hush();
  speaking = null;
};

export class Sound<S extends SoundState = SoundState> implements Speaker {
  protected state: S;
  protected audio: Tape | null = null;
  private heard = new Set<() => void>();
  private over = false;
  /** Counting down to the first note, for one that is being held back. */
  private cue: number | null = null;
  /** Whether the element there is now has been started inside a press before. */
  private asked = false;

  /** `src` may be a way of making it, for what is only worth making if it is played. */
  constructor(private src: string | (() => string), first: S, private noun: string) {
    this.state = first;
  }

  now = () => this.state;
  listen = (fn: () => void) => {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  };
  private get from() {
    if (typeof this.src !== "string") this.src = this.src();
    return this.src;
  }
  protected say(change: Partial<S>) {
    const was = this.state;
    this.state = { ...was, trouble: null, ...change };
    this.changed(was);
    for (const fn of this.heard) fn();
  }
  /** Before anybody is told, for whatever has to have moved with it. */
  protected changed(was: S) {
    void was;
  }
  protected put(change: Partial<SoundState>) {
    this.say(change as Partial<S>);
  }

  protected get going() {
    return this.state.at === "playing" || this.state.at === "loading";
  }

  toggle = () => {
    if (this.going) this.hush();
    else this.play();
  };

  /** Said at once and not when the browser gets round to it, so that a second press is never taken for the first. */
  hush = () => {
    if (!this.going) return;
    this.uncue();
    this.audio?.pause();
    this.put({ at: "paused", seconds: this.audio?.currentTime ?? 0 });
  };

  again = () => {
    const going = this.state.at === "playing";
    if (going) this.put({ seconds: 0 });
    if (this.audio) this.audio.currentTime = 0;
    if (!going) this.play();
  };

  /** How long to hold the first note back, in milliseconds. */
  protected lead(unasked: boolean): number {
    void unasked;
    return 0;
  }
  protected uncue() {
    if (this.cue !== null) clearTimeout(this.cue);
    this.cue = null;
  }

  /** `unasked` when no one pressed play: then being refused is not a fault. */
  protected play(unasked = false) {
    if (this.over) return;
    takeFloor(this);
    this.uncue();
    if (this.state.at === "trouble") this.drop();
    const audio = (this.audio ??= this.make());
    if (this.state.at === "ended") audio.currentTime = 0;
    this.put({ at: "loading" });
    const wait = this.lead(unasked);
    if (wait <= 0) return this.start(audio, unasked);
    // Held back, but asked for inside the press itself, which is the only time
    // Safari listens. It also sets the sound on its way in the meantime.
    if (!this.asked) {
      audio.play().catch((err: Error) => {
        if (!unasked || err.name !== "NotAllowedError" || audio !== this.audio) return;
        this.uncue();
        this.refused();
      });
      audio.pause();
      this.asked = true;
    }
    this.cue = window.setTimeout(() => {
      this.cue = null;
      if (audio === this.audio) this.start(audio, unasked);
    }, wait);
  }

  private start(audio: Tape, unasked: boolean) {
    this.asked = true;
    const begun = () => {
      if (audio === this.audio && !audio.paused && audio.readyState >= 3 && this.state.at === "loading") this.put({ at: "playing" });
    };
    audio.play().then(begun, (err: Error) => {
      // Pausing before it had begun is not something going wrong.
      if (err.name === "AbortError" || audio !== this.audio) return;
      if (unasked && err.name === "NotAllowedError") this.refused();
      else void this.wrong(err.name);
    });
  }
  private refused() {
    leaveFloor(this);
    this.put({ at: "blocked" });
  }

  protected tape(): Tape {
    const audio = new Audio();
    audio.preload = "none";
    audio.src = this.from;
    return audio;
  }
  protected letGo(audio: Tape) {
    audio.pause();
    if (!(audio instanceof HTMLMediaElement)) return;
    audio.removeAttribute("src");
    audio.load();
  }

  protected make(): Tape {
    const audio = this.tape();
    const on = (type: string, fn: () => void) => audio.addEventListener(type, () => audio === this.audio && fn());
    // The browser tells of things a moment after they were so. What is believed
    // is how the element stands now, and never a pause or a start since undone.
    on("playing", () => !audio.paused && this.put({ at: "playing" }));
    on("waiting", () => !audio.paused && this.state.at === "playing" && this.put({ at: "loading" }));
    on("pause", () => audio.paused && !audio.ended && this.cue === null && this.going && this.put({ at: "paused", seconds: audio.currentTime }));
    on("timeupdate", () => (this.state.at === "playing" || this.state.at === "paused") && this.put({ seconds: audio.currentTime }));
    on("ended", () => {
      leaveFloor(this);
      this.put({ at: "ended", seconds: audio.currentTime });
    });
    on("error", () => void this.wrong("error"));
    return audio;
  }

  /** The player only knows that it failed. Whether it was the road or the file is worth telling apart. */
  protected async wrong(name: string) {
    if (this.state.at === "trouble") return;
    const audio = this.audio;
    this.uncue();
    leaveFloor(this);
    this.put({ at: "trouble", trouble: `The ${this.noun} could not be played.` });
    // One whose road was cut still thinks that it is playing, and may have some left to play.
    audio?.pause();
    if (name === "NotAllowedError") return this.put({ at: "trouble", trouble: "Your browser stopped it. Press play once more." });
    const status = await fetch(this.from, { headers: { range: "bytes=0-1" }, cache: "no-store" }).then((r) => r.status, () => 0);
    if (audio !== this.audio) return; // they have already tried again
    this.put({
      at: "trouble",
      trouble:
        status === 410 || status === 404
          ? `The ${this.noun} is no longer here.`
          : status === 200 || status === 206
            ? `This browser cannot play this ${this.noun}. Try opening the gift in another one.`
            : `The ${this.noun} did not arrive. Press play to try again.`,
    });
  }

  private drop() {
    const audio = this.audio;
    this.uncue();
    this.audio = null;
    this.asked = false;
    if (audio) this.letGo(audio);
  }

  /** The gift it came in has closed. What had already arrived is let go of too. */
  end = () => {
    this.over = true;
    this.reset();
    this.put({ at: "trouble", trouble: `The ${this.noun} is no longer here.` });
  };

  /** Quiet, and back to the beginning. It can be played again after. */
  reset = () => {
    leaveFloor(this);
    this.drop();
    this.put({ at: "idle", seconds: 0 });
  };
}
