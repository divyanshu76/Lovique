import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Footage, type Shot } from "./Clip";
import { between, poseAt, type Pose } from "./motion";

interface ObjectProps {
  shots: Shot[];
  poses: Pose[];
  /** Film frames: starts arriving, has arrived, starts leaving, has left. */
  life: [number, number, number, number];
  mask?: string;
}

const shadow = (k: number) =>
  `0 ${18 * k}px ${34 * k}px rgb(120 84 62 / .2), 0 ${64 * k}px ${110 * k}px rgb(120 84 62 / .26), inset ${3 * k}px ${4 * k}px ${7 * k}px rgb(255 255 255 / .95), inset ${-5 * k}px ${-8 * k}px ${14 * k}px rgb(196 138 104 / .3)`;

const Placed = ({ poses, life, mask, width, height, children }: Omit<ObjectProps, "shots"> & { width: number; height: number; children: React.ReactNode }) => {
  const f = useCurrentFrame();
  if (f < life[0] - 1 || f > life[3]) return null;
  const p = poseAt(poses, f);
  return (
    <AbsoluteFill style={{ opacity: between(f, ...life), perspective: 2600, maskImage: mask, WebkitMaskImage: mask }}>
      <div style={{
        position: "absolute", left: p.x - width / 2, top: p.y - height / 2, width, height,
        transform: `rotateX(${p.rx}deg) rotateY(${p.ry}deg) rotateZ(${p.rz}deg) scale(${p.w / width})`,
      }}>{children}</div>
    </AbsoluteFill>
  );
};

/** The site, on a phone made of the site's own clay. */
export const Phone = ({ shots, ...rest }: ObjectProps) => (
  <Placed {...rest} width={1140} height={1980}>
    <div style={{ position: "absolute", inset: 0, borderRadius: 126, background: "linear-gradient(150deg, #fffaf4, #fbe6d4 55%, #f3cdbb)", boxShadow: shadow(1.7) }} />
    <div style={{ position: "absolute", inset: 30, borderRadius: 98, overflow: "hidden", background: "#e4f0e9", boxShadow: "0 0 0 3px rgb(196 138 104 / .28)" }}>
      <Footage shots={shots} unit={1080} />
    </div>
  </Placed>
);

/** The portrait on its own, mounted the way the site mounts it. */
export const Print = ({ shots, ...rest }: ObjectProps) => (
  <Placed {...rest} width={1056} height={1306}>
    <div style={{ position: "absolute", inset: 0, borderRadius: 74, background: "linear-gradient(150deg, #fffaf4, #fbe3d0 60%, #f5d2c1)", boxShadow: shadow(1.5) }} />
    <div style={{ position: "absolute", inset: 28, borderRadius: 52, overflow: "hidden", background: "#222827" }}>
      <div style={{ position: "absolute", inset: -7 }}><Footage shots={shots} unit={1000} /></div>
    </div>
  </Placed>
);
