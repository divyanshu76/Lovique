/**
 * The song under the film.
 *
 * Decoded whole and played into the recorder and nowhere else, so nothing is
 * heard while the film is made. It comes in softly, goes out with the last of
 * the picture or at its own end, whichever is sooner, and is turned down as far
 * as it takes for its loudest moment to be short of the most a file can hold.
 */
export const FADE_IN = 1.2;
export const FADE_OUT = 2.6;
const LOUDEST = 0.85;

/** How loud, to begin with and all the way through. */
export function levelFor(peak: number): number {
  return peak > LOUDEST ? LOUDEST / peak : 1;
}

/** When it has begun to fade and when it is gone, in seconds from the start. */
export function fadesFor(song: number, film: number): { full: number; from: number; gone: number } {
  const gone = Math.min(song, film);
  // A very short one has less of everything rather than two fades that cross.
  const full = Math.min(FADE_IN, gone * 0.25);
  return { full, from: Math.max(full, gone - Math.min(FADE_OUT, gone * 0.4)), gone };
}

export class Score {
  readonly track: MediaStreamTrack;
  private ctx: AudioContext;
  private song: AudioBuffer;
  private out: MediaStreamAudioDestinationNode;
  private constructor(ctx: AudioContext, song: AudioBuffer) {
    this.ctx = ctx;
    this.song = song;
    this.out = ctx.createMediaStreamDestination();
    this.track = this.out.stream.getAudioTracks()[0];
    // Silence, from now on. With nothing connected nothing at all comes out, and
    // a recorder given a track with nothing in it waits for it: the picture would
    // stand still for a second and the song would begin before it moved.
    const hush = ctx.createConstantSource();
    hush.offset.value = 0;
    hush.connect(this.out);
    hush.start();
  }

  /** `ctx` is made in the press that asked for the film, or it may not be allowed to run. */
  static async open(ctx: AudioContext, src: string): Promise<Score> {
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const song = await ctx.decodeAudioData(await res.arrayBuffer());
      await ctx.resume();
      return new Score(ctx, song);
    } catch {
      throw new Error("The song could not be fetched, so the video was not made. Try again, or leave the song out.");
    }
  }

  /** With the first frame. `film` is how long the film is. */
  start(film: number) {
    const { ctx, song } = this;
    let peak = 0;
    for (let c = 0; c < song.numberOfChannels; c++) for (const v of song.getChannelData(c)) if (Math.abs(v) > peak) peak = Math.abs(v);
    const level = levelFor(peak);
    const { full, from, gone } = fadesFor(song.duration, film);
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + full);
    gain.gain.setValueAtTime(level, now + from);
    gain.gain.linearRampToValueAtTime(0, now + gone);
    const player = ctx.createBufferSource();
    player.buffer = song;
    player.connect(gain).connect(this.out);
    player.start(now, 0, gone);
  }

  // Its clock stops and goes on with the film's.
  pause = () => void this.ctx.suspend();
  resume = () => void this.ctx.resume();
}
