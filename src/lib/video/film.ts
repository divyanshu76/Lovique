"use client";

/**
 * The keepsake film.
 *
 * It is the portrait's own performance, drawn again at the size of a film. The
 * words, the camera, the tour with its magnifier and the captions come from
 * the same `Playback` the page is playing, and are drawn by the same engine:
 * second for second, what is saved is what was watched.
 *
 * It is still not a recording of the page. Nothing here reads the DOM, and no
 * button or hint can appear in it. Give it a time and it draws that moment;
 * give it the same time twice and it draws the same thing. So the film does
 * not depend on how fast the machine is, or on anybody's finger.
 */

import { PortraitRenderer } from "@/lib/typography-engine/portrait-gl";
import { MID_CAPTION, Playback } from "@/lib/typography-engine/playback";
import { prepareTone } from "@/lib/image-processing/prepare";
import { framingOf, type FramingId } from "@/lib/framing";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { StyleMode } from "@/lib/typography-engine/types";
import { CARD_AT, FILM_SECONDS, cutAt, ramp } from "./cut";

const INK = "#4f5a50";
const CREAM = "#fde8d3";
const WORDMARK = '"Nunito", ui-rounded, system-ui, sans-serif';
const SERIF = '"Shippori Mincho", "Noto Serif", Georgia, serif';
const CAPTION = 'Georgia, "Noto Serif", "Times New Roman", serif';

type Sheet = HTMLCanvasElement;
function sheet(w: number, h: number): [Sheet, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("This browser cannot compose the film.");
  return [c, ctx];
}

export interface FilmOptions {
  photo: DecodedPhoto;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  /** The words over the picture. */
  title: string;
  /** The line that closes the film. Usually the sender's name. */
  signature: string;
}

/** One film, ready to be asked for frames. */
export class Film {
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;

  private ctx: CanvasRenderingContext2D;
  private playback: Playback;
  private shade: number;
  private mid: Sheet;
  private title: Sheet;
  private table: Sheet;

  private constructor(
    private opts: FilmOptions,
    private gl: HTMLCanvasElement,
    private engine: PortraitRenderer,
  ) {
    this.width = gl.width;
    this.height = gl.height;
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser cannot compose the film.");
    this.ctx = ctx;
    this.playback = new Playback(engine);
    this.shade = opts.colour === "colour" ? 1 : 0;
    this.mid = this.makeCaption(MID_CAPTION);
    this.title = this.makeCaption(opts.title.trim());
    this.table = this.makeTable();
  }

  /** `short` is the shorter side: 1080 makes a 4:5 film 1080 by 1350. */
  static async open(opts: FilmOptions, short: number): Promise<Film> {
    const aspect = framingOf(opts.framing).aspect;
    // H.264 wants even dimensions on both axes; an odd one is rejected
    // outright by some encoders and quietly padded by others.
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const gl = document.createElement("canvas");
    gl.width = even(short * Math.max(1, aspect));
    gl.height = even(short * Math.max(1, 1 / aspect));

    const engine = await PortraitRenderer.open(gl, aspect);
    try {
      // The film moves whatever this device's own preference is: it is a file
      // for someone else, and it only plays when they press play.
      engine.setSway(1);
      engine.setPhoto(await prepareTone(opts.photo, opts.crop, aspect));
      // A face that is still loading would be quietly replaced by a fallback,
      // and by a different one on a different run.
      await Promise.all([
        document.fonts.load(`800 60px ${WORDMARK}`, "LOVIQUE"),
        document.fonts.load(`600 60px ${SERIF}`, opts.signature || "L"),
        document.fonts.load(`italic 400 60px ${CAPTION}`, opts.title || "L"),
      ]).catch(() => {});
      return new Film(opts, gl, engine);
    } catch (err) {
      engine.dispose();
      throw err;
    }
  }

  // --- drawn once --------------------------------------------------------------

