/**
 * A song, on a player that has a power switch.
 *
 * Off means off. Nothing here starts a song while the switch is off: not the
 * letter opening, not the play button. Switching it on again picks the song up
 * only if switching it off was what stopped it.
 *
 * It has the arm as well. Where the needle is follows from what the sound is
 * doing and from nothing else, so there is one clock and not two. Pressing play
 * sends the arm across at once, and the first note comes as it lands.
 */
import { QUIET, Sound, leaveFloor, takeFloor, type SoundState, type Tape } from "@/lib/audio/sound";
import { usualClip, type Clip, type Part } from "./clip";
import type { Soundtrack } from "./song";
import { SpotifyTape, songAddress } from "./spotify";
import { RESTING, TAKES, armAngle, reachOf, swung, type Arm } from "./tonearm";

export interface MusicState extends SoundState {
  on: boolean;
  muted: boolean;
  volume: number;
  /** How long it is, in seconds, and 0 where that is not known yet. */
  long: number;
  /** How long the song is that there is a part to choose of, and which part, for one that Spotify plays. */
  whole: number;
  part: Part | null;
}

export class MusicSound extends Sound<MusicState> {
  private cutShort = false;
  protected notNow = false;
  private move: { from: Arm; to: "rest" | "groove"; began: number; takes: number } = { from: RESTING, to: "rest", began: 0, takes: 0 };
  /** How many record players show it. With none, there is no needle to wait for. */
  private decks = 0;
  private still = false;

  /** `like` is the player this one takes the place of, whose switch, volume and arm it keeps. */
  constructor(src: string | (() => string), protected length: number, like?: MusicSound) {
    const { on, muted, volume } = like?.now() ?? { on: true, muted: false, volume: 0.9 };
    super(src, { ...QUIET, on, muted, volume, long: length, whole: 0, part: null }, "song");
    if (!like) return;
    this.still = like.still;
    this.send("rest", like.arm());
  }

  /** A record player that shows it, for as long as it does. `still` where nothing should be seen to move. */
  deck = (still: boolean) => {
    this.decks++;
    this.still = still;
    return () => void this.decks--;
  };

  // --- the arm
  private send(to: "rest" | "groove", from: Arm, takes?: number) {
    this.move = { from, to, began: performance.now(), takes: this.still ? 0 : (takes ?? TAKES[to] * reachOf(from, this.goal(to))) };
  }
  private goal(to: "rest" | "groove", state = this.state): Arm {
    if (to === "rest") return RESTING;
    // While it plays, the sound itself is asked: what was last said of it is a quarter of a second old.
    const seconds = state.at === "playing" && this.audio ? this.audio.currentTime : state.seconds;
    return { angle: armAngle(this.length ? seconds / this.length : 0), down: 1 };
  }
  private armIn(state: MusicState, now = performance.now()): Arm {
    const { from, to, began, takes } = this.move;
    return swung(from, this.goal(to, state), takes > 0 ? (now - began) / takes : 1);
  }
  arm = (now = performance.now()): Arm => this.armIn(this.state, now);
  /** What it is doing: on its rest, on the record, or on its way. */
  get armAt(): "rest" | "down" | "up" {
    const { to, began, takes } = this.move;
    if (performance.now() - began < takes) return "up";
    return to === "rest" ? "rest" : "down";
  }

  protected changed(was: MusicState) {
    const { at, on, seconds } = this.state;
    const to = on && (at === "loading" || at === "playing" || at === "paused") ? "groove" : "rest";
    if (to !== this.move.to) return this.send(to, this.armIn(was));
    if (to === "rest") return;
    // Taken to another place in the song: a short hop there.
    const from = was.at === "playing" && this.audio ? this.audio.currentTime : was.seconds;
    if (seconds !== was.seconds && Math.abs(seconds - from) > 0.3) this.send(to, this.armIn(was), TAKES.hop);
  }
  /** Until the needle is down. Not for a song that begins by itself, which nobody is watching for. */
  protected lead(unasked: boolean) {
    return unasked || !this.decks ? 0 : this.move.began + this.move.takes - performance.now();
  }

  /** Once, as the letter opens. If the browser says no, it is not asked again. */
  begin = () => {
    if (this.state.at === "idle" && !this.notNow) this.play(true);
  };

  /** Told "not now": it is ready for whenever play is pressed, and does not ask again by itself. */
  later = () => {
    if (this.state.at !== "blocked") return;
    this.notNow = true;
    this.say({ at: "paused", seconds: 0 });
  };

  /** Quiet, the arm back on its rest, and the song at its beginning. */
  stop = () => {
    if (!this.going && this.state.at !== "paused") return;
    this.uncue();
    leaveFloor(this);
    this.notNow = true;
    this.say({ at: "idle", seconds: 0 });
    if (!this.audio) return;
    this.audio.pause();
    this.audio.currentTime = 0;
  };

  protected play(unasked = false) {
    if (!this.state.on) return;
    this.notNow = false;
    super.play(unasked);
  }

  protected make() {
    const audio = super.make();
    this.settle(audio);
    // The needle goes back to its rest, and the song to its beginning.
    audio.addEventListener("ended", () => audio === this.audio && this.say({ seconds: 0 }));
    return audio;
  }

