/**
 * Sakura petals, on a 2D canvas.
 *
 * A petal is a flat scrap of colour that tumbles and catches the light. None
 * of that needs a GPU: three dozen bezier shapes a frame costs almost
 * nothing, and a canvas gives soft edges and per-petal alpha for free, where
 * a WebGL context would cost a second compositing layer and a megabyte of
 * renderer for the same picture.
 *
 * What makes it read as falling blossom rather than confetti is depth. Each
 * petal is assigned a distance once, and that one number drives its size, its
 * speed, how pale the haze leaves it, and how far the wind can push it. The
 * near ones hurry past large and clear; the far ones drift slowly and almost
 * dissolve.
 */

export interface DriftQuality {
  petals: number;
  motes: number;
}

interface Petal {
  x: number;
  y: number;
  depth: number;
  /** Where it is in its own tumble, and how fast it turns. */
  spin: number;
  spinRate: number;
  tilt: number;
  size: number;
  sway: number;
  phase: number;
  hue: number;
}

interface Mote {
  x: number;
  y: number;
  depth: number;
  size: number;
  phase: number;
  rise: number;
}

/** Blossom pink through to the palest blush, picked per petal. */
const PETAL_TONES = [
  [243, 195, 178],
  [247, 210, 206],
  [252, 228, 228],
  [238, 183, 190],
] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The air, shared by the petals and the motes.
 *
 * Two slow waves, the longer one acting as the envelope of the shorter, so
 * the drift arrives in gusts instead of swinging like a metronome.
 */
function wind(t: number, depth: number): number {
  const long = Math.sin(t * 0.21);
  const short = Math.sin(t * 0.57 + 1.3);
  return (long * 0.7 + short * 0.3) * (0.35 + depth * 0.85);
}

export class PetalDrift {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly petals: Petal[] = [];
  private readonly motes: Mote[] = [];
  private readonly rnd = mulberry32(0x5a4b3c);

  private w = 0;
  private h = 0;
  private dpr = 1;
  private frame = 0;
  private last = 0;
  private running = false;

  /** 0 while the entrance plays, 1 once the air is full. Driven by GSAP. */
  readonly entrance = { value: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    quality: DriftQuality,
  ) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("no 2d context");
    this.ctx = ctx;

    for (let i = 0; i < quality.petals; i++) this.petals.push(this.spawn(true));
    for (let i = 0; i < quality.motes; i++) {
      this.motes.push({
        x: this.rnd(),
        y: this.rnd(),
        depth: this.rnd(),
        size: 0.8 + this.rnd() * 1.6,
        phase: this.rnd() * Math.PI * 2,
        rise: 0.004 + this.rnd() * 0.012,
      });
    }
  }

  /**
   * Petals are seeded towards the sides.
   *
   * The reading column runs down the middle of the page, and a petal crossing
   * a line of text is a petal in the way. Pushing the distribution outwards
   * costs nothing and keeps the copy clean.
   */
  private spawn(anywhere = false): Petal {
    const r = this.rnd;
    const edge = r();
    const side = r() < 0.5 ? -1 : 1;
    // Squaring pushes the mass of them towards the margins.
    const x = 0.5 + side * (0.12 + 0.38 * Math.sqrt(edge));
    const depth = r();
    return {
      x,
      y: anywhere ? r() : -0.08 - r() * 0.12,
      depth,
      spin: r() * Math.PI * 2,
      spinRate: (0.5 + r() * 1.6) * (r() < 0.5 ? -1 : 1),
      tilt: r() * Math.PI,
      size: 5 + depth * 11 + r() * 3,
      sway: 0.2 + r() * 0.7,
      phase: r() * Math.PI * 2,
      hue: Math.floor(r() * PETAL_TONES.length),
    };
  }

  resize(width: number, height: number, dpr: number) {
    this.w = width;
    this.h = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame = requestAnimationFrame(loop);
      // Clamped: a backgrounded tab returns with a huge delta, and without
      // this every petal teleports to the bottom of the screen at once.
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(now / 1000, dt);
      this.draw(now / 1000);
    };
    this.frame = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  /** One still frame, for readers who have asked for no movement. */
  drawStill() {
    this.entrance.value = 1;
    this.draw(0);
  }

  private step(t: number, dt: number) {
    for (const p of this.petals) {
      const fall = (0.028 + p.depth * 0.06) * dt;
      p.y += fall;
      p.x += (wind(t, p.depth) * 0.9 + Math.sin(t * p.sway + p.phase) * 0.5) * dt * 0.035;
      p.spin += p.spinRate * dt;

      if (p.y > 1.1) Object.assign(p, this.spawn());
      // Wrapping sideways rather than respawning keeps the sides populated.
      if (p.x < -0.1) p.x += 1.2;
      if (p.x > 1.1) p.x -= 1.2;
    }

    for (const m of this.motes) {
      m.y -= m.rise * dt;
      m.x += Math.sin(t * 0.4 + m.phase) * dt * 0.006;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = this.rnd();
      }
    }
  }

  private draw(t: number) {
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    const arrived = this.entrance.value;
    if (arrived <= 0.001) return;

    for (const m of this.motes) {
      const a = (0.1 + m.depth * 0.22) * arrived * (0.5 + 0.5 * Math.sin(t * 0.8 + m.phase));
      ctx.globalAlpha = a;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(m.x * w, m.y * h, m.size * (0.6 + m.depth * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.petals) {
      const [r, g, b] = PETAL_TONES[p.hue];
      // The far ones are washed towards the background, which is what gives
      // the field of them any depth at all.
      const haze = 1 - p.depth;
      const alpha = (0.26 + p.depth * 0.5) * arrived;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x * w, p.y * h);
      ctx.rotate(p.tilt + Math.sin(p.spin * 0.6) * 0.5);
      // Tumbling: the petal turns edge-on and all but vanishes, then opens
      // out again. Scaling one axis by a cosine is the whole trick.
      ctx.scale(Math.cos(p.spin) * 0.85 + 0.15, 1);

      ctx.fillStyle = `rgb(${Math.round(r + (255 - r) * haze * 0.35)}, ${Math.round(
        g + (255 - g) * haze * 0.35,
      )}, ${Math.round(b + (255 - b) * haze * 0.35)})`;

      const s = p.size;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.5);
      ctx.bezierCurveTo(s * 0.62, -s * 0.34, s * 0.52, s * 0.4, 0, s * 0.5);
      ctx.bezierCurveTo(-s * 0.52, s * 0.4, -s * 0.62, -s * 0.34, 0, -s * 0.5);
      ctx.fill();

      // The notch in the wide end, which is what makes it a cherry petal and
      // not a generic leaf.
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.ellipse(0, s * 0.56, s * 0.17, s * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
  }
}
