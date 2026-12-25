#version 300 es
// LOVIQUE's twelve song covers, modelled here in clay: eleven songs, and one
// for a song from somebody's own device. Every shape is worked out from its
// name and mood. Nothing is copied, traced, photographed or generated.
precision highp float;
uniform vec2 size, shift;
uniform vec3 ink[6];   // ground, dish, and four clays
out vec4 color;

#define PI 3.14159265
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

/* flat shapes */
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
float heart(vec2 p) {                      // the point is at the origin, and it is one tall
  p.x = abs(p.x);
  if (p.y + p.x > 1.) return length(p - vec2(.25, .75)) - .35355;
  return sqrt(min(dot(p - vec2(0, 1), p - vec2(0, 1)), dot(p - .5 * max(p.x + p.y, 0.), p - .5 * max(p.x + p.y, 0.)))) * sign(p.x - p.y);
}
float moon(vec2 p, float d, float ra, float rb) {
  p.y = abs(p.y);
  float a = (ra * ra - rb * rb + d * d) / (2. * d), b = sqrt(max(ra * ra - a * a, 0.));
  if (d * (p.x * b - p.y * a) > d * d * max(b - p.y, 0.)) return length(p - vec2(a, b));
  return max(length(p) - ra, -(length(p - vec2(d, 0)) - rb));
}
float leaf(vec2 p, float l, float w) {     // from the origin upwards, l long and w to a side
  p.y -= l * .5; p = abs(p);
  float h = l * .5, r = (h * h + w * w) / (2. * w), d = r - w;
  return (p.y - h) * d > p.x * h ? length(p - vec2(0, h)) : length(p + vec2(d, 0)) - r;
}
float drop(vec2 p, float r) {              // hangs from a point
  p.x = abs(p.x);
  float k = clamp(p.y / (r * 2.6), 0., 1.);
  return length(p - vec2(0, k * r * 2.6)) - r * (1. - k) * (1. - .32 * k);
}
float star(vec2 p, float r, float in_) {
  float a = mod(atan(p.x, p.y), 2. * PI / 5.) - PI / 5.;
  p = length(p) * vec2(cos(a), abs(sin(a)));
  p -= r * vec2(cos(PI / 5.), sin(PI / 5.));
  vec2 e = r * vec2(cos(PI / 5.), sin(PI / 5.)) - r * in_ * vec2(1, 0);
  vec2 n = normalize(vec2(e.y, -e.x));
  p += e * clamp(-dot(p, e) / dot(e, e), 0., 1.);
  return length(p) * sign(dot(p, vec2(-n.x, -n.y)) < 0. ? 1. : -1.);
}

/* a flat shape made into a cushion: h thick from the middle, r round at the edge */
float puff(float d, float z, float h, float r) { vec2 w = vec2(d + r, abs(z) - h + r); return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - r; }
float ball(vec3 p, vec3 r) { float k = length(p / r); return k * (k - 1.) / length(p / (r * r)); }
float cap(vec3 p, vec3 a, vec3 b, float r) { vec3 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)) - r; }
float ring(vec3 p, float R, float r) { return length(vec2(length(p.xy) - R, p.z)) - r; }

vec2 pick(vec2 a, vec2 b) { return a.x < b.x ? a : b; }

/* --- the scenes. x is how far, y is which clay ------------------------------- */

