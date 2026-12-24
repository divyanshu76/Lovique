"use client";

/**
 * The keepsake film.
 *
 * This is not a recording of the page. Nothing here reads the DOM, and no part
 * of the interface can appear in it. The film is drawn from scratch onto a
 * canvas of its own, and the portrait inside it comes from the same WebGL
 * engine the site uses, with a camera of its own (storyboard.ts).
 *
 * Give it a time and it draws that moment; give it the same time twice and it
 * draws the same thing. So the film does not depend on how fast the machine
 * is: a slow one drops frames rather than making a different, longer film.
 */

import { PortraitRenderer } from "@/lib/typography-engine/portrait-gl";
import { openMask, TYPE_UNIT } from "@/lib/typography-engine/atlas";
import { ROW_PITCH } from "@/lib/typography-engine/layout";
import { prepareTone } from "@/lib/image-processing/prepare";
import { makeRng } from "@/lib/typography-engine/rng";
import { framingOf, type FramingId } from "@/lib/framing";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { TonedPhoto } from "@/lib/image-processing/tone";
import type { StyleMode } from "@/lib/typography-engine/types";
import { accentAt, chooseAccents, ramp, shotAt, type Accent, type Seat } from "./storyboard";

export { FILM_SECONDS } from "./storyboard";

const INK = "#4f5a50";
const ACCENTS = ["#f8cdbc", "#a9dbe6", "#fdeccb", "#d3ecd9", "#f6b7a4", "#bfe3ec"];

const WORDMARK = '"Nunito", ui-rounded, system-ui, sans-serif';
const SERIF = '"Shippori Mincho", "Noto Serif", Georgia, serif';
const CAPTION = 'Georgia, "Noto Serif", serif';

/** The print, once set down: this much of the frame, and this far from the top. */
const PRINT_SCALE = 0.79;
const PRINT_TOP = 0.058;

