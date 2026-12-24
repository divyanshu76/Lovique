"use client";

/**
 * The wax seal, on the page.
 *
 * `wax.ts` makes the wax; this decides what was pressed into it, keeps the
 * result, and puts it on canvases: one for the seal as it was made and one for
 * each piece it will break into. The pieces are cut from the same pressing, so
 * put back together they are exactly the seal, and the crack is a crack.
 */

import { useEffect, useRef } from "react";
import { pressWax, type Rgb, type WaxPress } from "@/lib/envelope/wax";
import { breathe } from "@/lib/render/yield";
import { WAX_TONES, type StampArt, type WaxTone } from "@/lib/gift/types";

const SIZE = 300;
export const SHARD_COUNT = 6;

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** What the stamp has cut into it. White is what will stand up in the wax. */
function drawEmblem(art: StampArt, initial: string): Float32Array {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const R = SIZE * 0.425;
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.fillStyle = ctx.strokeStyle = "#fff";
  ctx.lineCap = ctx.lineJoin = "round";

  if (art === "blossom") {
    const len = R * 0.5;
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.moveTo(0, -len * 0.16);
      ctx.bezierCurveTo(-len * 0.52, -len * 0.4, -len * 0.5, -len * 0.92, -len * 0.14, -len);
      ctx.lineTo(0, -len * 0.84);
      ctx.lineTo(len * 0.14, -len);
      ctx.bezierCurveTo(len * 0.5, -len * 0.92, len * 0.52, -len * 0.4, 0, -len * 0.16);
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = SIZE * 0.009;
      ctx.beginPath();
      ctx.moveTo(0, -len * 0.3);
      ctx.lineTo(0, -len * 0.62);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, len * 0.13, 0, Math.PI * 2);
    ctx.fill();
  } else if (art === "heart") {
    const s = R * 0.46;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.92);
    ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.82, -s * 1.08, 0, -s * 0.42);
    ctx.bezierCurveTo(s * 0.82, -s * 1.08, s * 1.5, -s * 0.1, 0, s * 0.92);
    ctx.fill();
  } else {
    ctx.font = `600 ${R * 0.98}px "Shippori Mincho", "Noto Serif", Georgia, serif`;
    ctx.textAlign = "center";
    // Centred on the ink rather than on the line it sits on.
    const m = ctx.measureText(initial);
    ctx.fillText(initial, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    ctx.lineWidth = SIZE * 0.008;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2);
    ctx.stroke();
  }

  const px = ctx.getImageData(0, 0, SIZE, SIZE).data;
  return Float32Array.from({ length: SIZE * SIZE }, (_, i) => px[i * 4 + 3] / 255);
}

const pressed = new Map<string, Promise<WaxPress>>();

function press(tone: WaxTone, art: StampArt, initial: string): Promise<WaxPress> {
  const key = `${tone}/${art}/${art === "monogram" ? initial : ""}`;
  let made = pressed.get(key);
  if (!made) {
    // A sender trying every letter of the alphabet should not fill memory.
    if (pressed.size > 8) pressed.clear();
    made = (async () => {
      if (art === "monogram") await document.fonts?.load('600 40px "Shippori Mincho"', initial).catch(() => {});
      await breathe();
      const emblem = drawEmblem(art, initial);
      await breathe();
      const w = WAX_TONES[tone];
      return pressWax(SIZE, emblem, { body: rgb(w.body), deep: rgb(w.deep), lit: rgb(w.lit) });
    })();
    pressed.set(key, made);
  }
  return made;
}

export function WaxSeal({
  tone,
  art,
  initial,
  className = "",
}: {
  tone: WaxTone;
  art: StampArt;
  /** Pressed in when the design is a monogram. */
  initial: string;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    void press(tone, art, initial).then((made) => {
      const el = root.current;
      if (gone || !el) return;
      const put = (canvas: Element | null, px: Uint8ClampedArray) => {
        if (!(canvas instanceof HTMLCanvasElement)) return;
        canvas.width = canvas.height = made.size;
        const image = new ImageData(made.size, made.size);
        image.data.set(px);
        canvas.getContext("2d")?.putImageData(image, 0, 0);
      };
      put(el.querySelector(".wax-whole"), made.whole);
      el.querySelectorAll<HTMLElement>(".wax-shard").forEach((c, i) => {
        put(c, made.shards[i]);
        c.dataset.bearing = made.bearings[i].toFixed(3);
      });
      el.dataset.set = "true";
    });
    return () => {
      gone = true;
    };
  }, [tone, art, initial]);

  return (
    <div ref={root} className={`wax ${className}`} aria-hidden="true">
      <span className="wax-under" />
      <canvas className="wax-whole" />
      {Array.from({ length: SHARD_COUNT }, (_, i) => (
        <canvas key={i} className="wax-shard" />
      ))}
      <span className="wax-glint">
        <i />
      </span>
    </div>
  );
}