vec2 dilruba(vec3 p) {                     // she who holds the heart: a heart with a keyhole, and its key
  p.xy = (p.xy - vec2(-.02, -.05)) * 1.24;
  vec3 q = p - vec3(-.06, .05, .16); q.xy *= rot(.1);
  float h = puff(heart((q.xy + vec2(0, .56)) / 1.06) * 1.06, q.z, .17, .165);
  float hole = min(length(q.xy - vec2(0, .1)) - .085, max(seg(q.xy, vec2(0, .06), vec2(0, -.16)) - .035 - .05 * smoothstep(.05, -.16, q.y), -q.y - .18));
  h = smax(h, -puff(hole, q.z - .2, .12, .02), .03);
  float sh = ring(q - vec3(0, .56, -.03), .2, .042);
  vec3 k = p - vec3(.5, -.36, .1); k.xy *= rot(-.62);
  float key = ring(k - vec3(0, .17, 0), .105, .036);
  key = smin(key, cap(k, vec3(0, .05, 0), vec3(0, -.32, 0), .034), .03);
  key = smin(key, cap(k, vec3(0, -.3, 0), vec3(.1, -.3, 0), .03), .02);
  key = smin(key, cap(k, vec3(0, -.2, 0), vec3(.075, -.2, 0), .028), .02);
  return pick(pick(vec2(h, 2), vec2(sh, 3)), vec2(key, 3)) * vec2(.8, 1);
}
vec2 barsaat(vec3 p) {                     // rain: one cloud, and what it has been holding
  vec3 c = p - vec3(0, .27, .17);
  float d = ball(c - vec3(-.02, .13, .02), vec3(.29, .28, .19));
  d = smin(d, ball(c - vec3(-.31, .0, 0), vec3(.21, .2, .15)), .1);
  d = smin(d, ball(c - vec3(.29, .02, .01), vec3(.24, .22, .17)), .1);
  d = smin(d, puff(box(c.xy - vec2(-.01, -.11), vec2(.47, .1), .1), c.z, .13, .1), .1);
  vec2 r = vec2(d, 2);
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    vec2 at = vec2(-.42 + f * .168, -.24 - .15 * mod(f * 1.7 + .4, 1.9));
    float s = .045 + .014 * mod(f, 2.);
    vec3 q = p - vec3(at, .1);
    r = pick(r, vec2(puff(drop(q.xy, s), q.z, s, s * .95), i == 3 ? 4. : 3.));
  }
  vec2 w = p.xy - vec2(.0, -.69); w.y *= 2.3;
  for (int i = 0; i < 3; i++) r = pick(r, vec2(length(vec2(abs(length(w) - .12 - .13 * float(i)) / 1.5, p.z - .01)) - .013, 5));
  return r;
}
vec2 alfaaz(vec3 p) {                      // words: a feather, and the line it has just written
  vec3 q = p - vec3(.1, .1, .15); q.xy *= rot(-.55); q.x += .12 * q.y * q.y - .02;
  float blade = leaf(q.xy - vec2(0, -.42), 1.06, .2);
  float side = abs(q.x), barb = q.y - side * 1.25;
  blade += .011 * sin(barb * 46.) * smoothstep(.0, .12, side);
  for (int i = 0; i < 3; i++) { float s = i == 1 ? -1. : 1.; vec2 c = vec2(s * .16, -.16 + .27 * float(i)); vec2 e = q.xy - c; e *= rot(s * .72); blade = smax(blade, -(box(e, vec2(.13, .011), .01)), .02); }
  float f = puff(blade, q.z - .05 * cos(q.y * 2.) + .32 * side * side, .045, .04) * .8;
  float stem = cap(q, vec3(0, .5, .05), vec3(0, -.72, -.05), .02);
  // One line without lifting the pen, and what it was going to say in the middle of it.
  vec2 l = p.xy - vec2(-.16, -.6);
  float line = abs(heart(l / .3) * .3);
  float to = l.x < 0. ? .36 : .4, x = clamp(abs(l.x), 0., to);
  float wave = .035 * sin(x * 17.) * smoothstep(0., .1, x);
  line = min(line, length(vec2(abs(l.x) - x, (l.y - wave) * .82)));
  return pick(pick(vec2(f, 2), vec2(stem, 3)), vec2(length(vec2(line, p.z - .015)) - .02, 4));
}
vec2 arz(vec3 p) {                         // "I would say something": an open book of verse
  vec3 q = p - vec3(0, -.06, .02); q.xy *= rot(.07);
  float x = abs(q.x), lift = .2 * sqrt(max(x, .0) / .6) * smoothstep(.78, .1, x) + .05;
  float cover = puff(box(q.xy, vec2(.68, .45), .06), q.z - .03, .035, .03);
  float page = max(puff(box(q.xy - vec2(sign(q.x) * .315, .0), vec2(.305, .4), .035), q.z, .35, .03), q.z - lift - .06) * .72;
  vec2 r = pick(vec2(cover, 3), vec2(page, 2));
  float words = 9.;
  for (int i = 0; i < 4; i++) { float y = .2 - .13 * float(i); words = min(words, seg(vec2(x, q.y), vec2(.13, y), vec2(i == 3 ? .3 : .49, y)) - .012); }
  if (q.x < 0.) r = pick(r, vec2(max(words, abs(q.z - lift - .06) - .012) * .72, 5));
  vec3 h = q - vec3(.33, -.17, lift + .08);
  r = pick(r, vec2(puff(heart(h.xy / .34) * .34, h.z, .05, .048) * .8, 4));
  vec3 b = q - vec3(.02 + .03 * sin(q.y * 7.), 0, .12);
  r = pick(r, vec2(puff(box(b.xy - vec2(0, -.24), vec2(.034, .38), .01), b.z + .02, .018, .01) * .8, 4));
  return r;
}
float bird(vec3 p) {                       // looking to the right
  float d = ball(p, vec3(.2, .165, .13));
  d = smin(d, ball(p - vec3(.15, .16, .02), vec3(.112, .108, .1)), .09);
  vec3 t = p - vec3(-.2, -.07, -.01); t.xy *= rot(-.62);
  d = smin(d, puff(box(t.xy - vec2(-.05, 0), vec2(.13, .05), .04), t.z, .035, .03), .08);
  return d;
}
vec2 bairan(vec3 p) {                      // the one who keeps you from sleeping: one branch, two birds, not speaking
  float b = cap(p, vec3(-.72, -.33, .06), vec3(-.1, -.27, .08), .04);
  b = smin(b, cap(p, vec3(-.1, -.27, .08), vec3(.72, -.36, .06), .034), .05);
  b = smin(b, cap(p, vec3(.3, -.3, .07), vec3(.52, -.52, .05), .022), .04);
  vec2 r = vec2(b, 3);
  vec3 u = p - vec3(.4, -.06, .16), v = p - vec3(-.4, -.04, .16); v.x = -v.x;
  float a = bird(u), c = bird(v);
  r = pick(r, pick(vec2(a, 2), vec2(c, 4)));
  for (int i = 0; i < 2; i++) {
    vec3 q = i == 0 ? u : v;
    vec3 w = q - vec3(-.05, .0, .1); w.xy *= rot(1.95);
    r = pick(r, vec2(puff(leaf(w.xy + vec2(0, .14), .32, .085), w.z, .035, .034), i == 0 ? 5. : 3.));
    vec3 k = q - vec3(.265, .15, .02);
    r = pick(r, vec2(max(length(k.yz) - .032 + k.x * .42, -k.x - .02) * .8, 5));
    r = pick(r, vec2(length(q - vec3(.175, .185, .108)) - .017, 0));
  }
  for (int i = 0; i < 3; i++) { vec3 l = p - vec3(i == 0 ? vec2(.6, -.6) : i == 1 ? vec2(-.55, -.42) : vec2(-.02, .42), .06); l.xy *= rot(i == 0 ? -2.3 : i == 1 ? 2.6 : .9); r = pick(r, vec2(puff(leaf(l.xy, .19, .055), l.z, .025, .022), i == 2 ? 4. : 5.)); }
  return r;
}
float shore(vec2 p, float r, float n) { float a = atan(p.y, p.x); return (length(p) - r - .035 * sin(a * 3. + n * 1.3) - .022 * sin(a * 5. - n * 2.1)) * .9; }
vec2 gehra(vec3 p) {                       // it has grown deep: down and down, and there it is
  vec2 r = vec2(9, 2);
  for (int i = 0; i < 5; i++) {
    float f = float(i), hole = shore(p.xy, .68 - .115 * f, f);
    float sheet = puff(max(-hole, length(p.xy) - .87), p.z - .22 + .075 * f, .038, .03);
    r = pick(r, vec2(sheet, 2. + .5 * f));
  }
  vec3 h = p - vec3(0, -.005, .0);
  return pick(r, vec2(puff(heart((h.xy + vec2(0, .14)) / .27) * .27, h.z, .08, .07), 5));
}
vec2 khat(vec3 p) {                        // a letter
  vec3 q = p - vec3(0, -.01, .1); q.xy *= rot(-.1);
  vec2 half_ = vec2(.62, .42);
  float body = puff(box(q.xy, half_, .05), q.z, .075, .04);
  float x = abs(q.x);
  float fold = dot(vec2(x, q.y) - vec2(0, .0), normalize(vec2(-.42, .62) * vec2(1, 1)));
  body = smax(body, -(length(vec2(seg(vec2(x, q.y), vec2(.0, -.02), vec2(.6, -.4)), q.z - .08)) - .012), .012);
  float flap = smax(box(q.xy, half_, .05), -(q.y - .4 + (.62 - x) * .78) , .04);
  float f = puff(flap, q.z - .085, .03, .024);
  vec3 s = q - vec3(0, -.07, .135);
  float wax = puff(length(s.xy) - .155 - .012 * sin(atan(s.y, s.x) * 5. + 1.), s.z, .045, .042);
  wax = smax(wax, -puff(length(s.xy) - .115, s.z - .05, .018, .012), .02);
  vec2 r = pick(vec2(body, 2), vec2(f, 3));
  r = pick(r, vec2(wax, 4));
  r = pick(r, vec2(puff(heart((s.xy + vec2(0, .085)) / .165) * .165, s.z - .03, .03, .026), 4));
  vec3 l = q - vec3(0, .33, -.02);
  r = pick(r, vec2(puff(box(l.xy, vec2(.52, .3), .03), l.z, .03, .02), 5));
  return r;
}
vec2 jotum(vec3 p) {                       // if you were mine: two rings that cannot be taken apart
  p.xy -= vec2(.05, -.06);
  vec3 a = p - vec3(-.23, .04, .2), b = p - vec3(.24, -.05, .2);
  a.xz *= rot(.32); b.xz *= rot(-.32); a.yz *= rot(.2); b.yz *= rot(-.2);
  float A = length(vec2(length(a.xy) - .36, a.z) / vec2(1, 1.25)) - .062, B = length(vec2(length(b.xy) - .36, b.z) / vec2(1, 1.25)) - .062;
  vec2 r = pick(vec2(A * .8, 2), vec2(B * .8, 3));
  for (int i = 0; i < 5; i++) { vec3 q = p - vec3(-.38, .39, .27); q.xy *= rot(float(i) * PI * .4 + .2); r = pick(r, vec2(puff(leaf(q.xy - vec2(0, .015), .17, .062), q.z - .12 * q.y, .035, .032) * .9, 4)); }
  r = pick(r, vec2(length(p - vec3(-.38, .39, .315)) - .035, 5));
  for (int i = 0; i < 2; i++) { vec3 q = p - vec3(-.38, .39, .2); q.xy *= rot(i == 0 ? 1.75 : -.95); r = pick(r, vec2(puff(leaf(q.xy - vec2(0, .1), .22, .055), q.z, .025, .022), 5)); }
  return r;
}
vec2 guzarish(vec3 p) {                    // a plea: one small lamp, kept alight
  vec3 q = p - vec3(0, -.3, .16);
  float bowl = ball(q, vec3(.52, .3, .24));
  bowl = smax(bowl, q.y - .02 - .22 * q.x * q.x, .04);
  bowl = smax(bowl, -ball(q - vec3(0, .1, .03), vec3(.42, .12, .19)), .03);
  bowl = smin(bowl, cap(q, vec3(-.17, -.3, -.02), vec3(.17, -.3, -.02), .055), .07);
  vec2 r = vec2(bowl, 2);
  for (int i = -3; i <= 3; i++) r = pick(r, vec2(length(q - vec3(float(i) * .125, -.105 + .012 * float(i * i), .232 - .0105 * float(i * i))) - .026, 5));
  vec3 f = p - vec3(0, -.2, .18);
  f.x += .05 * sin(f.y * 5.) * smoothstep(0., .5, f.y);
  float fl = puff(drop(f.xy - vec2(0, .17), .165), f.z, .13, .125) * .85;
  float in_ = puff(drop(f.xy - vec2(0, .135), .085), f.z - .1, .06, .058) * .85;
  r = pick(r, pick(vec2(fl, 3), vec2(in_, 4)));
  for (int i = 0; i < 9; i++) { float a = PI * (.06 + .11 * float(i)); vec2 c = vec2(cos(a), sin(a)); vec2 o = p.xy - vec2(0, .02); r = pick(r, vec2(length(vec2(seg(o, c * .56, c * (.63 + .05 * mod(float(i), 2.))), p.z - .02)) - .022, 4)); }
  return r;
}
vec2 tumil(vec3 p) {                       // if I were to find you: the moon, and the one star it has room for
  vec3 q = p - vec3(-.06, .02, .15); q.xy *= rot(-.42);
  float m = puff(moon(q.xy, .25, .55, .44), q.z, .12, .1);
  vec2 r = vec2(m, 2);
  vec3 s = p - vec3(.2, .06, .18); s.xy *= rot(.2);
  r = pick(r, vec2(puff(star(s.xy, .27, .5) - .035, s.z, .09, .08) * .85, 3));
  for (int i = 0; i < 5; i++) { vec3 d = p - vec3(i == 0 ? vec2(.55, .45) : i == 1 ? vec2(-.02, .69) : i == 2 ? vec2(.62, -.22) : i == 3 ? vec2(.36, -.55) : vec2(-.66, .32), .03); r = pick(r, vec2(length(d) - (.032 + .011 * mod(float(i), 2.)), i == 1 || i == 3 ? 3. : 5.)); }
  vec3 c = p - vec3(-.27, -.52, .12);
  float cl = ball(c, vec3(.17, .125, .11));
  cl = smin(cl, ball(c - vec3(-.18, -.03, 0), vec3(.13, .09, .09)), .06); cl = smin(cl, ball(c - vec3(.18, -.035, 0), vec3(.14, .09, .09)), .06);
  return pick(r, vec2(cl, 4));
}
vec2 kalyani(vec3 p) {                     // a lotus opening
  vec2 r = vec2(9, 2);
  vec3 o = p - vec3(0, -.3, .1);
  for (int k = 0; k < 3; k++) {
    float layer = float(k);
    int n = k == 0 ? 7 : k == 1 ? 5 : 3;
    for (int i = 0; i < n; i++) {
      float a = (float(i) - float(n - 1) * .5) * (k == 0 ? .43 : k == 1 ? .4 : .42);
      vec3 q = o - vec3(0, .02 * layer, .03 + .085 * layer); q.xy *= rot(a);
      float l = (k == 0 ? .8 : k == 1 ? .74 : .62) - .07 * abs(a), w = .15 - .012 * layer;
      float d = leaf(q.xy, l, w);
      float bowl = .55 * q.x * q.x - .11 * q.y * q.y;
      r = pick(r, vec2(puff(d, q.z + bowl * 1.2 - .012 * float(i % 2), .04, .036) * .82, k == 0 ? 3. : k == 1 ? 2. : 4.));
    }
  }
  vec2 w = p.xy - vec2(0, -.42); 
  for (int i = 0; i < 2; i++) { vec3 q = p - vec3(i == 0 ? -.3 : .3, -.42, .07); q.y *= 1.9; r = pick(r, vec2(ball(q, vec3(.38, .2, .06)) * .6, 5)); }
  return r;
}
vec2 yours(vec3 p) {                       // a song of one's own: one blossom
  vec2 r = vec2(9, 2);
  for (int i = 0; i < 5; i++) {
    vec3 q = p - vec3(0, 0, .13); q.xy *= rot(float(i) * PI * .4);
    vec2 e = q.xy - vec2(0, .34); e.x = abs(e.x);
    float d = length(e * vec2(1., .86)) - .235; d = smax(d, -(length(e - vec2(0, .3)) - .1), .06);
    r = pick(r, vec2(puff(d, q.z - .16 * (q.y - .2) + .5 * q.x * q.x, .055, .052) * .8, i % 2 == 0 ? 2. : 3.));
  }
  r = pick(r, vec2(ball(p - vec3(0, 0, .17), vec3(.105, .105, .08)), 4));
  for (int i = 0; i < 10; i++) { float a = float(i) * PI * .2 + .2, l = .2 + .035 * float(i % 2); vec3 t = vec3(cos(a) * l, sin(a) * l, .25); r = pick(r, vec2(min(cap(p, vec3(0, 0, .17), t, .009), length(p - t) - .024), 4)); }
  return r;
}

