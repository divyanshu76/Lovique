"use client";

/**
 * A postage stamp, printed and stuck on.
 *
 * Three things decide whether a stamp reads as a stamp rather than a badge:
 * the perforated edge, the fact that it sits slightly crooked, and the
 * postmark half-covering it. The perforation here is a real mask — little
 * bites taken out of the paper all the way round — not a dashed border, so
 * the envelope shows through the gaps exactly as it would.
 */

import type { StampArt } from "@/lib/gift/types";

function Blossom() {
  return (
    <g>
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`rotate(${i * 72} 0 0)`}>
          <path
            d="M0 -2 C-7 -9, -6.6 -19, -1.6 -21 L0 -17.5 L1.6 -21 C6.6 -19, 7 -9, 0 -2 Z"
            fill="#eeb0b0"
            opacity="0.94"
          />
        </g>
      ))}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <line
          key={i}
          x1="0"
          y1="0"
          x2={(Math.cos((i / 6) * Math.PI * 2) * 7).toFixed(3)}
          y2={(Math.sin((i / 6) * Math.PI * 2) * 7).toFixed(3)}
          stroke="#d2a05f"
          strokeWidth="1"
        />
      ))}
      <circle r="2.4" fill="#c98f63" />
    </g>
  );
}

function Heart() {
  return (
    <path
      d="M0 12 C-16 1, -13 -13, -5 -13 C-2 -13, 0 -11, 0 -8 C0 -11, 2 -13, 5 -13 C13 -13, 16 1, 0 12 Z"
      fill="#d98794"
    />
  );
}

function Monogram() {
  return (
    <text
      textAnchor="middle"
      y="9"
      fontSize="27"
      fontWeight="800"
      fill="#8f6f63"
      fontFamily="var(--font-wordmark, system-ui)"
      letterSpacing="-1"
    >
      L
    </text>
  );
}

export function Stamp({ art, className = "" }: { art: StampArt; className?: string }) {
  return (
    <svg
      className={`stamp ${className}`}
      viewBox="0 0 76 92"
      aria-hidden="true"
      role="presentation"
    >
      <defs>
        {/*
          The perforation. White keeps the paper, black bites it away — one
          row of teeth per edge, the same pitch all the way round, which is
          what makes the corners look machine-cut rather than drawn.
        */}
        <mask id="perf">
          <rect x="3" y="3" width="70" height="86" fill="#fff" rx="1.5" />
          {Array.from({ length: 9 }, (_, i) => (
            <g key={`h${i}`}>
              <circle cx={6 + i * 8} cy="3" r="2.6" fill="#000" />
              <circle cx={6 + i * 8} cy="89" r="2.6" fill="#000" />
            </g>
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <g key={`v${i}`}>
              <circle cx="3" cy={6 + i * 8} r="2.6" fill="#000" />
              <circle cx="73" cy={6 + i * 8} r="2.6" fill="#000" />
            </g>
          ))}
        </mask>
        <linearGradient id="stamp-paper" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#fffaf2" />
          <stop offset="100%" stopColor="#f3e5d2" />
        </linearGradient>
      </defs>

      <g mask="url(#perf)">
        <rect x="3" y="3" width="70" height="86" fill="url(#stamp-paper)" />
        {/* The printed frame. */}
        <rect
          x="8.5"
          y="8.5"
          width="59"
          height="75"
          fill="none"
          stroke="#c9a68c"
          strokeWidth="1.1"
          opacity="0.8"
        />
        <g transform="translate(38 44)">
          {art === "blossom" ? <Blossom /> : art === "heart" ? <Heart /> : <Monogram />}
        </g>
        <text
          x="38"
          y="78"
          textAnchor="middle"
          fontSize="7.4"
          letterSpacing="1.6"
          fill="#9a7f6c"
          fontFamily="var(--font-wordmark, system-ui)"
          fontWeight="700"
        >
          LOVIQUE
        </text>
        <text x="12" y="20" fontSize="8" fill="#9a7f6c" fontWeight="700">
          ∞
        </text>
      </g>

      {/* The cancellation, printed over the stamp and onto the paper beside
          it — which is the detail that says it went through a post office. */}
      <g opacity="0.3" stroke="#5d5047" fill="none" strokeLinecap="round">
        <circle cx="24" cy="30" r="17" strokeWidth="1.5" />
        <circle cx="24" cy="30" r="12.5" strokeWidth="0.9" />
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            d={`M40 ${20 + i * 5.5} q9 -2.6 18 0 t18 0`}
            strokeWidth="1.3"
          />
        ))}
      </g>
    </svg>
  );
}
