/**
 * A song, on a player that has a power switch.
 *
 * Off means off. Nothing here starts a song while the switch is off: not the
 * letter opening, not the play button. Switching it on again picks the song up
 * only if switching it off was what stopped it.
 */
import { QUIET, Sound, type SoundState } from "@/lib/audio/sound";

export interface MusicState extends SoundState {
  on: boolean;
  muted: boolean;
  volume: number;
}

export class MusicSound extends Sound<MusicState> {
  private cutShort = false;
  private notNow = false;

  /** `like` is the player this one takes the place of, whose switch and volume it keeps. */
  constructor(src: string | (() => string), private length: number, like?: MusicSound) {
    const { on, muted, volume } = like?.now() ?? { on: true, muted: false, volume: 0.9 };
    super(src, { ...QUIET, on, muted, volume }, "song");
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

  protected play(unasked = false) {
    if (!this.state.on) return;
    this.notNow = false;
    super.play(unasked);
  }

  protected make() {
    const audio = super.make();
    audio.volume = this.state.volume;
    audio.muted = this.state.muted;
    // The needle goes back to its rest, and the song to its beginning.
    audio.addEventListener("ended", () => audio === this.audio && this.say({ seconds: 0 }));
    return audio;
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
    this.audio.currentTime = to;
    this.say(this.state.at === "ended" ? { at: "paused", seconds: to } : { seconds: to });
  };
}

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