  protected settle(audio: Tape) {
    audio.volume = this.state.volume;
    audio.muted = this.state.muted;
  }

  power = (on: boolean) => {
    if (on === this.state.on) return;
    if (!on) {
      this.cutShort = this.going;
      this.hush();
      // One that was still waiting for its first press is not waiting any more.
      this.say(this.state.at === "blocked" ? { on, at: "idle" } : { on });
    } else {
      this.say({ on });
      if (this.cutShort) this.play();
      this.cutShort = false;
    }
  };

  mute = (muted: boolean) => {
    if (this.audio) this.audio.muted = muted;
    this.say({ muted });
  };

  /** Turning it up is also wanting to hear it. */
  loud = (volume: number) => {
    if (this.audio) {
      this.audio.volume = volume;
      this.audio.muted = false;
    }
    this.say({ volume, muted: false });
  };

  seek = (seconds: number) => {
    if (!this.audio || this.state.at === "trouble") return;
    const to = Math.min(Math.max(0, seconds), Math.max(0, this.length - 0.05));
    this.say(this.state.at === "ended" ? { at: "paused", seconds: to } : { seconds: to });
    this.audio.currentTime = to;
  };
}

/**
 * A song that Spotify plays, on a card of its own that is always in sight.
 *
 * The record, the arm and the keys are the same, and follow what Spotify's
 * player says of itself. Two things differ. It never begins by itself, since
 * until somebody asks for it Spotify is not to be told that anybody is here.
 * And the first note does not wait for the needle: that is for Spotify to say.
 *
 * Which part of it is played can be changed while it is on, since the card would
 * otherwise have to come again. `choosing` is for whoever has yet to choose one:
 * as soon as it is known how much there is, they have the usual part of it.
 */
export class SpotifySound extends MusicSound {
  private place: HTMLElement | null = null;

  constructor(readonly song: string, part: Part | null = null, private choosing = false, like?: MusicSound) {
    super(songAddress(song), 0, like);
    this.state = { ...this.state, part, whole: part?.of ?? 0 };
  }

  /** Another part of it. What was playing was of a part that is not chosen any more. */
  cut = (clip: Clip) => {
    const { whole, part, at } = this.state;
    if (!whole || (part && part.start === clip.start && part.length === clip.length)) return;
    this.hush();
    const next = { ...clip, of: whole };
    (this.audio as SpotifyTape | null)?.cut(next, true);
    this.length = this.audio ? next.length : 0;
    this.say({ part: next, long: this.length, seconds: 0, at: at === "trouble" || at === "blocked" ? at : this.audio ? "paused" : "idle" });
  };

  /** Where the card is to be seen, for as long as that is there. */
  seat = (place: HTMLElement) => {
    this.place = place;
    (this.audio as SpotifyTape | null)?.show();
    return () => {
      if (this.place === place) this.place = null;
    };
  };
  /** Whether there is a card to be seen. */
  get out() {
    return this.audio !== null;
  }

  protected tape() {
    const tape = new SpotifyTape(this.song, () => this.place, this.state.part);
    tape.addEventListener("playing", () => {
      if (tape !== this.audio) return;
      const { full } = tape;
      let { part } = this.state;
      if (this.choosing && (!part || Math.abs(part.of - full) > 1.5)) tape.cut((part = { ...usualClip(full), of: full }), false);
      if (tape.length !== this.length || part !== this.state.part || full !== this.state.whole) this.say({ long: (this.length = tape.length), whole: full, part, at: this.state.at });
      if (this.going) return;
      // Pressed on the card itself: then it is what is speaking, and it is on.
      takeFloor(this);
      this.notNow = false;
      if (!this.state.on) this.say({ on: true });
    });
    return tape;
  }
  /** Its loudness is Spotify's own, and is set on the device. */
  protected settle() {}
  protected letGo(tape: Tape) {
    (tape as SpotifyTape).eject();
  }
  protected lead() {
    return 0;
  }

  begin = () => {
    if (this.state.at === "idle" && !this.notNow && this.state.on) this.say({ at: "blocked" });
  };

  /** Stopped, and the card put away until it is asked for again. */
  away = () => {
    this.notNow = true;
    this.reset();
  };

  protected async wrong(name: string) {
    if (this.state.at === "trouble") return;
    leaveFloor(this);
    if (name === "NotAllowedError") return this.say({ at: "blocked", trouble: "Your browser is waiting for you. Press play on the Spotify card." });
    this.say({ at: "trouble", trouble: (this.audio as SpotifyTape | null)?.fault ?? "Spotify could not play this song. Press play to try again." });
  }
}

/** The right player for a song, whoever it is that plays it. */
export const soundOf = ({ src, seconds, spotify, part }: Pick<Soundtrack, "src" | "seconds" | "spotify" | "part">): MusicSound =>
  spotify ? new SpotifySound(spotify, part) : new MusicSound(src, seconds);

/** An iPhone's volume belongs to its buttons, and a page's slider does nothing. */
let settable: boolean | undefined;
export function volumeWorks(): boolean {
  if (settable === undefined) {
    const a = new Audio();
    a.volume = 0.5;
    settable = a.volume === 0.5;
  }
  return settable;
}
