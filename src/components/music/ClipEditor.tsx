"use client";

/**
 * Choosing which part of a song it is.
 *
 * The whole song is drawn twice. The narrow one is all of it at once, for going
 * to the other end of it in one press. The tall one is what lies round the part,
 * closer to for a short one, so that a second is wide enough to take hold of. It
 * is still while somebody is holding it, and only afterwards moves along.
 *
 * Of a song that Spotify plays nothing is known of how loud it is where, so there
 * the lines are only a ruler, all alike. It can begin at whole seconds.
 */
import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CLIP, exactly, moved, readHeights, type Clip } from "@/lib/music/clip";
import type { MusicSound } from "@/lib/music/player";
import { useMusic } from "./Turntable";

/** How much of the song the tall one shows, in seconds: three times the part, within reason. */
const VIEW = { least: 18, most: 90 };
/** And how much of that may be past either end of it, so that a handle at the very end can be taken hold of. */
const PAST = 0.12;
const bars = (tall: readonly number[]) =>
  tall.map((v, i) => { const h = Math.max(3, v * 92); return `M${i + 0.5} ${50 - h / 2}v${h}`; }).join("");
const percent = (part: number) => `${(part * 100).toFixed(3)}%`;

type Hold = { what: "start" | "end" | "all"; x: number; from: number; perPixel: number; view: number; span: number };

const ruler = (n: number) => Array.from({ length: n }, (_, i) => (i % 5 ? 0.16 : 0.34));

export function ClipEditor({ seconds, heights, clip, sound, onChange, grid = 0.1, all = "The whole song" }: {
  /** How long the whole song is. */
  seconds: number;
  heights: string | null;
  clip: Clip;
  sound: MusicSound;
  onChange: (next: Clip) => void;
  /** What it can begin at, in seconds: every tenth, or every whole one. */
  grid?: number;
  /** What all of it is called. */
  all?: string;
}) {
  const id = useId();
  const [hold, setHold] = useState<Hold | null>(null);
  const { at, seconds: heard } = useMusic(sound);
  const { start, length } = clip, end = start + length;
  const span = hold?.span ?? Math.min(Math.max(VIEW.least, Math.min(VIEW.most, length * 3)), seconds / (1 - 2 * PAST));
  const near = Math.min(600, Math.round((seconds / span) * 92));
  const [tall, narrow] = useMemo(() => (heights ? [readHeights(heights, near), readHeights(heights, 120)] : [ruler(near), ruler(120)]).map(bars), [heights, near]);
  const view = hold?.view ?? Math.max(-PAST * span, Math.min(seconds + PAST * span - span, start + length / 2 - span / 2));
  const needle = at === "playing" || at === "paused" || at === "loading" ? start + heard : null;

  const take = (what: Hold["what"]) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    const wide = e.currentTarget.closest(".clip-near")!.getBoundingClientRect().width;
    setHold({ what, x: e.clientX, from: what === "end" ? end : start, perPixel: span / wide, view, span });
  };
  const drag = (e: PointerEvent<HTMLElement>) => {
    if (hold) onChange(moved(clip, hold.what, hold.from + (e.clientX - hold.x) * hold.perPixel, seconds, grid));
  };
  const held = (what: Hold["what"]) => ({ onPointerDown: take(what), onPointerMove: drag, onPointerUp: () => setHold(null), onPointerCancel: () => setHold(null), onLostPointerCapture: () => setHold(null) });

  const nudge = (what: Hold["what"]) => (e: KeyboardEvent) => {
    const now = what === "end" ? end : start;
    const step = what === "end" ? (e.shiftKey ? 0.1 : 0.5) : Math.max(grid, e.shiftKey ? 0.1 : 0.5);
    const by = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step, PageDown: -5, PageUp: 5, Home: -seconds, End: seconds }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    onChange(moved(clip, what, now + by, seconds, grid));
  };
  const slider = (what: Hold["what"], label: string) => {
    const now = what === "end" ? end : start;
    const least = what === "end" ? start + CLIP.least : what === "all" ? 0 : Math.max(0, end - CLIP.most);
    const most = what === "end" ? Math.min(seconds, start + CLIP.most) : what === "all" ? seconds - length : end - CLIP.least;
    return {
      role: "slider", tabIndex: 0, "aria-label": label, "aria-valuemin": Math.round(least * 10) / 10, "aria-valuemax": Math.round(most * 10) / 10,
      "aria-valuenow": Math.round(now * 10) / 10, "aria-valuetext": exactly(now), "aria-describedby": `${id}-says`, onKeyDown: nudge(what), ...held(what),
    };
  };
  const part = { "--from": percent(start / seconds), "--wide": percent(length / seconds), "--after": percent(1 - end / seconds), "--part": length / span } as React.CSSProperties;

  return (
    <div className="clip" role="group" aria-labelledby={`${id}-name`} style={part}>
      <div className="clip-head">
        <h3 id={`${id}-name`}>Choose your part</h3>
        <span className="clip-limit" data-full={length >= CLIP.most}>{CLIP.most} seconds maximum</span>
      </div>

      <div className="clip-all">
        <svg viewBox="0 0 120 100" preserveAspectRatio="none" aria-hidden="true"><path d={narrow} /></svg>
        <span className="clip-window" aria-hidden="true" />
        {needle !== null ? <span className="clip-needle" style={{ left: percent(needle / seconds) }} aria-hidden="true" /> : null}
        <input
          type="range"
          min={0}
          max={Math.max(0, Math.round((seconds - length) * 10) / 10)}
          step={grid}
          value={start}
          onChange={(e) => onChange(moved(clip, "all", Number(e.target.value), seconds, grid))}
          aria-label="Go to anywhere in the song"
          aria-valuetext={`from ${exactly(start)}`}
        />
      </div>
      <div className="clip-ends" aria-hidden="true"><span>0:00</span><span>{all}</span><span>{exactly(seconds).slice(0, -2)}</span></div>

      <div className="clip-near" data-held={hold?.what}>
        <div className="clip-strip" style={{ width: percent(seconds / span), transform: `translateX(${percent(-view / seconds)})` }}>
          <svg viewBox={`0 0 ${near} 100`} preserveAspectRatio="none" aria-hidden="true"><path d={tall} /></svg>
          <div className="clip-part" {...slider("all", "Slide the part along the song")} />
          <svg className="clip-chosen" viewBox={`0 0 ${near} 100`} preserveAspectRatio="none" aria-hidden="true"><path d={tall} /></svg>
          {length < CLIP.most && start + CLIP.most <= seconds ? <span className="clip-most" style={{ left: percent((start + CLIP.most) / seconds) }} aria-hidden="true"><i>{CLIP.most} s</i></span> : null}
          {needle !== null ? <span className="clip-needle" style={{ left: percent(needle / seconds) }} aria-hidden="true" /> : null}
          <div className="clip-grip" data-end="start" {...slider("start", "Where it begins")}><span /></div>
          <div className="clip-grip" data-end="end" {...slider("end", "Where it ends")}><span /></div>
        </div>
      </div>

      <dl className="clip-says" id={`${id}-says`}>
        <div><dt>Starts</dt><dd>{exactly(start)}</dd></div>
        <div className="clip-long"><dt>Selected</dt><dd>{length.toFixed(1)} s</dd></div>
        <div><dt>Ends</dt><dd>{exactly(end)}</dd></div>
      </dl>
    </div>
  );
}
