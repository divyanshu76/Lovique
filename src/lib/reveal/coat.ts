/**
 * The coating over a hidden message: a thin skin of clay on paper, pressed
 * with blossom, that comes away under a finger.
 *
 * It is painted once. After that every touch only takes away, so a scratch
 * costs a few small stamps and the rest of the canvas is never drawn again.
 */

/** How much of the message has been uncovered is counted in squares, not pixels. */
const ACROSS = 26;
const DOWN = 32;

export class Uncovered {
  private seen = new Uint8Array(ACROSS * DOWN);

  /** All in fractions of the whole: where, and how far around it. */
  mark(x: number, y: number, rx: number, ry: number) {
    const x0 = Math.max(0, Math.floor((x - rx) * ACROSS)), x1 = Math.min(ACROSS - 1, Math.floor((x + rx) * ACROSS));
    const y0 = Math.max(0, Math.floor((y - ry) * DOWN)), y1 = Math.min(DOWN - 1, Math.floor((y + ry) * DOWN));
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const dx = ((i + 0.5) / ACROSS - x) / rx, dy = ((j + 0.5) / DOWN - y) / ry;
        if (dx * dx + dy * dy <= 1) this.seen[j * ACROSS + i] = 1;
      }
    }
  }

  /** What part of this box has been seen, from 0 to 1. */
  within(left: number, top: number, right: number, bottom: number): number {
    let all = 0, seen = 0;
    for (let j = 0; j < DOWN; j++) {
      for (let i = 0; i < ACROSS; i++) {
        const x = (i + 0.5) / ACROSS, y = (j + 0.5) / DOWN;
        if (x < left || x > right || y < top || y > bottom) continue;
        all++;
        seen += this.seen[j * ACROSS + i];
      }
    }
    return all ? seen / all : 0;
  }
}

/** The petal of the mark on the expired page and in the icon. */
export const PETAL = "M0-5C-21-14-21-37-6-45L0-39 6-45C21-37 21-14 0-5Z";

/** The same every time: a pattern, not weather. x, y, size, turn. */
const BLOSSOMS = [
  [0.17, 0.13, 0.17, 0.3], [0.8, 0.09, 0.12, 1.1], [0.52, 0.27, 0.1, 0.7], [0.93, 0.36, 0.16, 0.1], [0.08, 0.44, 0.12, 0.9],
  [0.86, 0.66, 0.11, 0.5], [0.2, 0.72, 0.15, 1.2], [0.56, 0.86, 0.17, 0.2], [0.94, 0.93, 0.13, 0.8], [0.06, 0.95, 0.1, 0.4],
] as const;

export class ScratchCoat {
  private ctx: CanvasRenderingContext2D;
  private brush: HTMLCanvasElement;
  private turn = 0;
  readonly radius: number;

  constructor(private canvas: HTMLCanvasElement) {
    const { width, height } = canvas.getBoundingClientRect();
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    // A fingertip, on anything from a small phone to a desk.
    this.radius = Math.min(34, Math.max(21, width * 0.062)) * scale;
    this.ctx = canvas.getContext("2d")!;
    this.brush = rough(this.radius);
    this.paint();
  }

