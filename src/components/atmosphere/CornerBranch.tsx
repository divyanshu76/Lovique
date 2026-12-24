"use client";

/**
 * A flowering cherry branch, tucked into a corner.
 *
 * Grown by `branch-growth`, and drawn here with the three things that decide
 * whether blossom reads as blossom: petals with a notch at the tip, stamens,
 * and buds among the open flowers. A five-circle rosette reads as a dot at
 * any size; this does not.
 *
 * Depth is real, not implied: the flowers behind the wood are painted first,
 * the limbs over them, the front flowers last. That ordering alone is most of
 * what makes a branch look like it has a near side and a far side.
 */

import { useMemo } from "react";
import { motion } from "motion/react";
import { useStill } from "@/components/ui/motion";
import { growBranch, type Flower } from "@/lib/atmosphere/branch-growth";

type Corner = "top-left" | "top-right" | "bottom-right";

/** Pale, mid and deeper blush. Real cherry is barely pink at the rim. */
const TONES = [
  { petal: "#fdf0ea", edge: "#f3c3b2", throat: "#eeb0b8" },
  { petal: "#fde8d3", edge: "#eeb6ba", throat: "#e49aa6" },
  { petal: "#fff6f0", edge: "#f6cdc2", throat: "#edaeb4" },
];

const SEEDS: Record<Corner, number> = {
  "top-left": 20260112,
  "top-right": 73311907,
  "bottom-right": 48802255,
};

/**
 * One petal, pointing up from the flower's centre.
 *
 * The notch is the whole thing. A cherry petal is cleft at the tip — that is
 * how you tell it from a plum at twenty paces, and how the eye tells this
 * from a daisy at twenty pixels.
 */
function petalPath(len: number): string {
  const w = len * 0.46;
  const n = len * 0.13;
  return (
    `M0 0 ` +
    `C${-w} ${-len * 0.34}, ${-w * 0.96} ${-len * 0.8}, ${-n} ${-len * 0.9} ` +
    `L0 ${-len * 0.72} ` +
    `L${n} ${-len * 0.9} ` +
    `C${w * 0.96} ${-len * 0.8}, ${w} ${-len * 0.34}, 0 0 Z`
  );
}

function Blossom({ f, id }: { f: Flower; id: string }) {
  const tone = TONES[f.tone];
  // A bud is the same five petals, furled: short, narrow and turned in.
  const furl = f.open;
  const len = f.r * (0.45 + 0.55 * furl);

  return (
    <g transform={`translate(${f.x.toFixed(1)} ${f.y.toFixed(1)}) rotate(${((f.rot * 180) / Math.PI).toFixed(0)})`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`rotate(${i * 72}) translate(0 ${(-f.r * 0.1).toFixed(2)})`}>
          <g transform={`scale(${(0.55 + 0.45 * furl).toFixed(2)} 1)`}>
            {/* Furled petals overlap tightly around the bud's axis. */}
            <path d={petalPath(len)} fill={`url(#${id})`} />
            {f.open > 0.6 && f.r > 4.6 ? (
              // Three veins, fanning from the base. Barely visible, and the
              // difference between a petal and a pink shape.
              <g stroke={tone.throat} strokeWidth={len * 0.022} opacity="0.3" fill="none">
                <path d={`M0 ${(-len * 0.08).toFixed(2)} L0 ${(-len * 0.72).toFixed(2)}`} />
                <path
                  d={`M0 ${(-len * 0.1).toFixed(2)} Q${(-len * 0.2).toFixed(2)} ${(
                    -len * 0.42
                  ).toFixed(2)} ${(-len * 0.24).toFixed(2)} ${(-len * 0.66).toFixed(2)}`}
                />
                <path
                  d={`M0 ${(-len * 0.1).toFixed(2)} Q${(len * 0.2).toFixed(2)} ${(
                    -len * 0.42
                  ).toFixed(2)} ${(len * 0.24).toFixed(2)} ${(-len * 0.66).toFixed(2)}`}
                />
              </g>
            ) : null}
          </g>
        </g>
      ))}
      {f.open > 0.6 ? (
        <g>
          {/* Stamens: a cherry has a crowd of them, pale with a dark tip. */}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i / 8) * Math.PI * 2 + f.rot;
            const l = f.r * 0.42;
            return (
              <g key={i}>
                <line
                  x1={0}
                  y1={0}
                  x2={(Math.cos(a) * l).toFixed(2)}
                  y2={(Math.sin(a) * l).toFixed(2)}
                  stroke="#e8c79a"
                  strokeWidth={Math.max(0.3, f.r * 0.07)}
                  opacity="0.85"
                />
                <circle
                  cx={(Math.cos(a) * l).toFixed(2)}
                  cy={(Math.sin(a) * l).toFixed(2)}
                  r={Math.max(0.35, f.r * 0.1)}
                  fill="#c98f63"
                  opacity="0.8"
                />
              </g>
            );
          })}
          <circle r={f.r * 0.14} fill={tone.throat} opacity="0.75" />
        </g>
      ) : (
        // A bud's calyx — the green-brown cup it is still sitting in.
        <circle r={f.r * 0.3} fill="#9a8b6e" opacity="0.6" />
      )}
    </g>
  );
}

