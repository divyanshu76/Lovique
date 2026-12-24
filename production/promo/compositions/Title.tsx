import { AbsoluteFill, useCurrentFrame } from "remotion";
import { BRAND } from "./fonts";
import { ramp, settle } from "./motion";

interface TitleProps {
  lines: string[];
  /** The line that carries the feeling, in the site's rose. */
  rose?: number;
  from: number;
  to: number;
  /** Frames each line waits for, if they should land on something. */
  cues?: number[];
  size: number;
  box: { left: number; top: number; width: number; align: "center" | "left"; middle?: boolean };
}

/** Each word is set down, lightly, and the line closes up around it. */
export const Title = ({ lines, rose, from, to, cues, size, box }: TitleProps) => {
  const f = useCurrentFrame();
  if (f < from - 1 || f > to + 1) return null;
  const leaving = ramp(f, to - 16, to);
  let word = 0;
  return (
    <AbsoluteFill>
      <div style={{
        position: "absolute", left: box.left, top: box.top, width: box.width, textAlign: box.align, fontFamily: BRAND, fontWeight: 600, fontSize: size, lineHeight: 1.16, color: "#39413a",
        opacity: 1 - leaving, transform: `translateY(${box.middle ? "-50%" : 0}) translateY(${leaving * -26}px) scale(${1 - leaving * 0.02})`,
      }}>
        {lines.map((line, i) => {
          const base = cues ? cues[i] : from;
          if (cues) word = 0;
          const settleIn = ramp(f, base, base + 48, settle);
          return (
            <div key={line} style={{ letterSpacing: `${0.034 - 0.044 * settleIn}em`, whiteSpace: "nowrap", color: i === rose ? "#a8504a" : undefined }}>
              {line.split(" ").map((w, k) => {
                const at = base + word++ * 4;
                const t = ramp(f, at, at + 26, settle);
                return (
                  <span key={k} style={{
                    display: "inline-block", marginRight: k < line.split(" ").length - 1 ? "0.26em" : 0, opacity: Math.min(1, t * 1.25),
                    transform: `translateY(${(1 - t) * 34}px) scale(${0.93 + 0.07 * t})`,
                    textShadow: `0 ${2 * t}px 0 rgb(255 255 255 / .75), 0 ${10 * t}px ${22 * t}px rgb(120 84 62 / .16)`,
                  }}>{w}</span>
                );
              })}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