vec2 map(vec3 p) {
  // A shallow dish, the same under all of them, and the shape of a record's label.
  float rim = length(p.xy) - .9;
  float ground = max(p.z, -(puff(rim, p.z - .02, .1, .07)));
  vec2 r = vec2(ground, rim < .0 ? 1. : 0.);
  if (length(p.xy) > 1.05) return r;
  vec2 s = SCENE(p);
  return pick(r, s);
}

vec3 clay(float m) { int i = int(floor(m + .001)); return mix(ink[i], ink[min(i + 1, 5)], fract(m + .001)); }
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x), mix(grain(i + vec2(0, 1)), grain(i + vec2(1, 1)), f.x), f.y); }

float shade(vec3 p, vec3 l) {
  float s = 1., t = .02;
  for (int i = 0; i < 40; i++) { float d = map(p + l * t).x; s = min(s, 5.5 * d / t + .05); t += clamp(d * .7, .012, .08); if (s < .02 || t > 1.4) break; }
  s = clamp(s, 0., 1.); return s * s * (3. - 2. * s);
}
float close_(vec3 p, vec3 n) { float o = 0., k = 1.; for (int i = 1; i <= 5; i++) { float h = .035 * float(i) * float(i) * .45 + .01; o += (h - map(p + n * h).x) * k; k *= .72; } return clamp(1. - 2.3 * o, 0., 1.); }

