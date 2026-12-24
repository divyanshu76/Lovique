/**
 * The choreography.
 *
 * One pure function of elapsed time gives every animated value for a frame.
 * Keeping it pure — no state, no event handlers, no tweens in flight — means
 * replaying is just setting the clock back to zero, scrubbing is free, and the
 * whole sequence can be reasoned about by reading one file.
 *
 * The story it tells: three words are typed, the camera pulls back to find them
 * surrounded by thousands more, the words turn into the photograph, and then the
 * picture is toured slowly so you can see that it really is made of language.
 */

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Classic smoothstep between two times. */
const step = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

/** Smoother still — zero acceleration at both ends. Used for the camera. */
const glide = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * x * (x * (6 * x - 15) + 10);
};

export const TIMING = {
  typeStart: 0.9,
  perChar: 0.26,
  /** An extra beat before the last word, the way a person types. */
  lastWordPause: 0.63,
  charFade: 0.16,
  caretOut: 4.6,
  pullBack: [4.1, 15.0] as const,
  reveal: [4.3, 9.5] as const,
  photo: [9.6, 15.2] as const,
  line1In: [6.6, 7.8] as const,
  line1Out: [10.4, 11.6] as const,
  line2In: [14.6, 15.8] as const,
  line2Out: [18.0, 19.2] as const,
  line2Back: [30.0, 31.4] as const,
  tourIn: [18.0, 21.4] as const,
  tourOut: [27.6, 31.0] as const,
  tourZoom: 2.7,
} as const;

/** When each character of the opening word appears. */
export function typeSchedule(text: string): number[] {
  const chars = [...text];
  const lastSpace = text.lastIndexOf(" ");
  const out: number[] = [];
  let t = TIMING.typeStart;
  for (let i = 0; i < chars.length; i++) {
    out.push(t);
    t += TIMING.perChar;
    if (lastSpace >= 0 && i === lastSpace) t += TIMING.lastWordPause;
  }
  return out;
}

export interface Frame {
  zoom: number;
  x: number;
  y: number;
  /** 0..1 words arriving. */
  reveal: number;
  /** 0..1 words becoming the photograph. */
  photo: number;
  /** How many characters of the opening word are showing (fractional). */
  typed: number;
  caret: number;
  spot: number;
  spotX: number;
  spotY: number;
  line1: number;
  line2: number;
  /** True once the picture has settled and the hint may show. */
  settled: boolean;
}

export interface FrameInput {
  t: number;
  schedule: number[];
  spots: [number, number][];
  start: { zoom: number; y: number };
}

export function frameAt({ t, schedule, spots, start }: FrameInput): Frame {
  const pull = glide(TIMING.pullBack[0], TIMING.pullBack[1], t);

  let typed = 0;
  for (const at of schedule) typed += step(at, at + TIMING.charFade, t);

  // The tour: in, hold, out.
  const tour =
    glide(TIMING.tourIn[0], TIMING.tourIn[1], t) *
    (1 - glide(TIMING.tourOut[0], TIMING.tourOut[1], t));

  // Which pair of spots we are between.
  const travel = clamp((t - 19.6) / 4.1, 0, spots.length - 1);
  const leg = Math.min(spots.length - 2, Math.floor(travel));
  const legT = glide(0, 1, travel - leg);
  const a = spots[leg] ?? [0, 0];
  const b = spots[leg + 1] ?? a;
  // A little wander on top, so the camera never looks mechanical.
  const sx = lerp(a[0], b[0], legT) + 0.01 * Math.sin(t * 0.9);
  const sy = lerp(a[1], b[1], legT) + 0.008 * Math.cos(t * 0.75);

  const tourZoom = Math.exp(Math.log(TIMING.tourZoom) * tour);
  // How far the camera must travel to put the spot in the middle. Scaled so it
  // does not move at all until it has actually zoomed in on something.
  const follow = (1 - 1 / tourZoom) * 1.1;

  return {
    // At t=0 the camera is right up against the opening word; by the end of the
    // pull-back it is at 1:1 with the whole portrait.
    zoom:
      Math.exp(Math.log(start.zoom * (1 + 0.03 * Math.max(0, 1 - t / 4))) * (1 - pull)) *
      tourZoom,
    x: sx * follow,
    y: lerp(start.y, 0, pull) + sy * follow,
    reveal: step(TIMING.reveal[0], TIMING.reveal[1], t),
    photo: step(TIMING.photo[0], TIMING.photo[1], t),
    typed,
    caret:
      t < TIMING.caretOut
        ? (t < TIMING.typeStart - 0.1 || t > schedule[schedule.length - 1] + 0.15
            ? +(Math.sin(t * 7.4) > -0.2)
            : 1) * (1 - step(TIMING.caretOut - 0.4, TIMING.caretOut, t))
        : 0,
    spot: step(0.15, 0.9, tour),
    spotX: sx,
    spotY: sy,
    line1:
      step(TIMING.line1In[0], TIMING.line1In[1], t) *
      (1 - step(TIMING.line1Out[0], TIMING.line1Out[1], t)),
    line2: Math.max(
      step(TIMING.line2In[0], TIMING.line2In[1], t) *
        (1 - step(TIMING.line2Out[0], TIMING.line2Out[1], t)),
      step(TIMING.line2Back[0], TIMING.line2Back[1], t),
    ),
    settled: t > TIMING.photo[1],
  };
}

/** Where the whole sequence has finished and only the breathing is left. */
export const TIMELINE_END = TIMING.line2Back[1];

/** The frame to show when the visitor has asked for less motion. */
export function restingFrame(spots: [number, number][]): Frame {
  return {
    zoom: 1,
    x: 0,
    y: 0,
    reveal: 1,
    photo: 1,
    typed: 99,
    caret: 0,
    spot: 0,
    spotX: spots[0]?.[0] ?? 0,
    spotY: spots[0]?.[1] ?? 0,
    line1: 0,
    line2: 1,
    settled: true,
  };
}