  private paint() {
    const { ctx } = this;
    const { width: w, height: h } = this.canvas;
    ctx.globalCompositeOperation = "source-over";
    const clay = ctx.createLinearGradient(0, 0, w * 0.55, h);
    clay.addColorStop(0, "#fae0d5");
    clay.addColorStop(0.5, "#f3c9b8");
    clay.addColorStop(1, "#eab8a4");
    ctx.fillStyle = clay;
    ctx.fillRect(0, 0, w, h);

    const petal = new Path2D(PETAL);
    // Pressed in while it was soft: dark where the light does not reach, and
    // pale on the lip that faces it. Up and to the left, like everything here.
    for (const [x, y, size, turn] of BLOSSOMS) {
      const s = (size * w) / 90;
      const lip = Math.max(1, w / 520);
      for (const [dx, dy, ink] of [[lip, lip, "rgb(255 250 244 / 0.6)"], [-lip, -lip, "rgb(164 88 68 / 0.3)"], [0, 0, "#efc3b1"]] as const) {
        ctx.save();
        ctx.translate(x * w + dx, y * h + dy);
        ctx.rotate(turn);
        ctx.scale(s, s);
        ctx.fillStyle = ink;
        for (let i = 0; i < 5; i++) {
          ctx.rotate((Math.PI * 2) / 5);
          ctx.fill(petal);
        }
        ctx.restore();
      }
    }

    ctx.fillStyle = ctx.createPattern(grain(), "repeat")!;
    ctx.fillRect(0, 0, w, h);

    // The edge of it is thicker than the middle.
    const rim = Math.max(8, w * 0.035);
    for (const [x0, y0, x1, y1, ink] of [
      [0, 0, 0, rim, "255 252 248 / 0.55"], [0, 0, rim, 0, "255 252 248 / 0.4"],
      [0, h, 0, h - rim, "164 88 68 / 0.24"], [w, 0, w - rim, 0, "164 88 68 / 0.18"],
    ] as const) {
      const edge = ctx.createLinearGradient(x0, y0, x1, y1);
      edge.addColorStop(0, `rgb(${ink})`);
      edge.addColorStop(1, `rgb(${ink.split("/")[0]}/ 0)`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, w, h);
    }
  }

  /** From one point to the next, in fractions of the whole. */
  scratch(from: [number, number], to: [number, number], seen: Uncovered) {
    const { ctx, radius: r } = this;
    const { width: w, height: h } = this.canvas;
    const [ax, ay, bx, by] = [from[0] * w, from[1] * h, to[0] * w, to[1] * h];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.34)));
    for (let i = 1; i <= steps; i++) {
      const x = ax + ((bx - ax) * i) / steps;
      const y = ay + ((by - ay) * i) / steps;
      // What is left standing around it: a lit lip and a shaded one. Only ever
      // on clay that is still there, and gone again when that goes too.
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = "rgb(255 252 247 / 0.2)";
      disc(ctx, x + r * 0.07, y + r * 0.09, r * 1.06);
      ctx.fillStyle = "rgb(150 78 58 / 0.13)";
      disc(ctx, x - r * 0.05, y - r * 0.07, r * 1.05);
      ctx.globalCompositeOperation = "destination-out";
      ctx.save();
      ctx.translate(x, y);
      // A thumb does not land the same way twice.
      ctx.rotate((this.turn += 2.4));
      ctx.drawImage(this.brush, -r * 1.1, -r * 1.1, r * 2.2, r * 2.2);
      ctx.restore();
      seen.mark(x / w, y / h, (r * 0.95) / w, (r * 0.95) / h);
    }
  }
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** A round that is not quite round, with crumbs at its edge. */
function rough(r: number): HTMLCanvasElement {
  const size = Math.ceil(r * 2.2);
  const c = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const g = c.getContext("2d")!;
  g.translate(size / 2, size / 2);
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const d = r * (0.9 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 11) + 0.03 * Math.sin(a * 17 + 2));
    g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  g.fill();
  for (let i = 0; i < 16; i++) disc(g, Math.cos(i * 2.4) * r * (0.96 + (i % 4) * 0.03), Math.sin(i * 2.4) * r * (0.96 + (i % 4) * 0.03), r * (0.02 + (i % 3) * 0.018));
  return c;
}

let paper: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (paper) return paper;
  const size = 160;
  paper = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const g = paper.getContext("2d")!;
  const image = g.createImageData(size, size);
  let seed = 7;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const v = (seed >>> 16) & 255;
    image.data.set(v > 127 ? [255, 250, 244, (v - 127) / 5] : [140, 76, 58, (127 - v) / 8], i);
  }
  g.putImageData(image, 0, 0);
  return paper;
}