void main() {
  vec2 uv = ((gl_FragCoord.xy + shift) / size * 2. - 1.) * 1.0;
  // Seen from very slightly below, so that there is a side to everything.
  vec3 d = normalize(vec3(0, .16, -1)), o = vec3(uv.x, uv.y, 0) - d * 1.6;
  float t = .4; vec2 h = vec2(1);
  for (int i = 0; i < 170; i++) { h = map(o + d * t); if (h.x < .0006 || t > 3.) break; t += h.x * .72; }
  vec3 p = o + d * t; h = map(p);
  // Asked for in a loop, so that the shape is written into the program once and not six times.
  vec3 n = vec3(0);
  for (int i = 0; i < 4; i++) { vec3 e = .5773 * (2. * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.); n += e * map(p + .0016 * e).x; }
  n = normalize(n);
  n = normalize(n + .035 * vec3(soft(p.xy * 26.) - .5, soft(p.yx * 26. + 9.) - .5, 0));  // thumbed, not turned on a lathe

  vec3 a = clay(h.y);
  vec3 l = normalize(vec3(-.55, .72, .85));
  float light = clamp(dot(n, l) * .82 + .18, 0., 1.) * shade(p + n * .004, l), near_ = close_(p, n);
  float sky = .5 + .5 * n.y, from = clamp(dot(n, normalize(vec3(.6, -.5, .5))), 0., 1.);
  // Clay gathers its own colour where the light does not reach, and never goes grey.
  vec3 dark = a * a * vec3(.8, .68, .66) + a * .06;
  vec3 c = mix(dark, a * vec3(1.05, 1.02, .97), light * .9 + .1 * near_);
  c = mix(dark * .82, c, .38 + .62 * near_);
  c += a * vec3(.09, .1, .11) * sky * near_ + a * vec3(.09, .05, .035) * from * near_;
  float sheen = pow(clamp(dot(n, normalize(l - d)), 0., 1.), 26.);
  c += vec3(1., .97, .92) * sheen * .1 * light;
  c += vec3(1., .96, .9) * pow(1. - clamp(dot(n, -d), 0., 1.), 3.) * .1 * near_ * (.4 + .6 * light);
  c += (grain(gl_FragCoord.xy + shift * 91.) - .5) * .012;
  c *= 1. - .1 * dot(uv, uv) * .5;
  color = vec4(clamp(c, 0., 1.), 1);
}
