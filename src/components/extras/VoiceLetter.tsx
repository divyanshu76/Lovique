"use client";

/** Recording a voice, hearing it back, and doing it again until it is right. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { VoicePlayer, PauseIcon } from "./VoicePlayer";
import { VoiceIcon } from "./Extra";
import { VoiceRecorder, clock, recordable } from "@/lib/voice/recorder";
import { VoiceSound } from "@/lib/voice/player";
import { VOICE, type Recording } from "@/lib/gift/extras";

const NEVER = () => () => {};
const LIVE_BARS = 40;

export function VoiceLetter({ value, onChange }: { value: Recording | null; onChange: (next: Recording | null) => void }) {
  const can = useSyncExternalStore(NEVER, () => recordable() !== null, () => true);
  const [recorder] = useState(() => new VoiceRecorder());
  useEffect(() => recorder.giveTo(onChange), [recorder, onChange]);
  const state = useSyncExternalStore(recorder.listen, recorder.now, recorder.now);
  // Leaving the room is letting go of the microphone.
  useEffect(() => () => recorder.cancel(), [recorder]);

  const drop = () => {
    if (value) URL.revokeObjectURL(value.url);
    onChange(null);
  };

  if (!can && !value) {
    return (
      <p className="notice">
        This browser cannot record sound. Open LOVIQUE in a recent Chrome, Safari or Firefox to add your voice.
      </p>
    );
  }

  const busy = state.at === "recording" || state.at === "paused";
  return (
    <>
      {value && !busy ? (
        <>
          <Preview key={value.url} recording={value} />
          <div className="extra-acts">
            <Button variant="soft" className="btn-compact" disabled={state.at !== "idle"} onClick={() => { drop(); void recorder.start(); }}>
              Record again
            </Button>
            <Button variant="quiet" onClick={drop}>Remove it</Button>
          </div>
        </>
      ) : busy ? (
        <div className="rec" data-at={state.at}>
          <div className="rec-top">
            <span className="rec-dot" aria-hidden="true" />
            <span className="rec-say" role="status">{state.at === "recording" ? "Listening" : "Paused"}</span>
            <span className="rec-time" role="timer">{clock(state.seconds)}<span> / {clock(VOICE.seconds)}</span></span>
          </div>
          <Live levels={state.levels} />
          <div className="extra-acts">
            {state.at === "recording" ? (
              <Button variant="soft" className="btn-compact" icon={<PauseIcon />} onClick={() => recorder.pause()}>Pause</Button>
            ) : (
              <Button variant="soft" className="btn-compact" icon={<VoiceIcon />} onClick={recorder.resume}>Go on</Button>
            )}
            <Button variant="primary" className="btn-compact" onClick={() => recorder.stop()}>Finish</Button>
          </div>
          <button type="button" className="link rec-drop" onClick={recorder.cancel}>Throw it away</button>
        </div>
      ) : (
        <>
          <Button variant="primary" icon={<VoiceIcon />} className="w-full" disabled={state.at !== "idle"} onClick={() => void recorder.start()}>
            {state.at === "asking" ? "Waiting for your permission\u2026" : state.at === "finishing" ? "One moment\u2026" : "Start recording"}
          </Button>
          <p className="extra-about">
            Up to {VOICE.seconds} seconds. Your browser will ask to use the microphone. Nothing is
            recorded until you press, and it stays on this device until you send the gift.
          </p>
        </>
      )}
      {state.trouble ? <p className="notice" role="status">{state.trouble}</p> : null}
    </>
  );
}

function Preview({ recording }: { recording: Recording }) {
  const [sound] = useState(() => new VoiceSound(recording.url));
  useEffect(() => () => sound.reset(), [sound]);
  return <VoicePlayer sound={sound} seconds={recording.seconds} peaks={recording.peaks} title="Your voice" />;
}

/** The last few seconds, coming in from the right. */
function Live({ levels }: { levels: number[] }) {
  const last = levels.slice(-LIVE_BARS);
  const d = last.map((v, i) => {
    const half = Math.max(1.4, v * 14);
    return `M${(LIVE_BARS - last.length + i) * 4 + 2} ${16 - half}V${16 + half}`;
  }).join("");
  return (
    <div className="rec-live" aria-hidden="true">
      <svg viewBox={`0 0 ${LIVE_BARS * 4} 32`} preserveAspectRatio="none"><path d={d} vectorEffect="non-scaling-stroke" /></svg>
    </div>
  );
}
