/**
 * A picture for a song, drawn here.
 *
 * Not the film's poster and not made to look like it: those belong to somebody.
 * Each is one of eight small things in the colours of the site, the way a
 * record without a sleeve of its own would be given a plain one.
 */
import { useState, type ReactNode } from "react";
import type { Cover, Motif } from "@/lib/music/catalogue";

const RAYS = Array.from({ length: 16 }, (_, i) => (i * 360) / 16);
const DROPS: [number, number, number][] = [[20, 20, 15], [36, 42, 20], [52, 16, 22], [68, 46, 16], [82, 22, 18], [26, 66, 13], [58, 70, 14], [80, 66, 12], [10, 44, 11]];
const STARS: [number, number, number][] = [[50, 40, 17], [22, 24, 6], [78, 22, 8], [26, 66, 5], [76, 64, 6], [48, 78, 4]];
const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x + r * 0.14} ${y - r * 0.14} ${x + r} ${y}Q${x + r * 0.14} ${y + r * 0.14} ${x} ${y + r}Q${x - r * 0.14} ${y + r * 0.14} ${x - r} ${y}Q${x - r * 0.14} ${y - r * 0.14} ${x} ${y - r}z`;
const PETAL = "M50 50C38 40 37 22 46 14L50 20L54 14C63 22 62 40 50 50z";

const DRAWN: Record<Motif, (mid: string, top: string) => ReactNode> = {
  moon: (mid, top) => (
    <>
      <circle cx="50" cy="44" r="33" fill={mid} opacity=".34" />
      <path d="M62 20a27 27 0 1 0 14 38A23 23 0 0 1 62 20z" fill={top} />
      <path d="M0 82q26-14 50-4t50-6v28H0z" fill={mid} opacity=".75" />
    </>
  ),
  rain: (mid, top) => (
    <>
      <path d="M0 74q24-9 50 0t50-2v28H0z" fill={mid} opacity=".8" />
      {DROPS.map(([x, y, h]) => <path key={`${x}-${y}`} d={`M${x} ${y}l-3 ${h}`} stroke={top} strokeWidth="2.4" strokeLinecap="round" opacity={0.35 + h / 40} />)}
      <ellipse cx="38" cy="84" rx="15" ry="3.4" fill="none" stroke={top} strokeWidth="1.3" opacity=".6" />
      <ellipse cx="70" cy="90" rx="10" ry="2.4" fill="none" stroke={top} strokeWidth="1.2" opacity=".45" />
    </>
  ),
  petal: (mid, top) => (
    <>
      <circle cx="50" cy="50" r="40" fill={mid} opacity=".6" />
      {[0, 72, 144, 216, 288].map((a) => <path key={a} d={PETAL} transform={`rotate(${a} 50 50)`} fill={top} opacity=".88" />)}
      <circle cx="50" cy="50" r="5" fill={mid} />
    </>
  ),
  wave: (mid, top) => (
    <>
      <circle cx="68" cy="32" r="13" fill={mid} />
      {[52, 64, 76, 88].map((y, i) => <path key={y} d={`M-6 ${y}q14-${11 - i} 28 0t28 0 28 0 28 0`} fill="none" stroke={top} strokeWidth={3.4 - i * 0.4} strokeLinecap="round" opacity={0.9 - i * 0.17} />)}
    </>
  ),
  sun: (mid, top) => (
    <>
      <g transform="translate(50 54)">
        {RAYS.map((a, i) => <path key={a} d={`M0-25L2.4-${i % 2 ? 36 : 44}L0-${i % 2 ? 39 : 47}L-2.4-${i % 2 ? 36 : 44}z`} transform={`rotate(${a})`} fill={top} opacity=".62" />)}
        <circle r="21" fill={top} />
        <circle r="14" fill={mid} opacity=".5" />
      </g>
    </>
  ),
  thread: (mid, top) => (
    <>
      <circle cx="28" cy="70" r="12" fill={mid} /><circle cx="74" cy="30" r="12" fill={mid} />
      <path d="M28 70C2 34 44 24 50 50S98 66 74 30" fill="none" stroke={top} strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="28" cy="70" r="4" fill={top} /><circle cx="74" cy="30" r="4" fill={top} />
    </>
  ),
  star: (mid, top) => (
    <>
      <path d="M0 78q30-16 56-6t44-6v34H0z" fill={mid} opacity=".6" />
      {STARS.map(([x, y, r]) => <path key={x} d={star(x, y, r)} fill={top} opacity={r > 9 ? 1 : 0.72} />)}
    </>
  ),
  lamp: (mid, top) => (
    <>
      <circle cx="50" cy="40" r="30" fill={mid} opacity=".42" />
      <path d="M50 18c9 13 11 18 11 25a11 11 0 0 1-22 0c0-7 5-13 11-25z" fill={top} />
      <path d="M50 36c4 5 5 8 5 11a5 5 0 0 1-10 0c0-3 3-6 5-11z" fill={mid} />
      <path d="M18 62h64c-3 13-15 20-32 20s-29-7-32-20z" fill={top} opacity=".86" />
    </>
  ),
};

export function SongCover({ cover: { motif, hues, art } }: { cover: Cover }) {
  /** One that did not come. The drawn one is there for that too. */
  const [lost, setLost] = useState<string>();
  // From this device's own memory, or from the library if there is leave to show it.
  // eslint-disable-next-line @next/next/no-img-element
  if (art && art !== lost) return <img src={art} alt="" className="song-art" loading="lazy" draggable={false} onError={() => setLost(art)} />;
  const [ground, mid, top] = hues;
  return (
    <svg className="song-art" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="100" height="100" fill={ground} />
      {DRAWN[motif](mid, top)}
      <circle cx="26" cy="18" r="46" fill="#fff" opacity=".09" />
    </svg>
  );
}
