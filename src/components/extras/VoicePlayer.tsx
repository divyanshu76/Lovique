"use client";

/** A voice, as something to be pressed rather than something to be operated. */
import { useSyncExternalStore } from "react";
import { clock } from "@/lib/voice/recorder";
import type { VoiceSound } from "@/lib/voice/player";
import { VOICE } from "@/lib/gift/extras";

/** Where nothing is known about the sound, a line that promises nothing. */
const CALM = Array.from({ length: VOICE.bars }, (_, i) => 26 + 18 * Math.sin(i * 0.9) * Math.sin(i * 0.31));

export function Waveform({ peaks }: { peaks: number[] }) {
  const bars = peaks.length ? peaks : CALM;
  // One path, however many bars: it is a drawing and not forty-four things.
  const d = bars.map((p, i) => {
    const half = Math.max(1.4, (Math.min(100, p) / 100) * 14);
    return `M${i * 4 + 2} ${16 - half}V${16 + half}`;
  }).join("");
  return (
    <svg viewBox={`0 0 ${bars.length * 4} 32`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function VoicePlayer({
  sound,
  seconds,
  peaks,
  title,
}: {
  sound: VoiceSound;
  seconds: number;
  peaks: number[];
  title: string;
}) {
  const { at, seconds: gone, trouble } = useSyncExternalStore(sound.listen, sound.now, sound.now);
  const on = at === "playing" || at === "loading";
  const part = at === "ended" ? 1 : Math.min(1, gone / Math.max(0.1, seconds));
  return (
    <div className="voice" data-at={at} role="group" aria-label={title}>
      <button type="button" className="voice-play" onClick={sound.toggle} aria-label={on ? "Pause the voice message" : "Play the voice message"}>
        {at === "loading" ? <span className="voice-wait" aria-hidden="true" /> : on ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="voice-body">
        <p className="voice-title">{title}</p>
        <div className="voice-wave" style={{ "--gone": part } as React.CSSProperties}>
          <Waveform peaks={peaks} />
          <Waveform peaks={peaks} />
        </div>
      </div>
      <div className="voice-side">
        <span className="voice-time">
          <span className="sr-only">Played </span>
          {clock(at === "ended" ? seconds : gone)}
          <span aria-hidden="true"> / </span>
          <span className="sr-only"> of </span>
          {clock(seconds)}
        </span>
        <button type="button" className="voice-again" onClick={sound.again} disabled={at === "idle" || at === "trouble"} aria-label="Play it from the beginning">
          <AgainIcon />
        </button>
      </div>
      <p className="voice-trouble" role="status">
        {trouble ?? (at === "loading" ? <span className="sr-only">Fetching the recording</span> : "")}
      </p>
    </div>
  );
}

export const PlayIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.6c0-1.2 1.3-1.9 2.3-1.3l9 6.2c.9.6.9 2.4 0 3l-9 6.2c-1 .6-2.3-.1-2.3-1.3z" />
  </svg>
);
export const PauseIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="4.5" width="4.4" height="15" rx="1.8" />
    <rect x="13.6" y="4.5" width="4.4" height="15" rx="1.8" />
  </svg>
);
const AgainIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12a8 8 0 1 0 2.6-5.9" />
    <path d="M4 4v4.5h4.5" />
  </svg>
);
