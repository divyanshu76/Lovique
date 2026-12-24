import { AbsoluteFill, Img, interpolateColors, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { between, ramp } from "./motion";
import timeline from "./timeline.json";

const { scenes: S, total } = timeline;
const STOPS = [S.opening, S.idea, S.upload, S.mosaic, S.keepsake, S.envelope, S.reveal, S.share, S.ending, total];
// Warm cream to begin and end; the site's own mint and sky while it is in use.
const TOP = ["#fdeedd", "#dceeee", "#d3e8ea", "#dfece4", "#d3e8ea", "#e6efe4", "#fbe3d8", "#d6eaea", "#fdeedd", "#fdeedd"];
const MID = ["#fde8d3", "#e4f0e6", "#e2eee4", "#e9efe3", "#e2eee4", "#f3eadb", "#fbe9da", "#e2eee4", "#fde8d3", "#fde8d3"];
const LOW = ["#f9d9c8", "#fbe6d3", "#fbe0cf", "#f8ddcd", "#fbe0cf", "#f9d9c8", "#f6cdbd", "#fbe0cf", "#f9d5c5", "#f9d5c5"];

const Petals = ({ count, near }: { count: number; near?: boolean }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const r = (k: string) => random(`${near ? "near" : "far"}-${k}-${i}`);
        const size = near ? 34 + r("s") * 16 : 20 + r("s") * 16;
        const trip = near ? 420 + r("d") * 160 : 640 + r("d") * 320;
        const t = ((f + r("o") * trip) % trip) / trip;
        const x = (r("x") * 1.15 - 0.05) * width + Math.sin(t * 7 + r("p") * 6) * 60 - t * 130;
        const y = -80 + t * (height + 160);
        const turn = t * (260 + r("t") * 260);
        return (
          <svg key={i} viewBox="0 0 40 40" width={size} height={size} style={{
            position: "absolute", left: x, top: y, opacity: (near ? 0.66 : 0.92) * Math.min(1, t * 8, (1 - t) * 8), filter: near ? "blur(1.6px)" : undefined,
            transform: `rotateZ(${turn + r("a") * 360}deg) rotateX(${turn * 1.4}deg) rotateY(${40 * Math.sin(t * 9 + i)}deg)`,
          }}>
            <defs><linearGradient id={`p${near ? "n" : "f"}${i}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbdcd0" /><stop offset="1" stopColor="#eeae9c" /></linearGradient></defs>
            <path d="M20 38C7 30 3 17 11 6c3-4 6-4 9 0 3-4 6-4 9 0 8 11 4 24-9 32Z" fill={`url(#p${near ? "n" : "f"}${i})`} />
          </svg>
        );
      })}
    </>
  );
};

/** One room for the whole film, so nothing ever cuts to somewhere else. */
export const Atmosphere = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const sway = (k: number) => 0.9 * Math.sin(f / 48 + k);
  // The site has branches of its own, so these step back while it is on screen.
  const branches = Math.max(1 - ramp(f, 300, 380), ramp(f, S.ending - 10, S.ending + 50)) * ramp(f, 0, 40);
  const span = width > height ? 580 : 660;
  const branch = (name: string, side: "left" | "right", k: number, dy: number) => (
    <Img src={staticFile(`site/${name}.webp`)} style={{
      position: "absolute", top: dy, [side]: -30, width: span, opacity: branches * (name.includes("far") ? 0.55 : 0.95),
      transformOrigin: `${side} top`, transform: `translateY(${(1 - branches) * -60}px) rotate(${sway(k)}deg)`,
    }} />
  );
  return (
    <AbsoluteFill style={{ background: `linear-gradient(174deg, ${interpolateColors(f, STOPS, TOP)} 0%, ${interpolateColors(f, STOPS, MID)} 46%, ${interpolateColors(f, STOPS, LOW)} 100%)` }}>
      <AbsoluteFill style={{ background: "radial-gradient(60% 42% at 50% 42%, rgb(255 252 246 / .6), transparent)" }} />
      {branch("top-left-far", "left", 0, -26)}
      {branch("top-right-far", "right", 2, -30)}
      {branch("top-left-near", "left", 1, -10)}
      {branch("top-right-near", "right", 3, -14)}
      <Petals count={width > height ? 11 : 10} />
    </AbsoluteFill>
  );
};

/** A petal or two between us and the work, only where there is nothing to read. */
export const Foreground = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: Math.max(between(f, 0, 30, 190, 230), between(f, S.ending, S.ending + 60, total, total + 1)) }}>
      <Petals count={3} near />
    </AbsoluteFill>
  );
};