  /**
   * A caption as the page sets it: `.line` in globals.css, on a stage 520 pixels
   * wide. It goes by the width in every framing, and a phone, which has less of
   * it and smaller letters, comes to the same. Kept in step with that by hand.
   */
  private makeCaption(text: string): Sheet {
    const px = this.width / 520;
    const size = 27.2 * px;
    const lead = size * 1.35;
    const [, ruler] = sheet(1, 1);
    const font = `italic 400 ${size}px ${CAPTION}`;
    ruler.font = font;
    const lines = balance(text, Math.min(352 * px, this.width - 40 * px), (s) => ruler.measureText(s).width);
    const top = 17.6 * px;
    const [c, ctx] = sheet(this.width, top + lines.length * lead + 56 * px);
    const shade = ctx.createLinearGradient(0, 0, 0, c.height);
    shade.addColorStop(0, "rgba(38,44,39,0.92)");
    shade.addColorStop(0.55, "rgba(38,44,39,0.66)");
    shade.addColorStop(1, "rgba(38,44,39,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = font;
    ctx.fillStyle = CREAM;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "#262c27";
    // Twice for the shadows and once more for clean letters over them.
    for (const blur of [16, 5, 0]) {
      ctx.shadowBlur = blur * px;
      lines.forEach((line, i) => ctx.fillText(line, this.width / 2, top + (i + 0.5) * lead, this.width - 20 * px));
    }
    return c;
  }

  private makeTable(): Sheet {
    const { width: W, height: H } = this;
    const [c, ctx] = sheet(W, H);
    const wash = ctx.createLinearGradient(0, 0, W * 0.35, H);
    wash.addColorStop(0, "#cfe6e6");
    wash.addColorStop(0.45, "#e3eee4");
    wash.addColorStop(1, CREAM);
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);
    const warm = ctx.createRadialGradient(W * 0.86, H * 0.94, 0, W * 0.86, H * 0.94, W);
    warm.addColorStop(0, "rgba(243,195,178,0.5)");
    warm.addColorStop(1, "rgba(243,195,178,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, H);
    return c;
  }

  /**
   * Draw one moment of everything, and wait until it has really been drawn.
   *
   * Drivers finish compiling a shader, and upload an image, the first time
   * something is drawn with it. Better now than in the opening second.
   */
  warmUp() {
    for (const s of [FILM_SECONDS, 22, 14, 6, 0]) this.draw(s);
    this.engine.settle();
  }

  /**
   * How long a frame takes here, in milliseconds: the middle one of a few from
   * all through the film. Not the average, which one hiccup would decide.
   */
  pace(): number {
    const took = [5, 8, 11, 14, 17, 20, 23, 26, 29].map((s) => {
      const began = performance.now();
      this.draw(s);
      this.engine.settle();
      return performance.now() - began;
    });
    return took.sort((a, b) => a - b)[took.length >> 1];
  }

  // --- drawn every frame ---------------------------------------------------------

  /** Draw the film as it is `second` seconds in. */
  draw(second: number) {
    const { ctx } = this;
    const { t, card } = cutAt(second);
    ctx.globalAlpha = 1;
    if (card < 1) {
      const frame = this.playback.at(t);
      this.engine.draw(frame, t, this.shade);
      ctx.drawImage(this.gl, 0, 0);
      this.lay(this.mid, frame.line1);
      this.lay(this.title, frame.line2);
    }
    if (card > 0) {
      this.lay(this.table, card);
      this.drawCard(second - CARD_AT);
    }
    ctx.globalAlpha = 1;
  }

  private lay(what: Sheet, strength: number) {
    if (strength <= 0.002) return;
    this.ctx.globalAlpha = strength;
    this.ctx.drawImage(what, 0, 0);
  }

  private drawCard(since: number) {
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
      const a = ramp(since, 0.35 + delay, 1.1 + delay);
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
    line(0.35, mid + unit * 0.1, (y) => {
      ctx.font = `italic 400 ${Math.round(unit * 0.036)}px ${CAPTION}`;
      ctx.fillText("Every pixel holds a little love.", W / 2, y, W * 0.9);
    });
    ctx.restore();
  }

  dispose() {
    this.engine.dispose();
    // Canvas memory is not freed promptly on iOS unless it is given up.
    for (const c of [this.gl, this.canvas, this.table, this.mid, this.title]) c.width = c.height = 1;
  }
}

/** Break a line where the browser's `text-wrap: balance` would. */
function balance(text: string, max: number, widthOf: (s: string) => number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const fill = (limit: number) => {
    const lines: string[] = [];
    for (const word of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && widthOf(`${last} ${word}`) <= limit) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    return lines;
  };
  const best = fill(max);
  // As few lines as it takes, and then as narrow as that many will go.
  let [lo, hi] = [0, max];
  while (hi - lo > 1) {
    const at = (lo + hi) / 2;
    if (fill(at).length <= best.length) hi = at;
    else lo = at;
  }
  return fill(hi);
}
