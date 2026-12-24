"use client";

/**
 * The keepsake film.
 *
 * This is not a recording of the page. Nothing here reads the DOM, and no
 * part of the interface can appear in it — no buttons, no scrollbar, no
 * cursor. The film is drawn from scratch onto a canvas of its own, and the
 * portrait inside it comes from the same WebGL engine the site uses, driven
 * by the same pure `frameAt` timeline. Give it a time and it draws that
 * moment; give it the same time twice and it draws the same thing.
 *
 * That determinism is the whole design. It means the export does not depend
 * on how fast the machine is: a slow device drops frames rather than
 * producing a different, shorter film.
 */

import { PortraitRenderer } from "@/lib/typography-engine/portrait-gl";
import { frameAt, typeSchedule } from "@/lib/typography-engine/timeline";
import { tonePhoto } from "@/lib/image-processing/tone";
import { makeRng } from "@/lib/typography-engine/rng";
import { framingOf, photoSize, type FramingId } from "@/lib/framing";
import { sourceRectFor, type CropTransform } from "@/lib/image-processing/sampler";
import { preloadPortraitFonts } from "@/lib/language-library/font-support";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { StyleMode } from "@/lib/typography-engine/types";

export const FILM_SECONDS = 18;

const PALETTE = {
  sky: "#99cdd8",
  mint: "#daebe3",
  cream: "#fde8d3",
  blush: "#f3c3b2",
  sage: "#cfd8c4",
  ink: "#657166",
};

