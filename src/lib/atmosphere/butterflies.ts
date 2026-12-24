import * as THREE from "three";

/**
 * Two to four butterflies, and nothing else in the scene.
 *
 * This is the one thing on the page that genuinely wants 3D, and the reason
 * is the beat: a wing reads as alive because of how it catches light while
 * it turns, and because it *bends* while it turns. A rigid plate hinged at
 * the body looks like a hinge. So four things are modelled here that a flat
 * sprite cannot do:
 *
 *   - fore- and hind-wings, separate, with the hind-wing a beat behind;
 *   - a membrane that flexes, the tip trailing the stroke, with the surface
 *     normal recomputed from the bend so the shading follows it;
 *   - venation and a dark margin with pale lunules, keyed off each vertex's
 *     own distance to the wing outline;
 *   - antennae, which are most of what the eye uses to say "insect".
 *
 * The scene stays almost empty: no ground, no sky, no shadows, a transparent
 * clear colour. All of it costs a few hundred triangles.
 */

export interface Butterfly {
  group: THREE.Group;
  /** Fore and hind, left and right. */
  wings: THREE.Mesh[];
  materials: THREE.ShaderMaterial[];
  path: { ax: number; bx: number; ay: number; by: number; az: number; bz: number };
  /** How much of the path's width to use, for the viewport it is flying in. */
  spread: number;
  speed: number;
  phase: number;
  beat: number;
}

/**
 * A wing outline.
 *
 * The fore-wing is the long one with the pointed apex and a scalloped
 * trailing edge; the hind-wing is shorter, rounder, and dips into a small
 * lobe at the back. Getting these two silhouettes right is worth more than
 * any amount of shader.
 */
function wingShape(fore: boolean): THREE.Shape {
  const s = new THREE.Shape();
  if (fore) {
    s.moveTo(0.02, 0.0);
    // Leading edge, out to the apex.
    s.bezierCurveTo(0.3, 0.12, 0.64, 0.2, 0.92, 0.26);
    // The apex itself: pointed, slightly hooked.
    s.bezierCurveTo(0.99, 0.22, 1.0, 0.13, 0.94, 0.06);
    // Outer margin, gently scalloped coming back in.
    s.bezierCurveTo(0.82, -0.06, 0.66, -0.16, 0.46, -0.22);
    s.bezierCurveTo(0.3, -0.26, 0.14, -0.22, 0.02, -0.1);
    s.bezierCurveTo(0.0, -0.06, 0.0, -0.02, 0.02, 0.0);
  } else {
    s.moveTo(0.02, 0.02);
    s.bezierCurveTo(0.22, 0.04, 0.44, 0.0, 0.58, -0.1);
    s.bezierCurveTo(0.7, -0.19, 0.72, -0.32, 0.62, -0.42);
    // The little lobe at the inner trailing corner.
    s.bezierCurveTo(0.56, -0.48, 0.46, -0.5, 0.4, -0.44);
    s.bezierCurveTo(0.36, -0.5, 0.26, -0.52, 0.18, -0.46);
    s.bezierCurveTo(0.08, -0.38, 0.0, -0.2, 0.02, 0.02);
  }
  return s;
}

/**
 * Builds the mesh and tags every vertex with how far it is from the outline.
 *
 * That one number is what lets the fragment shader lay a dark margin exactly
 * along the wing's edge and put the lunules inside it. Approximating it from
 * the bounding box — which is what a plain UV gives you — puts the margin in
 * the wrong place on every curved edge, which is all of them.
 */
