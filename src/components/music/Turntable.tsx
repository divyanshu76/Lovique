"use client";

/** The record player: a deck to look at, and a front with things to press. */
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { PauseIcon, PlayIcon } from "@/components/extras/VoicePlayer";
import { clock } from "@/lib/voice/recorder";
import { exactly } from "@/lib/music/clip";
import { useStill } from "@/components/ui/motion";
import { SpotifySound, volumeWorks, type MusicSound, type MusicState } from "@/lib/music/player";
import type { Soundtrack } from "@/lib/music/song";
import { AT_REST, DECK } from "@/lib/music/tonearm";
import { Vinyl } from "./Vinyl";

export const useMusic = (sound: MusicSound) => useSyncExternalStore(sound.listen, sound.now, sound.now);

const NEVER = () => () => {};
const { pivot, reach } = DECK;
const placed = (angle: number) => `translate(${pivot.x}px, ${pivot.y}px) rotate(${angle.toFixed(3)}deg)`;

const SAYS: Record<MusicState["at"], string> = {
  idle: "Ready", loading: "Starting the song", playing: "Playing", paused: "Paused", ended: "Finished", trouble: "", blocked: "Waiting for you to press play",
};

export function Turntable({ sound, track, onPrev, onNext, ask = null }: {
  sound: MusicSound;
  track: Omit<Soundtrack, "src" | "seconds">;
  /** Where there is another to go to. */
  onPrev?: () => void;
  onNext?: () => void;
  /** In the place of the keys, where there is one thing to be asked first. */
  ask?: ReactNode;
}) {
  const state = useMusic(sound);
  const { at, seconds, trouble, on, muted, volume, long } = state;
  const going = at === "playing" || at === "loading";
  const begun = going || at === "paused" || at === "ended";
  const canSet = useSyncExternalStore(NEVER, volumeWorks, () => true);
  return (
    <div className="tt" data-at={at} data-on={on} role="group" aria-label={`Record player: ${track.title}`}>
      <div className="tt-deck" aria-hidden="true">
        <div className="tt-well" />
        <svg className="tt-dots" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48.7" /></svg>
        <div className="tt-record"><Vinyl cover={track.cover} turning={at === "playing"} /></div>
        <Tonearm sound={sound} />
        <span className="tt-lamp" />
        <span className="tt-brand">LOVIQUE</span>
      </div>

      <div className="tt-front">
        <div className="tt-name">
          <p className="tt-title">{track.title}</p>
          <p className="tt-line">{track.line}</p>
        </div>

        {ask ?? <>
        <div className="tt-seek">
          <span className="tt-time">{clock(seconds)}</span>
          <input
            type="range"
            className="slider tt-slider"
            min={0}
            max={Math.round(long * 10) / 10 || 1}
            step={0.1}
            value={Math.min(seconds, long)}
            disabled={!begun || !long}
            onChange={(e) => sound.seek(Number(e.target.value))}
            aria-label="Where in the song"
            aria-valuetext={long ? `${clock(seconds)} of ${clock(long)}` : "not begun"}
            style={{ "--part": long ? Math.min(1, seconds / long) : 0 } as React.CSSProperties}
          />
          <span className="tt-time">{!long ? "\u2013:\u2013\u2013" : long < 10 ? exactly(long) : clock(long)}</span>
        </div>

        <div className="tt-keys">
          <Key label="Play it from the beginning" onClick={sound.again} disabled={!on || !begun}><AgainIcon /></Key>
          {onPrev ? <Key label="The song before" onClick={onPrev}><SkipIcon back /></Key> : null}
          <button type="button" className="tt-key tt-play" onClick={sound.toggle} disabled={!on} aria-label={going ? "Pause" : "Play"}>
            {going ? <PauseIcon /> : <PlayIcon />}
          </button>
          {onNext ? <Key label="The next song" onClick={onNext}><SkipIcon /></Key> : null}
          <Key label="Stop" onClick={sound.stop} disabled={!going && at !== "paused"}><StopIcon /></Key>
        </div>

        <div className="tt-set">
          <span className="tt-power">
            <button type="button" role="switch" aria-checked={on} aria-label="Music" className="switch" onClick={() => sound.power(!on)}>
              <span className="switch-knob" />
            </button>
            <span aria-hidden="true">{on ? "Music on" : "Music off"}</span>
          </span>
          {sound instanceof SpotifySound ? null : <span className="tt-loud">
            <Key label={muted ? "Sound on" : "Mute"} onClick={() => sound.mute(!muted)} pressed={muted}><SpeakerIcon off={muted} /></Key>
            {canSet ? (
            <input
              type="range"
              className="slider tt-slider tt-volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => sound.loud(Number(e.target.value))}
              aria-label="Volume"
              aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)} percent`}
              style={{ "--part": muted ? 0 : volume } as React.CSSProperties}
            />
            ) : null}
          </span>}
        </div>
        </>}
        <p className="tt-says" role="status">{trouble ?? <span className="sr-only">{on ? SAYS[at] : "The music is off"}</span>}</p>
      </div>
    </div>
  );
}

function Key({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <button type="button" className="tt-key" onClick={onClick} disabled={disabled} aria-label={label} title={label} data-pressed={pressed || undefined}>
      {children}
    </button>
  );
}

/**
 * Drawn lying along a line from the pivot, with the needle at the far end of it,
 * so that turning the drawing is all there is to moving the arm.
 *
 * Nothing here decides where it is. The sound is asked, once for each picture
 * the screen shows and only while there is something to see, and the drawing is
 * put there. A CSS transition was tried and is what was wrong: told of a new
 * place four times a second, it began again four times a second, and the arm
 * crept after the music for as long as it played.
 */
function Tonearm({ sound }: { sound: MusicSound }) {
  const still = useStill();
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const arms = el.querySelectorAll<SVGGElement>(".tt-swing");
    const leave = sound.deck(still);
    let raf = 0, was = NaN, low = NaN;
    const draw = () => {
      const { angle, down } = sound.arm(), arm = sound.armAt;
      // A hair's breadth is not worth painting for.
      if (!(Math.abs(angle - was) < 0.03) || arm !== el.dataset.arm) {
        was = angle;
        for (const a of arms) a.style.transform = placed(angle);
        el.dataset.angle = angle.toFixed(2);
      }
      if (down !== low) el.style.setProperty("--down", (low = down).toFixed(3));
      el.dataset.arm = arm;
      raf = arm === "up" || sound.now().at === "playing" ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    draw();
    const deaf = sound.listen(wake);
    return () => {
      deaf();
      leave();
      cancelAnimationFrame(raf);
    };
  }, [sound, still]);
  const at = { transform: placed(AT_REST) };
  const tube = "M0 0C70 0 96-15 140-16C162-16.5 174-14.5 187-10";
  return (
    <svg ref={svg} className="tt-arm" data-arm="rest" viewBox={`0 0 ${DECK.width} ${DECK.height}`}>
      <defs>
        <linearGradient id="tt-metal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffaf2" /><stop offset=".45" stopColor="#d9cbb9" /><stop offset="1" stopColor="#8f8272" />
        </linearGradient>
        <radialGradient id="tt-cap" cx=".36" cy=".3" r=".8">
          <stop offset="0" stopColor="#fffdf8" /><stop offset=".55" stopColor="#e2d3c0" /><stop offset="1" stopColor="#a49480" />
        </radialGradient>
        <linearGradient id="tt-dark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6f7a70" /><stop offset=".5" stopColor="#4a534b" /><stop offset="1" stopColor="#2f362f" />
        </linearGradient>
      </defs>

      {/* What it lies on when nothing is playing. */}
      <g transform={`translate(${pivot.x} ${pivot.y}) rotate(${AT_REST})`}>
        <ellipse cx="124" cy="-10" rx="9" ry="13" fill="#e8d2bb" /><ellipse cx="123" cy="-11" rx="7" ry="10.5" fill="#fdf0e2" />
        <path d="M120-19v14M127-19v14" stroke="#c9ae93" strokeWidth="1.4" strokeLinecap="round" />
      </g>
      <circle cx={pivot.x + 2} cy={pivot.y + 4} r="25" fill="#657166" opacity=".16" />
      <circle cx={pivot.x} cy={pivot.y} r="24" fill="url(#tt-cap)" />
      <circle cx={pivot.x} cy={pivot.y} r="17.5" fill="none" stroke="#b9a791" strokeWidth=".9" />

      <g className="tt-arm-shade">
        <g className="tt-swing" style={at} stroke="#1d221e" fill="none">
          <path d={tube} strokeWidth="6" /><path d="M187-10L217 0" strokeWidth="13" /><path d="M-40 0H-20" strokeWidth="17" />
        </g>
      </g>

      <g className="tt-arm-body">
        <g className="tt-swing" style={at}>
          <path d="M-22 0H0" stroke="#a89a88" strokeWidth="5" />
          <rect x="-44" y="-10" width="24" height="20" rx="4" fill="url(#tt-dark)" />
          <path d="M-38-9.5v19M-26-9.5v19" stroke="#fff" strokeOpacity=".16" strokeWidth="1" />
          <path d={tube} fill="none" stroke="#85786a" strokeWidth="6.2" />
          <path d={tube} fill="none" stroke="#dccfbf" strokeWidth="4.2" />
          <path d={tube} fill="none" stroke="#fffaf3" strokeWidth="1.3" transform="translate(0 -1)" />
          <g transform={`translate(${reach} 0) rotate(18)`}>
            <path d="M-36-4.5h7l4-3.5H1.5q3 0 3 3V5q0 3-3 3H-25l-4-3.5h-7z" fill="url(#tt-dark)" />
            <path d="M-22-5.5H0" stroke="#fff" strokeOpacity=".28" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M-10 8q1 8 8 9" fill="none" stroke="#d9cbb9" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="-18" cy="0" r="1.7" fill="#d9cbb9" /><circle cx="-8" cy="0" r="1.7" fill="#d9cbb9" />
            <path d="M-3.5 0H5" stroke="#f3c3b2" strokeWidth="2" strokeLinecap="round" />
          </g>
          <circle className="tt-needle" r="1.5" cx={reach} cy="0" fill="#fffaf2" />
        </g>
        <circle cx={pivot.x} cy={pivot.y} r="10.5" fill="url(#tt-metal)" stroke="#9c8d7b" strokeWidth=".7" />
        <circle cx={pivot.x - 1.5} cy={pivot.y - 2} r="3.2" fill="#fff" opacity=".75" />
      </g>
    </svg>
  );
}

const line = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const AgainIcon = () => <svg {...line}><path d="M4 12a8 8 0 1 0 2.6-5.9" /><path d="M4 4v4.5h4.5" /></svg>;
const StopIcon = () => <svg {...line}><rect x="6.5" y="6.5" width="11" height="11" rx="2.4" fill="currentColor" stroke="none" /></svg>;
const SkipIcon = ({ back = false }: { back?: boolean }) => (
  <svg {...line} style={back ? { transform: "scaleX(-1)" } : undefined}><path d="M6 6.2v11.6c0 .8.9 1.3 1.6.8l8.2-5.8a1 1 0 0 0 0-1.6L7.6 5.4C6.9 4.9 6 5.4 6 6.2z" fill="currentColor" stroke="none" /><path d="M18.5 5.5v13" /></svg>
);
const SpeakerIcon = ({ off }: { off: boolean }) => (
  <svg {...line}><path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5z" fill="currentColor" />{off ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.5a7.8 7.8 0 0 1 0 11" />}</svg>
);
