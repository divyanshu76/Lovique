"use client";

/**
 * Choosing what the portrait is of.
 *
 * The frame carries the chosen framing's shape and the photograph moves behind
 * it. The preview is a canvas drawn through the very same `sourceRectFor` the
 * renderer uses, so what is inside this frame is exactly what becomes words —
 * there is no second interpretation of the crop to drift out of step.
 *
 * The crop lives in a ref and the canvas is drawn from the animation frame. A
 * finger reports its position far more often than the screen refreshes, and
 * putting each report through React meant doing the work two or three times
 * for every picture anyone saw.
 *
 * Nothing here touches the file the visitor picked: the crop is three numbers,
 * and the original is read from again every time.
 */

import { useCallback, useEffect, useRef } from "react";
import { sourceRectFor, IDENTITY_CROP, type CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import { Button, CheckIcon } from "@/components/ui/Button";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
/** Longest edge of the copy that is drawn while a finger is moving it. */
const PROXY_EDGE = 1100;

export function PhotoCropper({
  photo,
  aspect,
  initial,
  onUse,
  onCancel,
}: {
  photo: DecodedPhoto;
  /** Width ÷ height of the chosen framing. */
  aspect: number;
  initial?: CropTransform;
  onUse: (crop: CropTransform) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const sliderRef = useRef<HTMLInputElement | null>(null);

  const crop = useRef<CropTransform>(initial ?? IDENTITY_CROP);
  const proxy = useRef<ImageBitmap | null>(null);
  const box = useRef({ left: 0, top: 0, width: 1, height: 1 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const raf = useRef(0);
  const settle = useRef(0);

  // --- drawing --------------------------------------------------------------
  const draw = useCallback(
    (fine: boolean) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d", { alpha: false });
      if (!canvas || !ctx) return;
      const { width: w, height: h } = canvas;
      const small = fine ? null : proxy.current;
      const iw = small?.width ?? photo.width;
      const ih = small?.height ?? photo.height;
      const r = sourceRectFor(iw, ih, w, h, crop.current);
      ctx.imageSmoothingQuality = fine ? "high" : "low";
      ctx.drawImage(small ?? photo.bitmap, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
    },
    [photo],
  );

  /** At most once a frame while moving, then once more, properly, at rest. */
  const redraw = useCallback(() => {
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        draw(false);
      });
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      if (!fingers.current.size) draw(true);
    }, 140);
  }, [draw]);

  useEffect(() => {
    let gone = false;
    const longest = Math.max(photo.width, photo.height);
    if (longest > PROXY_EDGE && typeof createImageBitmap !== "undefined") {
      const k = PROXY_EDGE / longest;
      createImageBitmap(photo.bitmap, {
        resizeWidth: Math.round(photo.width * k),
        resizeHeight: Math.round(photo.height * k),
        resizeQuality: "medium",
      }).then(
        (bitmap) => {
          if (gone) bitmap.close();
          else proxy.current = bitmap;
        },
        () => {
          /* Older engines refuse the options; the original still works. */
        },
      );
    }
    return () => {
      gone = true;
      proxy.current?.close();
      proxy.current = null;
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      window.clearTimeout(settle.current);
    };
  }, [photo]);

  useEffect(() => {
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      draw(true);
    });
    watch.observe(frame);
    return () => watch.disconnect();
  }, [draw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // --- moving it --------------------------------------------------------------
  /**
   * Zoom by `k` about a point in the frame, and slide by a distance.
   *
   * Worked out in the photograph's own pixels, so that whatever is under a
   * finger stays under it — including on a picture that only has room to move
   * in one direction, which is every picture before it is zoomed.
   */
  const adjust = useCallback(
    (k: number, px: number, py: number, dx: number, dy: number) => {
      const { width: fw, height: fh } = box.current;
      const { width: iw, height: ih } = photo;
      const from = sourceRectFor(iw, ih, fw, fh, crop.current);
      const zoom = clamp(crop.current.zoom * k, MIN_ZOOM, MAX_ZOOM);
      const to = sourceRectFor(iw, ih, fw, fh, { ...crop.current, zoom });
      const u = px / fw;
      const v = py / fh;
      const cx = from.sx + from.sw * u - to.sw * u - (dx / fw) * to.sw + to.sw / 2;
      const cy = from.sy + from.sh * v - to.sh * v - (dy / fh) * to.sh + to.sh / 2;
      const slackX = (iw - to.sw) / 2;
      const slackY = (ih - to.sh) / 2;
      crop.current = {
        zoom,
        offsetX: slackX > 0.5 ? clamp((cx - iw / 2) / slackX, -1, 1) : 0,
        offsetY: slackY > 0.5 ? clamp((cy - ih / 2) / slackY, -1, 1) : 0,
      };
      if (sliderRef.current) sliderRef.current.value = String(zoom);
      redraw();
    },
    [photo, redraw],
  );

  const measure = () => {
    const b = frameRef.current?.getBoundingClientRect();
    if (b) box.current = { left: b.left, top: b.top, width: b.width, height: b.height };
  };

  /** Where the fingers are, taken together, and how far apart. */
  const hold = () => {
    const [a, b] = [...fingers.current.values()];
    if (!a) return { x: 0, y: 0, spread: 0 };
    if (!b) return { x: a.x, y: a.y, spread: 0 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onDown = (e: React.PointerEvent) => {
    // Measured once, when the hand arrives. Nothing moves the frame after that.
    if (!fingers.current.size) measure();
    if (fingers.current.size >= 2) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  const onMove = (e: React.PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const before = hold();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = hold();
    const k = before.spread > 8 && after.spread > 8 ? after.spread / before.spread : 1;
    adjust(
      k,
      before.x - box.current.left,
      before.y - box.current.top,
      after.x - before.x,
      after.y - before.y,
    );
  };

  const onUp = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (!fingers.current.size) redraw();
  };

  const onKeys = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [14, 0], ArrowRight: [-14, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] }[
      e.key
    ];
    if (!step) return;
    e.preventDefault();
    measure();
    adjust(1, 0, 0, step[0], step[1]);
  };

  return (
    <div className="over" role="dialog" aria-modal="true" aria-label="Position the photo">
      <div className="card">
        <h2 className="font-display text-[1.6rem] font-semibold leading-tight">
          Fill the frame with their face
        </h2>
        <p className="mt-1.5 text-[var(--ink-2)]">Drag to move it. Pinch or slide to zoom.</p>

        <div
          className="crop"
          ref={frameRef}
          style={{ "--aspect": aspect } as React.CSSProperties}
          tabIndex={0}
          role="group"
          aria-label="Photo position. Use the arrow keys to move it."
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKeys}
        >
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        </div>

        <label className="mt-4 flex items-center gap-3 text-left">
          <span className="label shrink-0">Zoom</span>
          <input
            ref={sliderRef}
            className="slider"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            defaultValue={initial?.zoom ?? 1}
            onChange={(e) => {
              if (box.current.width <= 1) measure();
              const { width, height } = box.current;
              adjust(Number(e.target.value) / crop.current.zoom, width / 2, height / 2, 0, 0);
            }}
          />
        </label>

        <Button
          icon={<CheckIcon />}
          className="mt-4 w-full"
          onClick={() => onUse(crop.current)}
        >
          Use this photo
        </Button>
        <Button variant="quiet" className="mx-auto mt-4 block" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}