type Sheet = HTMLCanvasElement;
function sheet(w: number, h: number): [Sheet, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("This browser cannot compose the film.");
  return [c, ctx];
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The atlas's letterforms, white on black, as something that can be drawn. */
async function lettersOf(engine: PortraitRenderer): Promise<CanvasImageSource> {
  const { sharp, w, h } = engine.atlas;
  if (sharp instanceof Blob) return openMask(sharp);
  const [c, ctx] = sheet(w, h);
  const image = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = sharp[i];
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

interface Petal {
  x: number;
  y: number;
  /** 0 far away, 1 passing close to the lens. */
  near: number;
  spin: number;
  phase: number;
  sprite: number;
}

interface Riser extends Accent {
  sprite: Sheet;
  /** World width the sprite stands for at its natural size. */
  spriteW: number;
  spriteH: number;
}

export interface FilmOptions {
  photo: DecodedPhoto;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  /** The words under the picture. */
  title: string;
  /** The line that closes the film. Usually the sender's name. */
  signature: string;
}

/**
 * One film, ready to be asked for frames.
 *
 * Everything that can be drawn beforehand is — the table, the mount, the
 * petals, the glowing words — because anything with a blur in it is far too
 * slow to make thirty times a second alongside a video encoder.
 */
export class Film {
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;

  private ctx: CanvasRenderingContext2D;
  private worldW: number;
  private focus: [number, number];
  private shade: number;
  private table: Sheet;
  private mount: Sheet;
  private mountPad: number;
  private vignette: Sheet;
  private petalArt: Sheet[];
  private petals: Petal[];
  private risers: Riser[];

  private constructor(
    private opts: FilmOptions,
    private gl: HTMLCanvasElement,
    private engine: PortraitRenderer,
    toned: TonedPhoto,
    letters: CanvasImageSource,
  ) {
    this.worldW = framingOf(opts.framing).aspect;
    this.width = gl.width;
    this.height = gl.height;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser cannot compose the film.");
    this.ctx = ctx;
    this.shade = opts.colour === "colour" ? 1 : 0;
    this.focus = toned.spots[0] ?? [0, 0.08];

    this.table = this.makeTable();
    this.mountPad = this.width * 0.09;
    this.mount = this.makeMount();
    this.vignette = this.makeVignette();
    this.petalArt = ["#f3c3b2", "#fbdccd", "#f0b09c"].map((c) => this.makePetal(c));

    const rng = makeRng(0x5a4c);
    this.petals = Array.from({ length: 22 }, (_, i) => ({
      x: rng(),
      y: rng(),
      near: i < 4 ? 0.8 + rng() * 0.2 : rng() * 0.55,
      spin: 0.5 + rng() * 1.1,
      phase: rng() * Math.PI * 2,
      sprite: Math.floor(rng() * 3),
    }));
    this.risers = this.raiseWords(toned, letters);
  }

  static async open(opts: FilmOptions, height: number): Promise<Film> {
    const aspect = framingOf(opts.framing).aspect;
    // H.264 wants even dimensions on both axes; an odd one is rejected
    // outright by some encoders and quietly padded by others.
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const gl = document.createElement("canvas");
    gl.height = even(height);
    gl.width = even(gl.height * aspect);

    const engine = await PortraitRenderer.open(gl, aspect);
    try {
      // The film moves whatever this device's own preference is: it is a file
      // for someone else, and it only plays when they press play.
      engine.setSway(1);
      const toned = await prepareTone(opts.photo, opts.crop, aspect);
      engine.setPhoto(toned);
      // A face that is still loading would be quietly replaced by a fallback,
      // and by a different one on a different run.
      await Promise.all([
        document.fonts.load(`800 60px ${WORDMARK}`, "LOVIQUE"),
        document.fonts.load(`600 60px ${SERIF}`, `${opts.title}${opts.signature}` || "L"),
      ]).catch(() => {});
      const letters = await lettersOf(engine);
      const film = new Film(opts, gl, engine, toned, letters);
      if (letters instanceof ImageBitmap) letters.close();
      return film;
    } catch (err) {
      engine.dispose();
      throw err;
    }
  }

  // --- drawn once --------------------------------------------------------------

  private makeTable(): Sheet {
    const { width: W, height: H } = this;
    const [c, ctx] = sheet(W, H);
    const wash = ctx.createLinearGradient(0, 0, W * 0.35, H);
    wash.addColorStop(0, "#cfe6e6");
    wash.addColorStop(0.45, "#e3eee4");
    wash.addColorStop(1, "#fde8d3");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);
    const warm = ctx.createRadialGradient(W * 0.86, H * 0.94, 0, W * 0.86, H * 0.94, W);
    warm.addColorStop(0, "rgba(243,195,178,0.5)");
    warm.addColorStop(1, "rgba(243,195,178,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, H);
    return c;
  }

  /** The clay tray the print sits in, with a hole where the picture goes. */
  private makeMount(): Sheet {
    const w = this.width * PRINT_SCALE;
    const h = this.height * PRINT_SCALE;
    const p = this.mountPad;
    const rim = this.width * 0.02;
    const r = this.width * 0.045;
    const [c, ctx] = sheet(w + p * 2, h + p * 2);
    const slab = () => rounded(ctx, p - rim, p - rim, w + rim * 2, h + rim * 2, r + rim);

    ctx.fillStyle = "#fbe3cf";
    ctx.shadowColor = "rgba(101,113,102,0.42)";
    ctx.shadowBlur = this.width * 0.055;
    ctx.shadowOffsetX = this.width * 0.012;
    ctx.shadowOffsetY = this.width * 0.028;
    slab();
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Lit from the upper left, like everything else.
    ctx.save();
    slab();
    ctx.clip();
    ctx.lineWidth = rim * 0.9;
    ctx.shadowBlur = rim * 0.8;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    ctx.strokeStyle = ctx.shadowColor = "rgba(255,255,255,0.85)";
    ctx.translate(rim * 0.35, rim * 0.35);
    rounded(ctx, p - rim * 1.5, p - rim * 1.5, w + rim * 4, h + rim * 4, r + rim);
    ctx.stroke();
    ctx.strokeStyle = ctx.shadowColor = "rgba(196,142,116,0.5)";
    ctx.translate(-rim * 0.7, -rim * 0.7);
    rounded(ctx, p - rim * 2.5, p - rim * 2.5, w + rim * 4, h + rim * 4, r + rim);
    ctx.stroke();
    ctx.restore();

    ctx.globalCompositeOperation = "destination-out";
    rounded(ctx, p, p, w, h, r);
    ctx.fill();
    return c;
  }

  private makeVignette(): Sheet {
    const [c, ctx] = sheet(this.width / 4, this.height / 4);
    ctx.scale(c.width, c.height);
    const g = ctx.createRadialGradient(0.5, 0.48, 0.34, 0.5, 0.5, 0.78);
    g.addColorStop(0, "rgba(24,30,26,0)");
    g.addColorStop(1, "rgba(24,30,26,0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1, 1);
    return c;
  }

  /** One petal, notched at the tip and shaded towards its base. */
  private makePetal(colour: string): Sheet {
    const s = Math.max(24, this.width * 0.075);
    const [c, ctx] = sheet(s, s);
    ctx.translate(s / 2, s * 0.94);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-0.42, -0.2, -0.44, -0.72, -0.1, -0.86);
    ctx.lineTo(0, -0.76);
    ctx.lineTo(0.1, -0.86);
    ctx.bezierCurveTo(0.44, -0.72, 0.42, -0.2, 0, 0);
    const g = ctx.createLinearGradient(-0.2, -0.86, 0.16, 0);
    g.addColorStop(0, "#fff3ec");
    g.addColorStop(0.45, colour);
    g.addColorStop(1, "#dd8f7c");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.moveTo(0, -0.06);
    ctx.quadraticCurveTo(-0.03, -0.4, 0, -0.7);
    ctx.stroke();
    return c;
  }

  // --- the words that stand up -------------------------------------------------

  /** Pick them, and cut each out of the atlas with its glow already round it. */
  private raiseWords(toned: TonedPhoto, letters: CanvasImageSource): Riser[] {
    const { atlas, layout } = this.engine;
    const seats: Seat[] = [];
    layout.rows.forEach((row, r) => {
      const y = layout.top - (r + 0.5) * layout.pitch;
      for (const w of row) {
        seats.push({ word: w.word, x: (w.x0 + w.x1) / 2, y, half: (w.x1 - w.x0) / 2 });
      }
    });

    /** How empty the photograph is there: dark, plain, and away from its focus. */
    const quiet = (x: number, y: number, halfW: number, halfH: number) => {
      let sum = 0;
      let peak = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -3; i <= 3; i++) {
          const u = (x + (i / 3) * halfW) / this.worldW + 0.5;
          const v = 0.5 - (y + j * halfH);
          const px = Math.min(toned.width - 1, Math.max(0, Math.floor(u * toned.width)));
          const py = Math.min(toned.height - 1, Math.max(0, Math.floor(v * toned.height)));
          const tone = toned.pixels[(py * toned.width + px) * 4 + 3] / 255;
          sum += tone;
          peak = Math.max(peak, tone);
        }
      const away = Math.min(
        1,
        ...toned.spots.map(([sx, sy]) => Math.hypot((x - sx) / (halfW + 0.15), (y - sy) / 0.2)),
      );
      return away < 1 ? 0 : 1 - (sum / 21) * 0.8 - peak * 0.2;
    };

    const scale = ROW_PITCH / TYPE_UNIT;
    return chooseAccents(seats, this.worldW, this.focus, quiet).map((accent) => {
      const word = atlas.words[accent.word];
      const x0 = Math.floor(word.u[0] * atlas.w);
      const y0 = Math.floor(word.u[1] * atlas.h);
      const w = Math.ceil(word.u[2] * atlas.w) - x0;
      const h = Math.ceil(word.u[3] * atlas.h) - y0;
      const [mask, m] = sheet(w, h);
      m.drawImage(letters, x0, y0, w, h, 0, 0, w, h);
      const image = m.getImageData(0, 0, w, h);
      const tint = parseInt(ACCENTS[accent.tone % ACCENTS.length].slice(1), 16);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          // White on black in, tinted on nothing out.
          image.data[i + 3] = image.data[i];
          image.data[i] = tint >> 16;
          image.data[i + 1] = (tint >> 8) & 255;
          image.data[i + 2] = tint & 255;
        }
      m.putImageData(image, 0, 0);

      const pad = 40;
      const [sprite, s] = sheet(w + pad * 2, h + pad * 2);
      s.shadowColor = ACCENTS[accent.tone % ACCENTS.length];
      s.shadowBlur = 26;
      s.globalAlpha = 0.55;
      s.drawImage(mask, pad, pad);
      s.shadowBlur = 0;
      s.shadowColor = "transparent";
      s.globalAlpha = 1;
      s.drawImage(mask, pad, pad);
      return {
        ...accent,
        sprite,
        spriteW: sprite.width * scale,
        spriteH: sprite.height * scale,
      };
    });
  }

  /**
   * Draw one moment of every scene, and wait until it has really been drawn.
   *
   * Drivers finish compiling a shader, and upload an image, the first time
   * something is drawn with it. Better now than in the opening second.
   */
  warmUp() {
    for (const t of [16.3, 14, 10.4, 6, 0]) this.draw(t);
    this.engine.settle();
  }

  // --- drawn every frame ---------------------------------------------------------

  /** Draw the moment at `t` seconds. */
  draw(t: number) {
    const { ctx, width: W, height: H } = this;
    const shot = shotAt({
      t,
      start: this.engine.layout.start,
      focus: this.focus,
      worldW: this.worldW,
    });

    // The picture is one rectangle throughout: the whole frame to begin with,
    // and the print by the end. Same shape at both ends, so it only scales.
    const k = 1 + (PRINT_SCALE - 1) * shot.print;
    const w = W * k;
    const h = H * k;
    const x = (W - w) / 2;
    const y = H * PRINT_TOP * shot.print;

    ctx.globalAlpha = 1;
    if (shot.print > 0) ctx.drawImage(this.table, 0, 0);

    if (shot.card < 1) {
      ctx.save();
      if (shot.card > 0) {
        ctx.globalAlpha = 1 - shot.card;
        ctx.translate(0, -shot.card * H * 0.02);
      }

      this.engine.draw(shot.frame, t, this.shade);
      ctx.save();
      if (shot.print > 0) {
        // Square corners while it fills the frame, softening as it leaves it.
        rounded(ctx, x, y, w, h, Math.max(0.01, W * 0.045 * Math.min(1, shot.print * 3) * (k / PRINT_SCALE)));
        ctx.clip();
      }
      ctx.drawImage(this.gl, x, y, w, h);
      if (shot.print < 1) {
        ctx.globalAlpha *= (1 - shot.print) * (0.55 + 0.45 * (1 - shot.frame.photo));
        ctx.drawImage(this.vignette, x, y, w, h);
      }
      ctx.restore();

      if (shot.hush > 0) this.drawRisers(t, shot.frame, shot.hush);
      if (shot.print > 0.02) {
        const s = k / PRINT_SCALE;
        const p = this.mountPad * s;
        ctx.save();
        ctx.globalAlpha *= Math.min(1, shot.print * 4);
        ctx.drawImage(this.mount, x - p, y - p, this.mount.width * s, this.mount.height * s);
        ctx.restore();
      }
      this.drawTitle(shot.title);
      ctx.restore();
    }

    this.drawPetals(t, shot.print, shot.frame.zoom);
    if (shot.card > 0) this.drawCard(t, shot.card);
  }

  private drawRisers(t: number, frame: ReturnType<typeof shotAt>["frame"], hush: number) {
    const { ctx, width: W, height: H } = this;
    const camera = this.engine.camera(frame, t);
    const px = H * camera.zoom; // pixels to one unit of the picture

    for (const r of this.risers) {
      const up = accentAt(r, t);
      if (up <= 0.001) continue;
      const cx = W / 2 + (r.x - camera.x) * px;
      const cy = H / 2 - (r.y - camera.y) * px;
      // Grows by proportion, not by amount, or it would seem to jump at first.
      const s = Math.exp(Math.log(r.grow) * up) * px;
      const w = r.spriteW * s;
      const h = r.spriteH * s;

      // The mosaic steps back a little behind it, so that it can be read.
      ctx.save();
      ctx.globalAlpha = up * hush * 0.78;
      ctx.translate(cx, cy);
      ctx.scale(w * 0.56, h * 0.6);
      const dim = ctx.createRadialGradient(0, 0, 0.2, 0, 0, 1);
      dim.addColorStop(0, "rgba(28,34,30,0.95)");
      dim.addColorStop(0.55, "rgba(28,34,30,0.6)");
      dim.addColorStop(1, "rgba(28,34,30,0)");
      ctx.fillStyle = dim;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = Math.min(1, up * 3);
      ctx.drawImage(r.sprite, cx - w / 2, cy - h / 2 - up * H * 0.006, w, h);
      ctx.restore();
    }
  }

  private drawPetals(t: number, print: number, zoom: number) {
    const { ctx, width: W, height: H } = this;
    // The camera drawing back carries the nearer petals past it: parallax.
    const push = Math.log(Math.max(1, zoom)) * 0.09;
    for (const p of this.petals) {
      // In front of the picture only a few, and faint; once it is a print on a
      // table, the air belongs to them again.
      const show = p.near > 0.7 ? 0.34 + 0.3 * print : 0.12 + 0.68 * print;
      const y = ((p.y + t * (0.026 + p.near * 0.05)) % 1.24) - 0.12;
      const x = p.x + Math.sin(t * 0.5 * p.spin + p.phase) * (0.02 + p.near * 0.035);
      const px = (0.5 + (x - 0.5) * (1 + push * (1 + p.near * 2))) * W;
      const py = (0.5 + (y - 0.5) * (1 + push * (1 + p.near * 2))) * H;
      const turn = t * p.spin + p.phase;
      const size = W * (0.016 + p.near * 0.034);
      ctx.save();
      ctx.globalAlpha = show * (0.7 + 0.3 * Math.cos(turn * 0.7));
      ctx.translate(px, py);
      ctx.rotate(turn * 0.55);
      // Seen edge-on a petal is nearly a line, which is what makes it tumble
      // instead of sliding about as a flat shape.
      ctx.scale(0.3 + 0.7 * Math.abs(Math.cos(turn * 0.8)), 1);
      ctx.drawImage(this.petalArt[p.sprite], -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  private drawTitle(show: number) {
    const text = this.opts.title.trim();
    if (!text || show <= 0.004) return;
    const { ctx, width: W, height: H } = this;
    const unit = Math.min(W, H);
    const from = H * (PRINT_TOP + PRINT_SCALE) + this.width * 0.02;
    const room = H - from;

    let size = Math.min(unit * 0.056, room * 0.42);
    ctx.save();
    ctx.globalAlpha *= show;
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const face = () => (ctx.font = `600 ${Math.round(size)}px ${SERIF}`);
    face();
    let lines = this.wrap(text, W * 0.84);
    if (lines.length > 1) {
      size = Math.min(size, room * 0.27);
      face();
      lines = this.wrap(text, W * 0.84);
    }
    const lead = size * 1.24;
    const mid = from + room * 0.47 + (1 - show) * unit * 0.014;
    lines.forEach((line, i) => ctx.fillText(line, W / 2, mid + (i - (lines.length - 1) / 2) * lead, W * 0.9));
    ctx.restore();
  }

  private drawCard(t: number, show: number) {
    const { ctx, width: W, height: H } = this;
    const unit = Math.min(W, H);
    const who = this.opts.signature.trim();
    const mid = H * 0.5;

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = INK;

    // One line after another, each settling as the next arrives.
    const line = (delay: number, y: number, draw: (y: number) => void) => {
      const a = show * ramp(t, 15.9 + delay, 16.7 + delay);
      if (a <= 0.004) return;
      ctx.globalAlpha = a;
      draw(y + (1 - a) * unit * 0.018);
    };
    if (who) {
      line(0, mid - unit * 0.13, (y) => {
        ctx.font = `600 ${Math.round(unit * 0.05)}px ${SERIF}`;
        ctx.fillText(`With love, ${who}`, W / 2, y, W * 0.86);
      });
    }
    line(0.15, mid, (y) => {
      ctx.font = `800 ${Math.round(unit * 0.112)}px ${WORDMARK}`;
      ctx.shadowColor = "rgba(101,113,102,0.3)";
      ctx.shadowBlur = unit * 0.018;
      ctx.shadowOffsetY = unit * 0.008;
      ctx.fillText("LOVIQUE", W / 2, y, W * 0.9);
      ctx.shadowColor = "transparent";
    });
    line(0.4, mid + unit * 0.1, (y) => {
      ctx.font = `italic 400 ${Math.round(unit * 0.036)}px ${CAPTION}`;
      ctx.fillText("Every pixel holds a little love.", W / 2, y, W * 0.9);
    });
    ctx.restore();
  }

  private wrap(text: string, max: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && this.ctx.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    // Two lines is all there is room for. The rest goes on the second, where
    // it is set narrower rather than cut off.
    return lines.length > 2 ? [lines[0], lines.slice(1).join(" ")] : lines;
  }

  dispose() {
    this.engine.dispose();
    // Canvas memory is not freed promptly on iOS unless it is given up.
    const all = [this.gl, this.canvas, this.table, this.mount, this.vignette, ...this.petalArt, ...this.risers.map((r) => r.sprite)];
    for (const c of all) c.width = c.height = 1;
  }
}