function wingGeometry(fore: boolean): THREE.BufferGeometry {
  const shape = wingShape(fore);
  /*
    Subdivided, and that is not a detail.

    A ShapeGeometry triangulates the outline and nothing else: every vertex
    it makes lies *on* the boundary. So the per-vertex distance to the
    boundary came out zero for all of them, the normalisation divided one
    near-zero by another, and the alpha below — which fades the wing in
    from its own rim — evaluated to zero across the whole surface. The
    wings were not faint or badly shaded. They were never drawn, and every
    butterfly on the page was a body and two antennae.

    Splitting each triangle at its edge midpoints three times puts real
    vertices in the interior, which is where a distance to the edge means
    anything at all.
  */
  /*
    Eight steps to a curve is finer than a wing forty pixels across can show.
    The distance is to the outline's segments rather than its points, which is
    both exact and far less to do: this used to be thirty million comparisons
    in one breath, and it held a phone still for seconds just as the portrait
    appeared.
  */
  const geometry = subdivide(new THREE.ShapeGeometry(shape, 8).toNonIndexed(), 3);
  const rim = shape.getPoints(8);

  const pos = geometry.attributes.position;
  const edge = new Float32Array(pos.count);
  let far = 0.0001;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let best = Infinity;
    for (let k = 0; k < rim.length; k++) {
      const a = rim[k];
      const b = rim[(k + 1) % rim.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const span = ex * ex + ey * ey;
      const along = span ? Math.min(1, Math.max(0, ((x - a.x) * ex + (y - a.y) * ey) / span)) : 0;
      const dx = a.x + ex * along - x;
      const dy = a.y + ey * along - y;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    edge[i] = Math.sqrt(best);
    if (edge[i] > far) far = edge[i];
  }
  for (let i = 0; i < pos.count; i++) edge[i] /= far;
  geometry.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
  return geometry;
}

/** Splits every triangle into four at its edge midpoints, `levels` times. */
function subdivide(geometry: THREE.BufferGeometry, levels: number): THREE.BufferGeometry {
  let src = geometry.attributes.position.array as Float32Array;
  for (let pass = 0; pass < levels; pass++) {
    const out = new Float32Array(src.length * 4);
    let w = 0;
    const put = (i: number) => {
      out[w++] = src[i];
      out[w++] = src[i + 1];
      out[w++] = src[i + 2];
    };
    const mid = (i: number, j: number) => {
      out[w++] = (src[i] + src[j]) / 2;
      out[w++] = (src[i + 1] + src[j + 1]) / 2;
      out[w++] = (src[i + 2] + src[j + 2]) / 2;
    };
    for (let t = 0; t < src.length; t += 9) {
      const a = t;
      const b = t + 3;
      const c = t + 6;
      put(a); mid(a, b); mid(a, c);
      mid(a, b); put(b); mid(b, c);
      mid(a, c); mid(b, c); put(c);
      mid(a, b); mid(b, c); mid(a, c);
    }
    src = out;
  }
  const next = new THREE.BufferGeometry();
  next.setAttribute("position", new THREE.BufferAttribute(src, 3));
  next.computeVertexNormals();
  return next;
}

const VERTEX = /* glsl */ `
  attribute float aEdge;
  uniform float uFlap;   // where in the stroke, -1..1
  uniform float uSpan;   // how far out the wing reaches
  varying vec2 vPos;
  varying float vEdge;
  varying vec3 vNormal;
  varying float vFade;

  void main() {
    vPos = position.xy;
    vEdge = aEdge;

    // The membrane flexes. The tip trails the stroke, and it trails it as
    // the square of the distance from the hinge, which is roughly how a
    // thin sheet loaded at one end actually bends.
    float span = clamp(position.x / uSpan, 0.0, 1.0);
    float bend = -uFlap * span * span * 0.34;
    vec3 p = vec3(position.x, position.y, position.z + bend);

    // Recomputing the normal from the bend is the point of bending at all:
    // without it the wing changes shape and the light ignores it.
    float slope = -uFlap * 2.0 * span / uSpan * 0.34;
    vec3 n = normalize(vec3(-slope, 0.0, 1.0));
    vNormal = normalize(normalMatrix * n);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vFade = smoothstep(18.0, 9.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uInner;
  uniform vec3 uOuter;
  uniform vec3 uEdge;
  uniform float uIn;
  uniform float uVeins;
  varying vec2 vPos;
  varying float vEdge;
  varying vec3 vNormal;
  varying float vFade;

  void main() {
    float r = length(vPos);
    float a = atan(vPos.y, vPos.x);

    // Base: pale at the body, taking its colour towards the outside.
    vec3 col = mix(uInner, uOuter, smoothstep(0.04, 0.7, r));

    // The dark margin, laid along the true outline, with the pale crescents
    // that nearly every blossom-coloured butterfly carries inside it.
    float margin = 1.0 - smoothstep(0.0, 0.095, vEdge);
    col = mix(col, uEdge, margin * 0.72);
    float lunule = smoothstep(0.55, 1.0, sin(a * 15.0) * 0.5 + 0.5);
    col = mix(col, uInner, lunule * margin * smoothstep(0.02, 0.1, vEdge) * 0.75);

    // Veins radiate from the hinge. Scaling the angular distance by the
    // radius keeps them an even width instead of fanning open.
    float k = a * uVeins / 3.14159265;
    float d = abs(fract(k) - 0.5) / uVeins * 3.14159265 * r;
    float vein = 1.0 - smoothstep(0.002, 0.011, d);
    col = mix(col, uEdge, vein * 0.42 * smoothstep(0.03, 0.2, vEdge));

    // Translucency: a wing is a membrane, so it flares as it comes flat to
    // the light and goes dark as it closes. That is the beat, seen.
    vec3 light = normalize(vec3(-0.35, 0.86, 0.38));
    float face = abs(dot(normalize(vNormal), light));
    col *= 0.52 + 0.78 * face;
    col += uInner * pow(face, 8.0) * 0.45;

    // The very rim is thin enough to be nearly transparent.
    // Opaque enough to read at the size it is actually drawn — about
    // twenty pixels. The first pass was tuned at development scale and
    // disappeared at the real one.
    float alpha = uIn * (0.74 + vFade * 0.2) * smoothstep(0.0, 0.016, vEdge);
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Blush, cream and a soft sage rim: the palette, on a wing. */
/*
  Wings that can be seen against this sky.

  The first set was cream and pale mint — which is the page's own palette,
  and that was the mistake: pale on pale leaves nothing but the dark rim
  and the antennae, so what flew past was a thin dark skeleton. A real
  butterfly against bright sky is the darker thing. These keep the palette
  but take it several steps down in value, so the wing itself carries the
  shape and the rim is only an edge.
*/
const WINGS = [
  { inner: 0xfbdcc8, outer: 0xd3907c, edge: 0x6d4a3e },
  { inner: 0xdceaef, outer: 0x87aec0, edge: 0x4a606b },
  { inner: 0xfbe0d2, outer: 0xca8f96, edge: 0x6a4850 },
];

/** A tapered insect body: head, thorax, then a long abdomen. */
function bodyGeometry(): THREE.LatheGeometry {
  const profile: THREE.Vector2[] = [];
  // Wingspan is roughly four times body length on a real one. The first
  // body was half the wing and read as the whole insect.
  const pts: Array<[number, number]> = [
    [0.0, 0.13],
    [0.026, 0.11],
    [0.034, 0.078],
    [0.042, 0.026],
    [0.039, -0.02],
    [0.03, -0.078],
    [0.02, -0.13],
    [0.011, -0.17],
    [0.0, -0.19],
  ];
  for (const [x, y] of pts) profile.push(new THREE.Vector2(Math.max(x, 0.001), y));
  return new THREE.LatheGeometry(profile, 9);
}

/** One antenna: a thin arc with a club on the end. */
function antenna(side: number, colour: THREE.Color): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.04, 0.062, 0.006),
    new THREE.Vector3(side * 0.085, 0.118, 0.012),
    new THREE.Vector3(side * 0.125, 0.156, 0.012),
  ]);
  const mat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0 });
  const shaft = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.004, 4, false), mat);
  const club = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), mat);
  club.position.set(side * 0.125, 0.156, 0.012);
  g.add(shaft, club);
  return g;
}

export function makeButterflies(count: number): {
  group: THREE.Group;
  flock: Butterfly[];
  setOpacity(value: number): void;
  dispose(): void;
} {
  const group = new THREE.Group();
  const flock: Butterfly[] = [];
  const allMaterials: THREE.ShaderMaterial[] = [];
  const basics: THREE.MeshBasicMaterial[] = [];

  const foreGeo = wingGeometry(true);
  const hindGeo = wingGeometry(false);
  const bodyGeo = bodyGeometry();
  const geometries = [foreGeo, hindGeo, bodyGeo];

  for (let i = 0; i < count; i++) {
    const tone = WINGS[i % WINGS.length];
    const bug = new THREE.Group();
    const mine: THREE.ShaderMaterial[] = [];
    const wings: THREE.Mesh[] = [];

    // Each butterfly gets its own materials, because uFlap is its own: a
    // flock beating in lockstep is the one thing worse than not beating.
    const make = (fore: boolean) =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uInner: { value: new THREE.Color(tone.inner) },
          uOuter: { value: new THREE.Color(tone.outer) },
          uEdge: { value: new THREE.Color(tone.edge) },
          uIn: { value: 0 },
          uFlap: { value: 0 },
          uSpan: { value: fore ? 1.0 : 0.72 },
          uVeins: { value: fore ? 7.0 : 6.0 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
      });

    const rig = new THREE.Group();
    for (const fore of [true, false]) {
      const geo = fore ? foreGeo : hindGeo;
      const mat = make(fore);
      mine.push(mat);
      allMaterials.push(mat);
      const right = new THREE.Mesh(geo, mat);
      const left = new THREE.Mesh(geo, mat);
      left.scale.x = -1;
      // The hind-wing sits under the fore-wing and a touch further back.
      const drop = fore ? 0 : -0.12;
      right.position.set(0.02, drop, fore ? 0.004 : -0.004);
      left.position.set(-0.02, drop, fore ? 0.004 : -0.004);
      rig.add(right, left);
      wings.push(right, left);
    }

    const bodyColour = new THREE.Color(tone.edge);
    const bodyMat = new THREE.MeshBasicMaterial({
      color: bodyColour,
      transparent: true,
      opacity: 0,
    });
    basics.push(bodyMat);
    const body = new THREE.Mesh(bodyGeo, bodyMat);

    const head = new THREE.Group();
    const aL = antenna(-1, bodyColour);
    const aR = antenna(1, bodyColour);
    for (const a of [aL, aR]) {
      a.position.y = 0.17;
      for (const child of a.children) {
        basics.push((child as THREE.Mesh).material as THREE.MeshBasicMaterial);
      }
    }
    head.add(aL, aR);

    /*
      The wing outlines are drawn in XY, but lookAt points the body down +Z,
      so a wing left as drawn stands across the flight path like a shield —
      edge-on to anyone watching, and invisible. Laying the whole insect into
      the XZ plane puts the wings where wings go, and has the happy side
      effect that each mesh's own Y axis becomes the body axis, so the beat
      below is a plain rotation.y about the right hinge.
    */
    rig.rotation.x = Math.PI / 2;
    body.rotation.x = Math.PI / 2;
    head.rotation.x = Math.PI / 2;

    bug.add(rig, body, head);
    /*
      Small. Every earlier number here was guesswork against butterflies
      that were not being drawn, so the size was tuned to bodies alone and
      came out five times too large the moment the wings appeared. At this
      scale the span is roughly a thumbnail on a desktop screen: present,
      and nowhere near able to compete with the envelope.
    */
    bug.scale.setScalar(0.52 + (i % 3) * 0.11);
    group.add(bug);

    flock.push({
      group: bug,
      wings,
      materials: mine,
      // Kept inside the frame and in the upper band of it, where there is
      // air rather than interface. A butterfly wandering across the copy is
      // the first thing that would make this feel like a screensaver.
      path: {
        ax: 4.0 + i * 0.85,
        bx: 0.21 + i * 0.045,
        ay: 1.3 + (i % 2) * 0.6,
        by: 0.33 + i * 0.07,
        az: 2.4 + (i % 3) * 1.3,
        bz: 0.17 + i * 0.038,
      },
      spread: 1,
      speed: 0.62 + (i % 3) * 0.14,
      phase: i * 2.4,
      // Slow enough that a wing is legibly open for most of the cycle.
      beat: 4.4 + (i % 3) * 0.7,
    });
  }

  return {
    group,
    flock,
    setOpacity(value) {
      for (const m of allMaterials) m.uniforms.uIn.value = value;
      for (const m of basics) m.opacity = value * 0.92;
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of allMaterials) m.dispose();
      for (const m of basics) m.dispose();
    },
  };
}

/**
 * Moves one butterfly to where it should be at time t.
 *
 * Faced the way it is going, banked into its turns, and beating faster when
 * it climbs — all from the same path derivative, which is cheaper and
 * steadier than giving it a state machine.
 */
/* Scratch, so the flight loop allocates nothing per frame. */
const _toCam = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();

/**
 * Narrows the flock's wandering to fit the window.
 *
 * The paths were laid out for a wide screen. On a phone the camera's
 * horizontal field is about a third as wide, so butterflies written to
 * roam five units either side spend almost all their time outside the
 * frame — which is why a phone appeared to have none at all.
 */
export function fitFlock(flock: Butterfly[], aspect: number) {
  const spread = Math.max(0.26, Math.min(1, aspect / 1.6));
  for (const b of flock) b.spread = spread;
}

export function flyButterfly(b: Butterfly, t: number, cam?: THREE.Vector3) {
  const { path: p } = b;
  /*
    It does not travel at one speed. Warping time along the path — slow,
    then a hurry, then slow again — gives the hovers and the sudden darts
    without any state to keep, and without the two ever falling out of step
    with the wings, because both are read off the same clock.
  */
  const u = (t + Math.sin(t * 0.23 + b.phase) * 1.15) * b.speed + b.phase;

  const at = (s: number) => ({
    x: (Math.sin(s * p.bx) * p.ax + Math.sin(s * p.bx * 2.3 + 1.1) * 0.9) * b.spread,
    y: 2.9 + Math.sin(s * p.by) * p.ay + Math.sin(s * p.by * 1.7) * 0.4,
    z: Math.cos(s * p.bz) * p.az - 7.5,
  });

  const now = at(u);
  const soon = at(u + 0.08);

  b.group.position.set(now.x, now.y, now.z);
  b.group.lookAt(soon.x, soon.y, soon.z);

  // Banking: it leans into the turn, the way anything flying has to.
  const turn = Math.sin(u * p.bx * 2.3 + 1.1);

  /*
    Then it is rolled towards the viewer, and this is the whole reason the
    butterflies were legible as sticks rather than as butterflies.

    After `lookAt`, the wing plane contains the direction of travel. A plane
    that contains a horizontal line, seen from a camera roughly level with
    it, is edge-on — and no amount of flapping fixes that, because the flap
    turns the wings about the body, which lies in that same plane. So one
    flying across the view presented its profile the entire time: two dark
    slivers.

    Rolling about the forward axis does not change where it is going or how
    it beats. It only decides which way up it is while it gets there, and
    there is a roll for which the wing faces the camera. Finding it is the
    angle from the current wing normal to the part of the camera direction
    that is square to the flight path. Most of that roll is applied, not
    all: holding it exactly would read as a cardboard cut-out turned to
    face you, which is the other failure.
  */
  let face = 0;
  if (cam) {
    _toCam.copy(cam).sub(b.group.position).normalize();
    _fwd.set(0, 0, 1).applyQuaternion(b.group.quaternion);
    _toCam.addScaledVector(_fwd, -_toCam.dot(_fwd));
    /*
      How much of the camera direction is square to the flight path. Near
      one when it crosses the view, near zero when it comes at you — and
      when it comes at you the wings already face you, so no roll is
      wanted and the angle below would be ill-conditioned anyway.
    */
    const square = _toCam.length();
    _toCam.divideScalar(square || 1);
    _up.set(0, 1, 0).applyQuaternion(b.group.quaternion);
    _right.set(1, 0, 0).applyQuaternion(b.group.quaternion);
    const full = Math.atan2(-_toCam.dot(_right), _toCam.dot(_up));
    /*
      Only part of the way. Rolling the whole way does put the wing face
      square to the camera, but a butterfly crossing the view then flies
      permanently on its side, span straight up and down — which projects
      to a tall narrow blade and reads as a drifting leaf. Just over half
      is the compromise: enough wing area to see the shape and the beat,
      not so much that it stops looking like level flight.
    */
    face = full * 0.58 * square;
  }
  b.group.rotateZ(face - turn * 0.4);

  /*
    The stroke is not a sine. A butterfly snaps the downstroke and dawdles
    on the recovery, so raising the swing to a power — more of the cycle
    spent near the top — is closer than an even swing, and it is what makes
    the beat read as effort rather than as a metronome.
  */
  /*
    Most of the beat is spent spread, not clapped.

    The first version had this backwards — it held the wings up together
    for most of the cycle, and two wings edge-on and touching project to a
    single leaf shape, which is what they looked like. A butterfly in
    forward flight holds the wings out and snaps them up briefly; keeping
    the cycle near the bottom means the wing is showing its face almost all
    the time, and the clap is the event.
  */
  const swing = Math.sin(t * b.beat + b.phase);
  const open = Math.pow(swing * 0.5 + 0.5, 1.9);
  // A shallow dihedral at the bottom of the stroke, and seventy-five
  // degrees at the top: the full travel, now that the roll above keeps
  // the spread wing facing the viewer rather than edge-on to them.
  const angle = 0.1 + open * 1.3;
  // Rate of change of the stroke, which is what bends the membrane.
  const rate = Math.cos(t * b.beat + b.phase);

  for (let i = 0; i < b.wings.length; i++) {
    // wings[0..1] fore right/left, wings[2..3] hind right/left.
    const fore = i < 2;
    const right = i % 2 === 0;
    // The hind-wing lags the fore-wing by a few hundredths of a beat, which
    // is the difference between an insect and a pair of shutters.
    const lag = fore ? 0 : 0.42;
    const sw = Math.sin(t * b.beat + b.phase - lag);
    const op = Math.pow(sw * 0.5 + 0.5, 1.9);
    const a = fore ? angle : 0.04 + op * 1.1;
    b.wings[i].rotation.y = right ? a : -a;
  }
  for (const m of b.materials) m.uniforms.uFlap.value = rate;
}