/** Smooth 0→1 across [a, b], flat outside it. */
function ramp(t: number, a: number, b: number): number {
  if (b <= a) return t >= b ? 1 : 0;
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/** 1 inside [a, b] with soft shoulders of `edge` seconds. */
function window_(t: number, a: number, b: number, edge = 0.5): number {
  return ramp(t, a, a + edge) * (1 - ramp(t, b - edge, b));
}

/**
 * Film time → portrait time.
 *
 * The portrait's own sequence runs past thirty seconds. Eighteen is the
 * length that survives being sent to someone, so the film takes the part
 * worth watching — the words gathering and the face resolving out of them —
 * and holds either side of it. The map is monotone and eased at the joints,
 * so nothing in the picture ever jerks or runs backwards.
 */
function portraitTime(t: number): number {
  const KEY: [number, number][] = [
    [0, 4.3],
    [2, 4.75],
    [10.5, 15.5],
    [FILM_SECONDS, 17.3],
  ];
  for (let i = 0; i < KEY.length - 1; i++) {
    const [t0, p0] = KEY[i];
    const [t1, p1] = KEY[i + 1];
    if (t <= t1) return p0 + (p1 - p0) * ramp(t, t0, t1);
  }
  return KEY[KEY.length - 1][1];
}

interface Petal {
  x: number;
  y: number;
  fall: number;
  drift: number;
  size: number;
  spin: number;
  phase: number;
  tone: string;
}

export interface FilmOptions {
  photo: DecodedPhoto;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  /** The words above the picture. */
  title: string;
  /** The line that closes the film. Usually the sender's name. */
  signature: string;
}

/**
 * One film, ready to be asked for frames.
 *
 * Built once, drawn many times, disposed at the end. The WebGL canvas it
 * owns is never added to the document: it exists only to be copied onto the
 * frame being composed.
 */
export class Film {
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;

  private ctx: CanvasRenderingContext2D;
  private gl: HTMLCanvasElement;
  private engine: PortraitRenderer;
  private schedule: number[];
  private petals: Petal[];
  private opts: FilmOptions;
  private shade: number;

  private constructor(opts: FilmOptions, height: number) {
    this.opts = opts;
    const aspect = framingOf(opts.framing).aspect;

    // H.264 wants even dimensions on both axes; an odd one is rejected
    // outright by some encoders and quietly padded by others.
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    this.height = even(height);
    this.width = even(this.height * aspect);

    this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser cannot compose the film.");
    this.ctx = ctx;

    // The portrait is drawn at its own resolution and copied in, so the
    // engine never has to know anything about the film around it.
    const panel = this.panelRect();
    this.gl = document.createElement("canvas");
    this.gl.width = even(panel.w * 1.5);
    this.gl.height = even(panel.h * 1.5);

    this.engine = new PortraitRenderer(this.gl, aspect);
    this.engine.setFraming(aspect);
    this.engine.setPhoto(tonePhoto(this.framePhoto(), aspect));
    this.schedule = typeSchedule(this.engine.atlas.words[0].text);
    this.shade = opts.colour === "colour" ? 1 : 0;

    const rng = makeRng(0x10f5e2);
    this.petals = Array.from({ length: 26 }, () => ({
      x: rng(),
      y: rng(),
      fall: 0.035 + rng() * 0.05,
      drift: 0.012 + rng() * 0.03,
      size: 0.008 + rng() * 0.012,
      spin: 0.5 + rng() * 1.4,
      phase: rng() * Math.PI * 2,
      tone: [PALETTE.blush, PALETTE.cream, "#f6d4c6"][Math.floor(rng() * 3)],
    }));
  }

  /** Fonts must be in memory before the atlas is rasterised. */
  static async open(opts: FilmOptions, height: number): Promise<Film> {
    await preloadPortraitFonts();
    return new Film(opts, height);
  }

  /** The photograph, cropped exactly as the sender framed it. */
  private framePhoto(): HTMLCanvasElement {
    const aspect = framingOf(this.opts.framing).aspect;
    const { w, h } = photoSize(aspect);
    const frame = document.createElement("canvas");
    frame.width = w;
    frame.height = h;
    const c = frame.getContext("2d", { willReadFrequently: true })!;
    c.fillStyle = "#15101f";
    c.fillRect(0, 0, w, h);
    const r = sourceRectFor(
      this.opts.photo.width,
      this.opts.photo.height,
      w, h,
      this.opts.crop,
    );
    c.drawImage(
      this.opts.photo.bitmap as CanvasImageSource,
      r.sx, r.sy, r.sw, r.sh,
      0, 0, w, h,
    );
    return frame;
  }

  /** Where the dark portrait panel sits inside the frame. */
  private panelRect() {
    const aspect = framingOf(this.opts.framing).aspect;
    const pad = this.width * 0.085;
    const w = this.width - pad * 2;
    const h = w / aspect;
    const top = (this.height - h) / 2 + this.height * 0.035;
    return { x: pad, y: top, w, h };
  }

  /** Draw the moment at `t` seconds. */
  draw(t: number) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    // --- the air --------------------------------------------------------
    const sky = ctx.createLinearGradient(0, 0, W * 0.4, H);
    sky.addColorStop(0, PALETTE.mint);
    sky.addColorStop(0.55, "#e8f0e8");
    sky.addColorStop(1, PALETTE.cream);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const warm = ctx.createRadialGradient(
      W * 0.82, H * 0.12, 0,
      W * 0.82, H * 0.12, W * 0.9,
    );
    warm.addColorStop(0, "rgba(243,195,178,0.42)");
    warm.addColorStop(1, "rgba(243,195,178,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, H);

    // --- the portrait ---------------------------------------------------
    const pt = portraitTime(t);
    const frame = frameAt({
      t: pt,
      schedule: this.schedule,
      spots: this.engine.tourSpots,
      start: this.engine.layout.start,
    });
    this.engine.draw(frame, pt, this.shade);

    const panel = this.panelRect();
    const rise = ramp(t, 0.35, 2.1);
    ctx.save();
    ctx.globalAlpha = rise;
    ctx.translate(0, (1 - rise) * H * 0.045);

    ctx.save();
    this.roundRect(panel.x, panel.y, panel.w, panel.h, W * 0.028);
    ctx.shadowColor = "rgba(101,113,102,0.3)";
    ctx.shadowBlur = W * 0.05;
    ctx.shadowOffsetY = W * 0.018;
    ctx.fillStyle = "#15101f";
    ctx.fill();
    ctx.restore();

    ctx.save();
    this.roundRect(panel.x, panel.y, panel.w, panel.h, W * 0.028);
    ctx.clip();
    ctx.drawImage(this.gl, panel.x, panel.y, panel.w, panel.h);
    ctx.restore();
    ctx.restore();

    // --- petals, in front of everything but the words -------------------
    this.drawPetals(t);

    // --- the words ------------------------------------------------------
    this.drawWordmark(t);
    this.drawTitle(t, panel);
    this.drawSignature(t);
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private drawPetals(t: number) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const show = ramp(t, 0.8, 3) * (1 - ramp(t, FILM_SECONDS - 1, FILM_SECONDS));
    if (show <= 0.001) return;

    for (const p of this.petals) {
      // Wrapped rather than respawned: a petal that falls off the bottom
      // reappears at the top, so the air is never momentarily empty.
      const y = (p.y + t * p.fall) % 1.25 - 0.12;
      const x = p.x + Math.sin(t * p.drift * 9 + p.phase) * 0.05;
      const px = x * W;
      const py = y * H;
      if (py < -40 || py > H + 40) continue;

      const turn = t * p.spin + p.phase;
      // A petal seen edge-on is a line; this is what makes them tumble
      // rather than slide about as flat ovals.
      const squash = Math.abs(Math.cos(turn));
      const r = p.size * W;

      ctx.save();
      ctx.globalAlpha = show * (0.42 + 0.3 * squash);
      ctx.translate(px, py);
      ctx.rotate(Math.sin(turn * 0.6) * 0.8);
      ctx.scale(1, 0.55 + squash * 0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = p.tone;
      ctx.fill();
      ctx.restore();
    }
  }

  private drawWordmark(t: number) {
    const ctx = this.ctx;
    const W = this.width;
    // Present at the open, then gone: the film should be the picture, not
    // the brand. It comes back once at the end and no more.
    const show = window_(t, 0.25, 3.4, 0.7);
    if (show <= 0.004) return;

    ctx.save();
    ctx.globalAlpha = show;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `800 ${Math.round(W * 0.078)}px "Nunito", ui-rounded, system-ui, sans-serif`;
    ctx.letterSpacing = `${Math.round(W * 0.004)}px`;
    ctx.fillText("LOVIQUE", W / 2, this.height * 0.5 - W * 0.05);

    ctx.globalAlpha = show * 0.78;
    ctx.font = `italic 400 ${Math.round(W * 0.031)}px Georgia, "Noto Serif", serif`;
    ctx.letterSpacing = "0px";
    ctx.fillText("Every pixel holds a little love.", W / 2, this.height * 0.5 + W * 0.018);
    ctx.restore();
  }

  private drawTitle(t: number, panel: { x: number; y: number; w: number; h: number }) {
    const text = this.opts.title.trim();
    if (!text) return;
    const show = ramp(t, 10.2, 11.6) * (1 - ramp(t, FILM_SECONDS - 1.6, FILM_SECONDS - 0.4));
    if (show <= 0.004) return;

    const ctx = this.ctx;
    const W = this.width;
    ctx.save();
    ctx.globalAlpha = show;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `italic 400 ${Math.round(W * 0.052)}px Georgia, "Noto Serif", serif`;
    for (const [i, line] of this.wrap(text, panel.w * 0.96).entries()) {
      ctx.fillText(
        line,
        W / 2,
        panel.y - W * 0.042 + (1 - show) * W * 0.012 + i * W * 0.062,
      );
    }
    ctx.restore();
  }

  private drawSignature(t: number) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const show = ramp(t, FILM_SECONDS - 2.2, FILM_SECONDS - 1.1);
    if (show <= 0.004) return;

    // The closing card dims what is behind it rather than cutting to it, so
    // the picture is still faintly there under the last words.
    ctx.save();
    ctx.globalAlpha = show * 0.86;
    ctx.fillStyle = PALETTE.mint;
    ctx.fillRect(0, 0, W, H);

    ctx.globalAlpha = show;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = PALETTE.ink;

    const who = this.opts.signature.trim();
    if (who) {
      ctx.font = `italic 400 ${Math.round(W * 0.047)}px Georgia, "Noto Serif", serif`;
      ctx.fillText(who, W / 2, H * 0.5 - W * 0.055);
    }

    ctx.font = `800 ${Math.round(W * 0.066)}px "Nunito", ui-rounded, system-ui, sans-serif`;
    ctx.letterSpacing = `${Math.round(W * 0.004)}px`;
    ctx.fillText("LOVIQUE", W / 2, H * 0.5 + W * 0.015);

    ctx.letterSpacing = "0px";
    ctx.globalAlpha = show * 0.72;
    ctx.font = `italic 400 ${Math.round(W * 0.028)}px Georgia, "Noto Serif", serif`;
    ctx.fillText("Every pixel holds a little love.", W / 2, H * 0.5 + W * 0.075);
    ctx.restore();
  }

  private wrap(text: string, max: number): string[] {
    const ctx = this.ctx;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > max && line) {
        lines.push(line);
        line = w;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines.slice(0, 2);
  }

  dispose() {
    this.engine.dispose();
    this.gl.width = 1;
    this.gl.height = 1;
  }
}
