import { Video } from "@remotion/media";
import { AbsoluteFill, Freeze, Sequence, staticFile, useCurrentFrame } from "remotion";
import { ramp } from "./motion";
import touches from "./touches.json";

export interface Shot {
  clip: string;
  /** Film frame its first frame lands on. */
  at: number;
  /** Frames it has. */
  n: number;
  /** Frames its first picture is already standing there before it starts to move. */
  lead?: number;
  /** Frames it takes to come in over the shot before it. */
  fade?: number;
}

const Finger = ({ clip, unit }: { clip: string; unit: number }) => {
  const f = useCurrentFrame();
  const log = (touches as unknown as Record<string, [number, number, number][]>)[clip] ?? [];
  const now = log.find(([n]) => n === f);
  const last = now ?? [...log].reverse().find(([n]) => n < f && f - n <= 14);
  const next = now ? undefined : log.find(([n]) => n > f && n - f <= 6);
  const at = last ?? next;
  if (!at) return null;
  const since = now ? 0 : last ? f - last[0] : 0;
  const size = unit * (now ? 0.082 : last ? 0.082 + since * 0.006 : 0.12 - (6 - (next![0] - f)) * 0.0055);
  return (
    <div style={{
      position: "absolute", left: `${at[1] * 100}%`, top: `${at[2] * 100}%`, width: size, height: size, margin: -size / 2, borderRadius: "50%",
      opacity: now ? 1 : last ? 1 - since / 14 : (6 - (next![0] - f)) / 6,
      background: "radial-gradient(circle at 36% 30%, rgb(255 255 255 / .78), rgb(253 232 211 / .5) 60%, rgb(243 195 178 / .55))",
      boxShadow: `0 ${unit * 0.008}px ${unit * 0.022}px rgb(90 60 45 / .32), inset 0 0 0 ${unit * 0.0028}px rgb(255 255 255 / .85)`,
    }} />
  );
};

/** Real footage, one shot dissolving into the next, with the touch that was made. */
export const Footage = ({ shots, unit }: { shots: Shot[]; unit: number }) => (
  <>
    {shots.map((s, i) => [
      s.lead ? (
        <Sequence key="lead" name={`${s.clip}, waiting`} from={s.at - s.lead} durationInFrames={s.lead + 1} premountFor={30}>
          <Freeze frame={0}><Video src={staticFile(`clips/${s.clip}.mp4`)} muted style={{ width: "100%", height: "100%" }} objectFit="cover" /></Freeze>
        </Sequence>
      ) : null,
      <Sequence key={s.clip} name={s.clip} from={s.at} durationInFrames={s.n} premountFor={30}>
        <Come over={i && s.fade !== 0 ? (s.fade ?? 8) : 0}>
          <Video src={staticFile(`clips/${s.clip}.mp4`)} muted style={{ width: "100%", height: "100%" }} objectFit="cover" />
          <Finger clip={s.clip} unit={unit} />
        </Come>
      </Sequence>,
    ])}
  </>
);

const Come = ({ over, children }: { over: number; children: React.ReactNode }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: over ? ramp(f, 0, over, (x) => x) : 1 }}>{children}</AbsoluteFill>;
};
