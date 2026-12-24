/**
 * A cherry branch, grown rather than drawn.
 *
 * The previous branch was three bezier strokes. A stroke has one width from
 * end to end, and that single fact is what made it read as a drawing: real
 * wood tapers, forks, and sags under its own weight, and the eye knows it
 * even when it cannot say why. So this grows a branch instead — a walk that
 * bends, droops and splits — and returns each limb as a *filled outline*
 * whose width falls from base to tip.
 *
 * Everything is seeded. The same corner grows the same branch on the server
 * and in the browser, which matters here: a random branch would hydrate into
 * a different branch and React would tear the tree down.
 */

/** mulberry32 — small, fast, and identical in every JS engine. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Limb {
  /** A closed outline, not a stroke: it is filled, and it tapers. */
  d: string;
  /** How far down the hierarchy: 0 is the bough, 3 a twig. */
  order: number;
  /** A lit edge runs along the top of the thicker limbs. */
  highlight: string | null;
}

export interface Flower {
  x: number;
  y: number;
  /** Petal length. */
  r: number;
  rot: number;
  tone: number;
  /** 0 = tight bud, 1 = fully open. Buds are most of the realism. */
  open: number;
  /** Behind the wood, or in front of it. */
  front: boolean;
  /** The little stalk that holds it to the twig. */
  stalk: string;
}

export interface Growth {
  limbs: Limb[];
  flowers: Flower[];
}

interface Node {
  x: number;
  y: number;
  /** Heading, radians. */
  a: number;
  w: number;
  len: number;
  order: number;
}

/**
 * Walks one limb from its base, bending as it goes, and hands back the
 * centreline and the half-width at each step so the caller can skin it.
 */
function walk(n: Node, r: () => number) {
  const steps = Math.max(4, Math.round(n.len / 7));
  const pts: Array<{ x: number; y: number; w: number; a: number }> = [];
  let { x, y, a } = n;
  // One sustained curve plus a little wander: a limb that only wanders
  // looks palsied, and one that only curves looks like a logo.
  const sweep = (r() - 0.5) * 0.5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Taper is not linear. Wood holds its thickness and then gives it up
    // near the tip, so the fall is biased late.
    const w = n.w * (1 - 0.86 * Math.pow(t, 1.45)) + 0.22;
    pts.push({ x, y, w, a });
    const step = n.len / steps;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    a += sweep / steps + (r() - 0.5) * 0.09;
    // Gravity. Thin wood droops; a bough barely notices.
    a += (0.065 / (1 + n.w * 1.6)) * (1 - t * 0.4);
  }
  return pts;
}

/** Skins a centreline into a closed, tapering outline. */
function skin(pts: Array<{ x: number; y: number; w: number; a: number }>): string {
  const left: string[] = [];
  const right: string[] = [];
  for (const p of pts) {
    const nx = Math.cos(p.a + Math.PI / 2) * p.w;
    const ny = Math.sin(p.a + Math.PI / 2) * p.w;
    left.push(`${(p.x + nx).toFixed(2)} ${(p.y + ny).toFixed(2)}`);
    right.push(`${(p.x - nx).toFixed(2)} ${(p.y - ny).toFixed(2)}`);
  }
  right.reverse();
  return `M${left.join(" L")} L${right.join(" L")} Z`;
}

/** The lit edge, along the top only — one light source, from above left. */
function litEdge(pts: Array<{ x: number; y: number; w: number; a: number }>): string {
  const top: string[] = [];
  for (const p of pts) {
    const nx = Math.cos(p.a - Math.PI / 2) * (p.w * 0.62);
    const ny = Math.sin(p.a - Math.PI / 2) * (p.w * 0.62);
    top.push(`${(p.x + nx).toFixed(2)} ${(p.y + ny).toFixed(2)}`);
  }
  return `M${top.join(" L")}`;
}

export function growBranch(seed: number, opts?: { length?: number; width?: number }): Growth {
  const r = rng(seed);
  const limbs: Limb[] = [];
  const flowers: Flower[] = [];

  const queue: Node[] = [
    {
      x: -10,
      y: 4,
      a: 0.42,
      w: opts?.width ?? 4.6,
      len: opts?.length ?? 86,
      order: 0,
    },
  ];

  while (queue.length) {
    const n = queue.shift();
    if (!n) break;
    const pts = walk(n, r);
    limbs.push({
      d: skin(pts),
      order: n.order,
      highlight: n.order <= 1 ? litEdge(pts) : null,
    });

    // Children. A branch forks where it has enough wood left to fork, and
    // the two sides never leave at the same angle — that symmetry is the
    // thing that makes procedural trees look procedural.
    if (n.order >= 3 || n.w < 0.9) {
      // A tip: hang a cluster of blossom on it.
      cluster(pts[pts.length - 1], r, flowers, 1);
      continue;
    }

    const forks = n.order === 0 ? 3 : r() < 0.55 ? 2 : 1;
    for (let i = 0; i < forks; i++) {
      // Where along the parent it leaves. Never at the very base.
      const at = 0.3 + r() * 0.62;
      const p = pts[Math.min(pts.length - 1, Math.round(at * (pts.length - 1)))];
      const side = r() < 0.5 ? -1 : 1;
      queue.push({
        x: p.x,
        y: p.y,
        a: p.a + side * (0.42 + r() * 0.52),
        w: p.w * (0.52 + r() * 0.2),
        len: n.len * (0.46 + r() * 0.26),
        order: n.order + 1,
      });
      // Blossom also breaks straight out of the older wood, which is how a
      // cherry actually flowers — not only at the ends.
      if (n.order <= 1 && r() < 0.6) cluster(p, r, flowers, 0.7);
    }
  }

  return { limbs, flowers };
}

/**
 * A few flowers on one short stalk, which is how they come.
 *
 * Scattering single blossoms over a branch is the other tell of a drawn
 * one. Cherry blossom arrives in bunches of three to five from a single
 * node, at slightly different stages, some still closed.
 */
function cluster(
  at: { x: number; y: number; a: number },
  r: () => number,
  out: Flower[],
  scale: number,
) {
  const count = 2 + Math.floor(r() * 3);
  for (let i = 0; i < count; i++) {
    const a = at.a + (r() - 0.5) * 2.4;
    const d = (3 + r() * 9) * scale;
    const x = at.x + Math.cos(a) * d;
    const y = at.y + Math.sin(a) * d;
    // Most open, a couple still tight. The buds do a lot of work.
    const open = r() < 0.26 ? 0.18 + r() * 0.22 : 0.74 + r() * 0.26;
    out.push({
      x,
      y,
      r: (4.4 + r() * 2.8) * scale,
      rot: r() * Math.PI * 2,
      tone: Math.floor(r() * 3),
      open,
      front: r() < 0.62,
      stalk: `M${at.x.toFixed(1)} ${at.y.toFixed(1)} Q${(at.x + Math.cos(a) * d * 0.5).toFixed(1)} ${(
        at.y +
        Math.sin(a) * d * 0.5 -
        1.6
      ).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`,
    });
  }
}
