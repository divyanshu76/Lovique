import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { BRAND, CAPTION, WORDMARK } from "./fonts";
import { ramp, settle } from "./motion";

/** The wordmark as pressed clay: real relief, lit by a light that moves. */
const Wordmark = ({ size, at }: { size: number; at: number }) => {
  const f = useCurrentFrame() - at;
  const id = `clay-${at}`;
  const rise = ramp(f, 4, 60, settle);
  return (
    <>
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <filter id={id} x="-10%" y="-25%" width="120%" height="170%" colorInterpolationFilters="sRGB">
          {/* A height map that is flat on top and rounds off towards every edge. */}
          <feGaussianBlur in="SourceAlpha" stdDeviation={size * 0.012} result="n" />
          <feGaussianBlur in="SourceAlpha" stdDeviation={size * 0.036} result="w" />
          <feComposite in="n" in2="w" operator="arithmetic" k2="0.35" k3="0.65" result="relief" />
          <feDiffuseLighting in="relief" surfaceScale={size * 0.036 * (0.2 + 0.8 * rise)} diffuseConstant="1.22" lightingColor="#fffaf4" result="lit">
            <feDistantLight azimuth={238 + 26 * Math.sin(f / 46)} elevation="58" />
          </feDiffuseLighting>
          <feComposite in="lit" in2="SourceGraphic" operator="arithmetic" k1="0.72" k2="0" k3="0.32" k4="0.01" result="body" />
          <feSpecularLighting in="relief" surfaceScale={size * 0.03} specularConstant="0.34" specularExponent="11" lightingColor="#fff6ea" result="glint">
            <feDistantLight azimuth={238 + 26 * Math.sin(f / 46)} elevation="46" />
          </feSpecularLighting>
          <feComposite in="glint" in2="SourceAlpha" operator="in" result="glint" />
          <feComposite in="body" in2="SourceAlpha" operator="in" result="body" />
          <feGaussianBlur in="SourceAlpha" stdDeviation={size * 0.012} result="s1" />
          <feOffset in="s1" dy={size * 0.03 * rise} result="s1" />
          <feFlood floodColor="#8f5f48" floodOpacity="0.34" /><feComposite in2="s1" operator="in" result="s1" />
          <feGaussianBlur in="SourceAlpha" stdDeviation={size * 0.09} result="s2" />
          <feOffset in="s2" dy={size * 0.13 * rise} result="s2" />
          <feFlood floodColor="#a56f52" floodOpacity="0.36" /><feComposite in2="s2" operator="in" result="s2" />
          <feMerge><feMergeNode in="s2" /><feMergeNode in="s1" /><feMergeNode in="body" /><feMergeNode in="glint" /></feMerge>
        </filter>
      </svg>
      <div style={{ filter: `url(#${id})`, fontFamily: WORDMARK, fontWeight: 800, fontSize: size, lineHeight: 1.1, letterSpacing: "0.012em", color: "#7d8b7e", whiteSpace: "nowrap" }}>
        {[..."LOVIQUE"].map((c, i) => {
          const t = ramp(f, i * 3.5, i * 3.5 + 34, settle);
          return <span key={i} style={{ display: "inline-block", opacity: Math.min(1, t * 1.4), transform: `translateY(${(1 - t) * size * 0.2}px) scale(${0.84 + 0.16 * t})` }}>{c}</span>;
        })}
      </div>
    </>
  );
};

const Line = ({ text, at, style }: { text: string; at: number; style: React.CSSProperties }) => {
  const f = useCurrentFrame();
  const t = ramp(f, at, at + 38, settle);
  return <div style={{ ...style, opacity: t, letterSpacing: `${0.05 - 0.045 * t}em`, transform: `translateY(${(1 - t) * 18}px)`, whiteSpace: "nowrap" }}>{text}</div>;
};

const Card = ({ at, out, children }: { at: number; out?: number; children: React.ReactNode }) => {
  const f = useCurrentFrame();
  if (f < at - 1 || (out && f > out)) return null;
  const leaving = out ? ramp(f, out - 24, out) : 0;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", textAlign: "center", opacity: 1 - leaving, transform: `scale(${1 + 0.05 * ramp(f, at, at + 260, (x) => x) + leaving * 0.05})` }}>
      {children}
    </AbsoluteFill>
  );
};

export const Opening = ({ at, out }: { at: number; out: number }) => {
  const { width, height } = useVideoConfig();
  const size = width > height ? 210 : 196;
  return (
    <Card at={at} out={out}>
      <Wordmark size={size} at={at} />
      <Line at={at + 56} text="Every Pixel Holds a Little Love." style={{ fontFamily: CAPTION, fontStyle: "italic", fontSize: size * 0.27, color: "#5a655b", marginTop: size * 0.2 }} />
    </Card>
  );
};

export const Ending = ({ at }: { at: number }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const wide = width > height;
  const size = wide ? 200 : 196;
  return (
    <>
      <Card at={at}>
        <Wordmark size={size} at={at + 14} />
        <Line at={at + 50} text="Every Pixel Holds a Little Love." style={{ fontFamily: CAPTION, fontStyle: "italic", fontSize: size * 0.27, color: "#5a655b", marginTop: size * 0.18 }} />
        <div style={{ width: ramp(f, at + 78, at + 120) * 150, height: 5, borderRadius: 9, marginTop: size * 0.34, background: "linear-gradient(90deg, #f3c3b2, #e9a894)", boxShadow: "0 3px 6px rgb(120 84 62 / .2), inset 1px 1px 2px rgb(255 255 255 / .7)" }} />
        <div style={{ marginTop: size * 0.32, fontFamily: BRAND, fontWeight: 600, fontSize: wide ? 72 : 84, lineHeight: 1.2, color: "#39413a" }}>
          {(wide ? ["Create Something They’ll Never Forget."] : ["Create Something", "They’ll Never Forget."]).map((t, i) => (
            <Line key={t} at={at + 92 + i * 14} text={t} style={{ color: i === 1 ? "#a8504a" : undefined }} />
          ))}
        </div>
      </Card>
    </>
  );
};