export function CornerBranch({
  corner,
  className = "",
}: {
  corner: Corner;
  className?: string;
}) {
  const still = useStill();
  const uid = `br-${corner}`;
  const growth = useMemo(() => growBranch(SEEDS[corner]), [corner]);

  const behind = growth.flowers.filter((f) => !f.front);
  const front = growth.flowers.filter((f) => f.front);

  return (
    <motion.svg
      className={`corner-branch corner-${corner} ${still ? "" : "branch-breeze"} ${className}`}
      viewBox="-14 -34 200 150"
      fill="none"
      aria-hidden="true"
      initial={still ? false : { opacity: 0, scale: 0.95, rotate: -1.6 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      transition={{ duration: 1.5, ease: [0.22, 0.61, 0.36, 1], delay: 0.35 }}
    >
      <defs>
        {TONES.map((t, i) => (
          // Petals are not one colour: they are near-white at the throat and
          // take their blush at the rim, which is why a flat fill looks like
          // a sticker.
          <radialGradient key={i} id={`${uid}-p${i}`} cx="50%" cy="100%" r="118%">
            <stop offset="0%" stopColor={t.throat} />
            <stop offset="34%" stopColor={t.petal} />
            <stop offset="100%" stopColor={t.edge} />
          </radialGradient>
        ))}
        <linearGradient id={`${uid}-bark`} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#9c8b7b" />
          <stop offset="48%" stopColor="#7d6d60" />
          <stop offset="100%" stopColor="#5d5047" />
        </linearGradient>
      </defs>

      {/* Far side first. */}
      <g opacity="0.62">
        {behind.map((f, i) => (
          <g key={i}>
            <path d={f.stalk} stroke="#8a7a6d" strokeWidth="0.7" opacity="0.5" fill="none" />
            <Blossom f={f} id={`${uid}-p${f.tone}`} />
          </g>
        ))}
      </g>

      {/* The wood. Filled outlines, so they taper. */}
      {growth.limbs.map((l, i) => (
        <g key={i}>
          <path d={l.d} fill={`url(#${uid}-bark)`} opacity={l.order === 0 ? 0.95 : 0.88} />
          {l.highlight ? (
            <path
              d={l.highlight}
              stroke="#b9a894"
              strokeWidth="0.6"
              fill="none"
              opacity="0.5"
              strokeLinecap="round"
            />
          ) : null}
        </g>
      ))}

      {/* Near side last, a shade brighter because it is nearer the light,
          and a beat behind the limb when the air moves. */}
      <g className="branch-near">
      {front.map((f, i) => (
        <g key={i}>
          <path d={f.stalk} stroke="#8a7a6d" strokeWidth="0.8" opacity="0.62" fill="none" />
          <Blossom f={f} id={`${uid}-p${f.tone}`} />
        </g>
      ))}
      </g>
    </motion.svg>
  );
}
