"use client";

/** Writing what is hidden, and trying how it is found. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SecretReveal } from "./SecretReveal";
import { SECRET_LIMIT, type Extras, type Reveal } from "@/lib/gift/extras";
import { framingOf, type FramingId } from "@/lib/framing";
import { sourceRectFor, type CropTransform } from "@/lib/image-processing/sampler";
import type { DecodedPhoto } from "@/lib/image-processing/decode";

const WAYS: { id: Reveal; label: string; hint: string; about: string }[] = [
  { id: "scratch", label: "Scratch", hint: "They rub away a layer of clay", about: "A thin layer of clay covers the portrait, and they rub it away. The one we would choose." },
  { id: "hold", label: "Hold", hint: "They press and hold a blossom", about: "A closed blossom. It opens for as long as they hold it." },
  { id: "lens", label: "Look closer", hint: "They move a lens across the portrait", about: "The words are inside the portrait, and only a lens shows them." },
];

export function SecretEditor({
  value,
  onChange,
  photo,
  crop,
  framing,
}: {
  value: Extras["secret"];
  onChange: (next: Extras["secret"]) => void;
  photo: DecodedPhoto | null;
  crop: CropTransform;
  framing: FramingId;
}) {
  const [trying, setTrying] = useState(false);
  const left = SECRET_LIMIT - value.message.length;
  return (
    <>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label className="label" htmlFor="gift-secret">The hidden message</label>
          <span className="wrap-count" data-full={left <= 0} aria-live="polite">{left <= 48 ? `${left} left` : ""}</span>
        </div>
        <textarea
          id="gift-secret"
          className="field"
          rows={3}
          value={value.message}
          maxLength={SECRET_LIMIT}
          placeholder="The thing you would whisper."
          onChange={(e) => onChange({ ...value, message: e.target.value.slice(0, SECRET_LIMIT) })}
        />
      </div>
      <div>
        <span className="label">How they find it</span>
        <div className="mt-2">
          <SegmentedControl label="How they find it" value={value.reveal} onChange={(reveal) => onChange({ ...value, reveal })} options={WAYS} />
        </div>
        <p className="extra-about">{WAYS.find((w) => w.id === value.reveal)!.about}</p>
      </div>
      <Button variant="soft" className="btn-compact" disabled={!value.message.trim()} onClick={() => setTrying(true)}>
        Try the reveal
      </Button>
      {trying ? (
        <TryIt message={value.message.trim()} reveal={value.reveal} photo={photo} crop={crop} framing={framing} onClose={() => setTrying(false)} />
      ) : null}
    </>
  );
}

/** The very thing they will be given, over the photograph and not yet the words. */
function TryIt({ message, reveal, photo, crop, framing, onClose }: {
  message: string; reveal: Reveal; photo: DecodedPhoto | null; crop: CropTransform; framing: FramingId; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const secret = useMemo(() => ({ reveal, load: async () => message }), [reveal, message]);
  const { aspect } = framingOf(framing);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    const c = canvas.current;
    if (!c || !photo) return;
    c.width = 640;
    c.height = Math.round(640 / aspect);
    const { sx, sy, sw, sh } = sourceRectFor(photo.width, photo.height, c.width, c.height, crop);
    c.getContext("2d")?.drawImage(photo.bitmap as CanvasImageSource, sx, sy, sw, sh, 0, 0, c.width, c.height);
  }, [photo, crop, aspect]);

  return (
    <dialog ref={dialog} className="try" onClose={onClose} aria-label="Trying the reveal">
      <div className="stage-wrap">
        <div className="stage" style={{ "--aspect": aspect } as React.CSSProperties}>
          <canvas ref={canvas} aria-hidden="true" />
        </div>
        <div className="stage-over" style={{ "--aspect": aspect } as React.CSSProperties}>
          <SecretReveal secret={secret} onClose={() => dialog.current?.close()} />
        </div>
      </div>
    </dialog>
  );
}
