"use client";

/**
 * A wax seal, pressed while soft.
 *
 * Wax is not a disc. It is squeezed out unevenly under the stamp, so the rim
 * is lumpy and the surface sits proud in the middle; and because it is poured
 * it is glossy in one small place rather than shaded all over. The emboss is
 * done the way a real one reads — a dark edge where the press pushed down
 * and a lit edge where the wax rose beside it — rather than as a flat cutout.
 *
 * It breaks into five pieces, each of which is this same shape clipped to a
 * wedge, so the fragments fit back together exactly and the crack reads as a
 * crack rather than as a fade.
 */

import { forwardRef } from "react";
import { WAX_TONES, type WaxTone } from "@/lib/gift/types";

/*
  Where the wax cracks.

  Not five equal wedges. Wax breaks along whatever line is weakest, so the
  pieces come off different sizes — one big one, a couple of middling ones
  and a splinter. Evenly divided fragments are the tell that something was
  divided rather than broken.
*/
const SHARDS: Array<[number, number]> = (() => {
  const cuts = [0, 1.05, 2.0, 3.55, 4.3, Math.PI * 2];
  const out: Array<[number, number]> = [];
  for (let i = 0; i < cuts.length - 1; i++) out.push([cuts[i] - 0.4, cuts[i + 1] - 0.4]);
  return out;
})();

/** The lumpy rim: a circle whose radius wobbles, closed with a smooth spline. */
function blobPath(seed: number, r: number): string {
  const n = 18;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wob =
      Math.sin(a * 3 + seed) * 0.045 + Math.sin(a * 5 + seed * 1.7) * 0.03 + Math.sin(a * 2) * 0.02;
    const rr = r * (1 + wob);
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const mid: [number, number] = [(cur[0] + next[0]) / 2, (cur[1] + next[1]) / 2];
    d += ` Q${cur[0].toFixed(2)} ${cur[1].toFixed(2)} ${mid[0].toFixed(2)} ${mid[1].toFixed(2)}`;
  }
  return d + " Z";
}

export const WaxSeal = forwardRef<
  SVGSVGElement,
  { tone: WaxTone; initials?: string; broken?: boolean; className?: string }
>(function WaxSeal({ tone, initials, broken = false, className = "" }, ref) {
  const c = WAX_TONES[tone];
  const rim = blobPath(2.1, 42);
  const mark = (initials ?? "").trim().slice(0, 2).toUpperCase();

  return (
    <svg
      ref={ref}
      className={`wax ${className}`}
      viewBox="-52 -52 104 104"
      aria-hidden="true"
      role="presentation"
    >
      <defs>
        <radialGradient id={`wax-${tone}`} cx="36%" cy="30%" r="78%">
          <stop offset="0%" stopColor={c.lit} />
          <stop offset="46%" stopColor={c.body} />
          <stop offset="100%" stopColor={c.deep} />
        </radialGradient>
        {/* Five wedges. The seal is drawn once per wedge and clipped, so the
            pieces are genuinely parts of one object. */}
        {SHARDS.map(([a0, a1], i) => (
          <clipPath key={i} id={`shard-${tone}-${i}`}>
            <path
              d={`M0 0 L${(Math.cos(a0) * 80).toFixed(2)} ${(Math.sin(a0) * 80).toFixed(
                2,
              )} A80 80 0 0 1 ${(Math.cos(a1) * 80).toFixed(2)} ${(
                Math.sin(a1) * 80
              ).toFixed(2)} Z`}
            />
          </clipPath>
        ))}
      </defs>

      {SHARDS.map((_, i) => (
        <g
          key={i}
          className="wax-shard"
          data-shard={i}
          clipPath={broken ? `url(#shard-${tone}-${i})` : undefined}
        >
          {/* The wax that squeezed out under the press. */}
          <path d={rim} fill={`url(#wax-${tone})`} />
          {/* The pressed face sits a little in from the rim. */}
          <path d={blobPath(5.4, 34)} fill={c.body} opacity="0.75" />
          <g className="wax-emboss">
            {mark ? (
              <text
                textAnchor="middle"
                y="10"
                fontSize="30"
                fontWeight="800"
                fontFamily="var(--font-wordmark, system-ui)"
                fill={c.deep}
                opacity="0.72"
                letterSpacing="-1"
              >
                {mark}
              </text>
            ) : (
              <path
                d="M0 19 C-25 2, -20 -20, -8 -20 C-3 -20, 0 -17, 0 -12 C0 -17, 3 -20, 8 -20 C20 -20, 25 2, 0 19 Z"
                fill={c.deep}
                opacity="0.6"
              />
            )}
            {/* The wax that rose beside the press — one light, from above. */}
            <g transform="translate(-0.9 -1.3)" opacity="0.5">
              {mark ? (
                <text
                  textAnchor="middle"
                  y="10"
                  fontSize="30"
                  fontWeight="800"
                  fontFamily="var(--font-wordmark, system-ui)"
                  fill={c.lit}
                  letterSpacing="-1"
                >
                  {mark}
                </text>
              ) : (
                <path
                  d="M0 19 C-25 2, -20 -20, -8 -20 C-3 -20, 0 -17, 0 -12 C0 -17, 3 -20, 8 -20 C20 -20, 25 2, 0 19 Z"
                  fill={c.lit}
                />
              )}
            </g>
          </g>
          {/* One small gloss, where wax actually shines. */}
          <ellipse cx="-13" cy="-17" rx="11" ry="7" fill="#fff" opacity="0.17" />
        </g>
      ))}
    </svg>
  );
});
