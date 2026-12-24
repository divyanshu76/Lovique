/**
 * The picture the landing page is made of.
 *
 * The page's whole claim is that the portrait is built from a photograph, so
 * something real has to sit behind it — but shipping a photograph would mean
 * shipping a real person's likeness, which is not ours to give. So this paints
 * one: two people with their heads together, lit from one side.
 *
 * It is painted for what happens to it next, which is worth spelling out. The
 * renderer does not reproduce the picture; it reads a tone map off it and spends
 * that tone on the weight and colour of letters about four pixels tall. At that
 * size, detail is irrelevant and *form* is everything: a face has to be lighter
 * than its hair, hair darker than the wall, and every figure lit from the same
 * side, or the result is a pleasant grey rectangle.
 *
 * Which is also why the last thing this does is blur. Hard vector edges give the
 * tone map a staircase; a photograph gives it a gradient. The blur is not there
 * to hide the drawing, it is there to make the drawing behave like a photograph.
 */

import type { DecodedPhoto } from "./decode";

interface Figure {
  /** Centre of the head, in fractions of the frame. */
  x: number;
  y: number;
  /** Head radius, as a fraction of frame width. */
  r: number;
  /** Positive leans right. */
  tilt: number;
  /** Half-width of the shoulders. */
  shoulder: number;
  skin: [string, string];
  hair: string;
}

