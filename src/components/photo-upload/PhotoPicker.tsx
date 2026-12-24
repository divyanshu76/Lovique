"use client";

import { useId, useRef } from "react";
import { ACCEPTED_TYPES } from "@/lib/image-processing/decode";

interface Props {
  onPick: (file: File) => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}

/**
 * A file input dressed as a button.
 *
 * `capture` is deliberately left off so that phones offer the gallery alongside
 * the camera, which is what the reference does and what people expect when the
 * photo they want is one they already have.
 */
export function PhotoPicker({ onPick, children, className = "", disabled }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const id = useId();

  return (
    <>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={`${ACCEPTED_TYPES.join(",")},image/*`}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Reset so picking the same file twice still fires a change event.
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {children}
      </button>
    </>
  );
}
