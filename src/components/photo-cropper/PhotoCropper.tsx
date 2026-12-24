"use client";

/**
 * Choosing what the portrait is of.
 *
 * The frame carries the chosen framing's shape and the photograph moves behind
 * it. The preview is a canvas drawn through the very same `sourceRectFor` the
 * renderer uses, so what is inside this frame is exactly what becomes words —
 * there is no second interpretation of the crop to drift out of step.
 *
 * Nothing here touches the file the visitor picked: the crop is three numbers,
 * and the original is read from again every time.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { sourceRectFor, IDENTITY_CROP, type CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import { Button, CheckIcon } from "@/components/ui/Button";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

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
  const [crop, setCrop] = useState<CropTransform>(initial ?? IDENTITY_CROP);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // --- preview --------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;
    const box = frame.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(box.width * dpr);
    const h = Math.round(box.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    const rect = sourceRectFor(photo.width, photo.height, w, h, crop);
    ctx.drawImage(
      photo.bitmap as CanvasImageSource,
      rect.sx, rect.sy, rect.sw, rect.sh,
      0, 0, w, h,
    );
  }, [photo, crop, aspect]);

  // --- drag and pinch -------------------------------------------------------
  const spreadOf = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onDown = useCallback((e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }, []);

  const onMove = useCallback((e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const frame = frameRef.current;
    if (!frame) return;
    const box = frame.getBoundingClientRect();

    if (pointers.current.size >= 2) {
      const before = spreadOf();
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = spreadOf();
      if (before > 0 && after > 0) {
        setCrop((c) => ({
          ...c,
          zoom: clamp(c.zoom * (after / before), MIN_ZOOM, MAX_ZOOM),
        }));
      }
      return;
    }

    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    setCrop((c) => {
      // Dragging right should move the photograph right, which means taking
      // the source rectangle from further left.
      const slack = Math.max(0.0001, 1 - 1 / Math.max(1, c.zoom));
      return {
        ...c,
        offsetX: clamp(c.offsetX - ((dx / box.width) * 2) / slack, -1, 1),
        offsetY: clamp(c.offsetY - ((dy / box.height) * 2) / slack, -1, 1),
      };
    });
  }, []);

  const onUp = useCallback((e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
  }, []);

  return (
    <div className="over" role="dialog" aria-modal="true" aria-label="Position the photo">
      <div className="card">
        <h2 className="font-display text-[1.6rem] font-semibold leading-tight">
          Fill the frame with their face
        </h2>
        <p className="mt-1.5 text-[var(--ink-2)]">Zoom in, then drag the photo.</p>

        <div
          className="crop"
          ref={frameRef}
          style={{ aspectRatio: String(aspect) }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        </div>

        <label className="mt-4 flex items-center gap-3 text-left">
          <span className="label shrink-0">Zoom</span>
          <input
            className="slider"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            onChange={(e) => setCrop((c) => ({ ...c, zoom: Number(e.target.value) }))}
          />
        </label>

        <Button
          icon={<CheckIcon />}
          className="mt-4 w-full"
          onClick={() => onUse(crop)}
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
