"use client";

/**
 * The record itself.
 *
 * It is drawn once and then only turned, by the part of the browser that turns
 * things without drawing them again. What does not turn is the light: on a real
 * record the shine stays where the lamp is while the grooves go round under it,
 * and that, more than the grooves, is what makes one look like one.
 */
import { memo, useEffect, useRef } from "react";
import { useStill } from "@/components/ui/motion";
import type { Cover } from "@/lib/music/catalogue";
import { SongCover } from "./SongCover";

/** Thirty-three and a third to the minute. */
const ONE_TURN = 1800;

/** Turning. It takes a moment to come up to speed, and stops where it is when the music does. */
function useSpin(on: boolean) {
  const still = useStill();
  const disc = useRef<HTMLDivElement>(null);
  const turning = useRef<Animation | null>(null);
  useEffect(() => {
    if (still || !disc.current) return;
    const a = disc.current.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: ONE_TURN, iterations: Infinity });
    a.pause();
    a.playbackRate = 0;
    turning.current = a;
    return () => {
      turning.current = null;
      a.cancel();
    };
  }, [still]);
  useEffect(() => {
    const a = turning.current;
    if (!a) return;
    if (!on) return a.pause();
    const began = performance.now();
    a.playbackRate = 0;
    a.play();
    let raf = 0;
    const step = () => {
      const x = Math.min(1, (performance.now() - began) / 700);
      a.playbackRate = x * (2 - x);
      if (x < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on, still]);
  return disc;
}

/* As a share of the record's own hundred: the grooves, unevenly deep, with the
   smooth bands that lie between one song and the next. */
const GROOVES = Array.from({ length: 34 }, (_, i) => 47.6 - i * 0.84).filter((r) => r > 19.6);
const BANDS = [40.2, 33.1, 26];

export const Vinyl = memo(function Vinyl({ cover, turning }: { cover: Cover; turning: boolean }) {
  const disc = useSpin(turning);
  return (
    <div className="vinyl" data-turning={turning}>
      <div className="vinyl-disc" ref={disc}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="50" fill="#151617" />
          <circle cx="50" cy="50" r="49.3" fill="none" stroke="#3a3c3d" strokeWidth=".5" />
          {GROOVES.map((r, i) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke={i % 3 ? "#26282a" : "#303335"} strokeWidth={i % 4 ? 0.26 : 0.4} />)}
          {BANDS.map((r) => <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#0c0d0e" strokeWidth="1" />)}
          <circle cx="50" cy="50" r="18.6" fill="#111213" />
          {/* A pressing is never quite even, and this is what is seen to go round. */}
          <path d="M50 3a47 47 0 0 1 33 14L63.5 36.5A19 19 0 0 0 50 31z" fill="#fff" opacity=".028" />
          <path d="M8 71A47 47 0 0 0 26 90l13.7-24A19 19 0 0 1 32.5 58z" fill="#fff" opacity=".022" />
        </svg>
        <div className="vinyl-label">
          <SongCover cover={cover} />
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="48.6" fill="none" stroke="#fdf3e6" strokeWidth="2.8" />
            <circle cx="50" cy="50" r="46.6" fill="none" stroke="#39413a" strokeOpacity=".22" strokeWidth=".7" />
            <circle cx="50" cy="50" r="7.5" fill="#fdf3e6" stroke="#39413a" strokeOpacity=".18" strokeWidth=".7" />
          </svg>
        </div>
      </div>
      <div className="vinyl-light" />
      <div className="vinyl-pin" />
    </div>
  );
});
