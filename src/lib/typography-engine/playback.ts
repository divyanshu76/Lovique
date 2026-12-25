/**
 * The portrait's performance, whoever it is for.
 *
 * The page and the film both ask this for a moment and draw exactly what comes
 * back. The film used to have a camera of its own, which never went close
 * enough to read a word, and so what people downloaded was not what they had
 * just watched. There is one camera now, and it is this one.
 */
import { frameAt, typeSchedule, type Frame } from "./timeline";
import type { PortraitRenderer } from "./portrait-gl";

/** Said over the picture while it is still only words. */
export const MID_CAPTION = "I love you, in every language I could find";

/** The three things about a renderer that the performance depends on. */
type Performer = Pick<PortraitRenderer, "atlas" | "layout" | "tourSpots">;

export class Playback {
  private readonly schedule: number[];
  private readonly engine: Performer;

  constructor(engine: Performer) {
    this.engine = engine;
    this.schedule = typeSchedule(engine.atlas.words[0].text);
  }

  /** Everything about the picture `t` seconds in. The same every time it is asked. */
  at(t: number): Frame {
    const { layout, tourSpots } = this.engine;
    return frameAt({ t, schedule: this.schedule, spots: tourSpots, start: layout.start });
  }
}
