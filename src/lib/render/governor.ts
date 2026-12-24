/**
 * Deciding how much picture a device can afford.
 *
 * Nothing about a phone's name or core count says how fast its GPU will be
 * ten minutes from now, once it is warm. So the only input here is how long
 * frames are actually taking. When they run long for a sustained stretch the
 * drawing surface is made smaller; when they have been comfortable for much
 * longer than that, it is made larger again.
 *
 * Two things stop it hunting. Going up is far slower than coming down, and
 * every ascent that fails doubles the wait before the next is tried. And if
 * making the picture smaller does not make frames any quicker, pixels were
 * never the problem — a phone in low-power mode simply refreshes at thirty —
 * so the sharpness is given back and the pace is held at an even thirty,
 * which looks far better than a pace that wanders between the two.
 */

export const SCALES = [1, 0.85, 0.72, 0.6] as const;

const WINDOW = 36;
const SLOW = 21.5;
const COMFORTABLE = 18.2;
const PATIENCE = 8;

export class Governor {
  private rung = 0;
  private half = false;
  private sum = 0;
  private count = 0;
  private slow = 0;
  private calm = 0;
  private patience = PATIENCE;
  /** The average before the last step down, to see whether it helped. */
  private before = 0;
  private futile = 0;
  private sinceUp = Infinity;

  /** Multiplier for the drawing surface, 1 being full sharpness. */
  get scale(): number {
    return SCALES[this.rung];
  }

  /** The frame rate being aimed for. */
  get fps(): 60 | 30 {
    return this.half ? 30 : 60;
  }

  get strain(): "easy" | "strained" | "overloaded" {
    if (this.half) return "overloaded";
    return this.rung > 0 ? "strained" : "easy";
  }

  /**
   * Report how long the last frame took. Returns true when something changed.
   *
   * Long gaps are ignored: a tab coming back, or a one-off hitch, says
   * nothing about what the device can sustain.
   */
  note(ms: number): boolean {
    if (this.half || ms > 180 || ms <= 0) return false;
    this.sum += ms;
    if (++this.count < WINDOW) return false;
    const average = this.sum / this.count;
    this.sum = 0;
    this.count = 0;
    this.sinceUp++;

    if (average > SLOW) {
      this.calm = 0;
      if (++this.slow < 2) return false;
      this.slow = 0;
      return this.down(average);
    }
    this.slow = 0;
    this.futile = 0;
    if (average > COMFORTABLE || this.rung === 0) {
      this.calm = 0;
      return false;
    }
    if (++this.calm < this.patience) return false;
    this.calm = 0;
    this.rung--;
    this.sinceUp = 0;
    this.before = 0;
    return true;
  }

  private down(average: number): boolean {
    if (this.sinceUp < 6) this.patience = Math.min(128, this.patience * 2);
    if (this.before && average > this.before * 0.9) this.futile++;
    this.before = average;
    if (this.futile >= 2) {
      // Fewer pixels bought nothing. Give them back and settle the pace.
      this.rung = this.rung >= 2 ? this.rung - 2 : 0;
      this.half = true;
      return true;
    }
    if (this.rung < SCALES.length - 1) {
      this.rung++;
      return true;
    }
    this.half = true;
    return true;
  }
}