export function createDemoArtwork(width = 960): DecodedPhoto {
  const W = width;
  const H = Math.round(width * 1.25);

  const scene = document.createElement("canvas");
  scene.width = W;
  scene.height = H;
  const ctx = scene.getContext("2d")!;

  // --- the room -------------------------------------------------------------
  const wall = ctx.createLinearGradient(0, 0, W, H);
  wall.addColorStop(0, "#4a2f1f");
  wall.addColorStop(0.45, "#2a1a12");
  wall.addColorStop(1, "#120b08");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);

  // The one light in the picture. Everything else is modelled to agree with it.
  const lamp = ctx.createRadialGradient(W * 0.08, H * 0.1, 0, W * 0.08, H * 0.1, W * 1.1);
  lamp.addColorStop(0, "#8a5f39");
  lamp.addColorStop(0.3, "#593723");
  lamp.addColorStop(1, "#00000000");
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, W, H);

  const figures: Figure[] = [
    {
      x: 0.378, y: 0.355, r: 0.113, tilt: 0.26,
      shoulder: 0.3, skin: ["#d9a87d", "#9a6e4c"], hair: "#16100c",
    },
    {
      x: 0.636, y: 0.322, r: 0.119, tilt: -0.3,
      shoulder: 0.32, skin: ["#cc9a70", "#8c6241"], hair: "#130d0a",
    },
  ];

  /** Head, neck and shoulders as one outline, so the figure is one solid body. */
  const bodyPath = (f: Figure) => {
    const r = f.r * W;
    const cx = f.x * W;
    const cy = f.y * H;
    const p = new Path2D();
    // Shoulders: a wide bell rising to the neck.
    p.moveTo(cx - f.shoulder * W, H);
    p.bezierCurveTo(
      cx - f.shoulder * W * 0.94, cy + r * 2.4,
      cx - r * 0.95, cy + r * 1.45,
      cx - r * 0.42 + f.tilt * r, cy + r * 0.92,
    );
    p.lineTo(cx + r * 0.42 + f.tilt * r, cy + r * 0.92);
    p.bezierCurveTo(
      cx + r * 0.95, cy + r * 1.45,
      cx + f.shoulder * W * 0.94, cy + r * 2.4,
      cx + f.shoulder * W, H,
    );
    p.closePath();
    // Head, overlapping the neck so the two merge into one shape.
    p.ellipse(cx + f.tilt * r * 0.4, cy, r * 0.84, r * 1.06, f.tilt * 0.3, 0, Math.PI * 2);
    return p;
  };

  for (const f of figures) {
    const r = f.r * W;
    const cx = f.x * W;
    const cy = f.y * H;

    // Hair, behind: a slightly larger mass so it frames the face.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx + f.tilt * r * 0.2, cy - r * 0.12, r * 1.04, r * 1.24, f.tilt * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = f.hair;
    ctx.fill();
    // A sheen on the hair, on the lit side, so it is not a dead hole.
    const sheen = ctx.createRadialGradient(
      cx - r * 0.72, cy - r * 0.82, 0, cx - r * 0.62, cy - r * 0.72, r * 0.72,
    );
    sheen.addColorStop(0, "#4a3220");
    sheen.addColorStop(1, "#00000000");
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.restore();

    // The body, modelled by the lamp.
    const body = bodyPath(f);
    ctx.save();
    ctx.clip(body);
    const light = ctx.createRadialGradient(
      cx - r * 0.65, cy - r * 0.8, r * 0.1,
      cx + r * 0.2, cy + r * 0.6, r * 4.2,
    );
    light.addColorStop(0, f.skin[0]);
    light.addColorStop(0.2, f.skin[1]);
    light.addColorStop(0.46, "#6a4a33");
    light.addColorStop(0.72, "#3d2a1e");
    light.addColorStop(1, "#1a110c");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // --- the features --------------------------------------------------------
    // Barely there, and that is correct: at four pixels a line they only need
    // to shift the local tone enough for the eye to find a face.
    ctx.save();
    ctx.clip(body);
    const dark = (dx: number, dy: number, rx: number, ry: number, a: number) => {
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.ellipse(cx + dx * r + f.tilt * r * 0.4, cy + dy * r, rx * r, ry * r, f.tilt * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = "#2c1b12";
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    dark(-0.34, -0.17, 0.26, 0.15, 0.95); // eye
    dark(0.34, -0.17, 0.26, 0.15, 0.88); // eye
    dark(-0.35, -0.42, 0.3, 0.08, 0.8); // brow
    dark(0.35, -0.42, 0.3, 0.08, 0.74); // brow
    dark(0.11, 0.14, 0.16, 0.24, 0.45); // the shadow beside the nose
    dark(0.0, 0.52, 0.3, 0.14, 0.7); // mouth
    dark(0.0, 0.98, 0.56, 0.22, 0.55); // under the chin
    dark(-0.86, 0.1, 0.16, 0.5, 0.45); // the cheek turning away
    dark(0.86, 0.1, 0.16, 0.5, 0.5);
    ctx.restore();

    // The lit cheek.
    ctx.save();
    ctx.clip(body);
    ctx.globalCompositeOperation = "lighter";
    const cheek = ctx.createRadialGradient(
      cx - r * 0.42, cy + r * 0.18, 0, cx - r * 0.42, cy + r * 0.18, r * 0.95,
    );
    cheek.addColorStop(0, "rgba(255, 221, 180, 0.22)");
    cheek.addColorStop(1, "#00000000");
    ctx.fillStyle = cheek;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // The warm air where their heads meet.
  ctx.globalCompositeOperation = "lighter";
  const between = ctx.createRadialGradient(W * 0.507, H * 0.34, 0, W * 0.507, H * 0.34, W * 0.16);
  between.addColorStop(0, "#ffd49c40");
  between.addColorStop(1, "#00000000");
  ctx.fillStyle = between;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";

  // --- make it behave like a photograph ------------------------------------
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const final = out.getContext("2d")!;
  final.filter = `blur(${Math.round(W * 0.0055)}px)`;
  final.drawImage(scene, 0, 0);
  final.filter = "none";

  // A whisper of grain, so the tone map is not reading perfectly smooth
  // gradients — real photographs never give it those, and the mosaic looks
  // mechanical when it gets them.
  const grain = final.getImageData(0, 0, W, H);
  const g = grain.data;
  for (let i = 0; i < g.length; i += 4) {
    const n = (Math.random() - 0.5) * 9;
    g[i] += n;
    g[i + 1] += n;
    g[i + 2] += n;
  }
  final.putImageData(grain, 0, 0);

  return {
    bitmap: out as unknown as DecodedPhoto["bitmap"],
    width: W,
    height: H,
    fingerprint: "demo-artwork",
  };
}
