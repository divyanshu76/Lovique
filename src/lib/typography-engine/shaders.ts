/**
 * The two shaders that draw the portrait.
 *
 * Every word is one instanced quad. The vertex stage decides where the word is
 * and how big; the fragment stage decides what colour it is, which is where the
 * photograph enters. Nothing about the picture is ever drawn directly — the
 * image only ever reaches the screen as the colour and weight of letters.
 */

export const VERTEX_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 corner;   // -0.5..0.5 unit quad
layout(location = 1) in vec4 place;    // centre xy, size zw
layout(location = 2) in vec4 uvs;      // atlas rect
layout(location = 3) in vec4 rnd;      // three randoms; w marks the opening word

uniform vec2  uCam;      // camera centre, world units
uniform float uZoom;
uniform vec2  uView;     // half the world the screen shows at zoom 1
uniform float uReveal;   // 0..1 words arriving out of the dark
uniform float uPhoto;    // 0..1 words becoming the photograph
uniform float uTime;
uniform float uSway;     // 0 when the visitor asked for less motion
uniform float uSpot;     // 0..1 strength of the magnifier
uniform float uSpotR;    // its radius, world units
uniform vec2  uSpotAt;

out vec2 vUv;
out vec2 vHome;   // where this fragment belongs on the photograph
out vec2 vLocal;  // 0..1 across the quad, -0.5..0.5 down it
out float vNear;  // how strongly the magnifier holds this word
out float vShow;
out float vTurn;
flat out vec3 vRnd;
flat out float vFirst;

vec2 drift(vec2 p) {
  return vec2(sin(uTime * 0.75 + p.y * 11.0 + p.x * 3.0) * 0.0036,
              sin(uTime * 0.95 + p.x * 8.0 - p.y * 5.0) * 0.0028);
}

void main() {
  // The magnifier is an ellipse, a little wider than tall, so a fingertip
  // covers a believable patch of a face rather than a circle of text.
  vec2 d = (place.xy - uSpotAt) / vec2(uSpotR * 1.25, uSpotR);
  float near = uSpot * exp(-dot(d, d) * 1.4);

  vec2 at = place.xy + corner * place.zw * (1.0 + near * 0.75);

  if (rnd.w <= 0.0) {
    // A slow drift, two sines per axis, so the whole picture breathes like
    // cloth instead of sitting dead still. The opening word is exempt: it has
    // to stay put while it is being typed. So the cloth is held at the middle,
    // where that word is; left loose there, the drift is most of a line high,
    // and the next line slid back and forth across it.
    at += uSway * (0.75 * (drift(place.xy) - drift(vec2(0.0)))
      + place.w * 0.08 * vec2(1.2 * sin(uTime * (0.7 + rnd.x * 0.6) + rnd.x * 6.2832),
                                    cos(uTime * (0.8 + rnd.y * 0.6) + rnd.y * 6.2832)));
  }
  // Words caught under the finger lift and float.
  at += near * place.w * 0.5 * vec2(sin(uTime * 0.9 + rnd.x * 6.2832),
                                    cos(uTime * 1.1 + rnd.y * 6.2832));

  gl_Position = vec4((at - uCam) * uZoom / uView, 0.0, 1.0);

  vUv = mix(uvs.xy, uvs.zw, vec2(corner.x + 0.5, 0.5 - corner.y));
  vHome = place.xy + corner * place.zw;
  vLocal = vec2(corner.x + 0.5, corner.y);
  vNear = near;
  vRnd = rnd.xyz;
  vFirst = rnd.w;

  // Words arrive from the middle outwards, each after its own small delay, so
  // the picture gathers rather than switching on.
  float far = min(1.0, length(place.xy * vec2(1.0, 1.4)) * 9.0);
  vShow = rnd.w > 0.0 ? 1.0
        : smoothstep(0.0, 1.0, uReveal * 2.4 - far * 0.55 - rnd.z * 0.85);

  // And each turns into its piece of the photograph in its own time.
  vTurn = smoothstep(0.0, 1.0,
            uPhoto * 2.0 - rnd.z * 0.55 - min(0.45, length(place.xy) * 0.7));

  if (vShow <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // cull
}`;

export const FRAGMENT_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vHome;
in vec2 vLocal;
in float vNear;
in float vShow;
in float vTurn;
flat in vec3 vRnd;
flat in float vFirst;

uniform sampler2D uSharp;   // the letterforms
uniform sampler2D uGlow;    // the same, blurred, for the halo
uniform sampler2D uPhotoTex;// rgb = hue, a = tone

uniform float uTime;
uniform float uColour;  // 0 warm ivory, 1 full colour
uniform float uGain;
uniform float uSoft;    // mip bias: soften when far, sharpen when close
uniform float uEdge;    // how much of the opening word has been typed
uniform float uCaret;
uniform float uWorldW;

out vec4 outColour;

void main() {
  float ink = texture(uSharp, vUv, uSoft).r;

  // The halo is faded out before it reaches the edge of the word's own quad,
  // otherwise every word would sit in a faintly visible rectangle.
  float halo = texture(uGlow, vUv).r
             * smoothstep(0.5, 0.3, abs(vLocal.y))
             * smoothstep(0.0, 0.07, vLocal.x)
             * smoothstep(1.0, 0.93, vLocal.x);

  vec4 ph = texture(uPhotoTex, vec2(vHome.x / uWorldW + 0.5, 0.5 - vHome.y));
  float tone = ph.a;

  // --- before the photograph: lavender, each word its own brightness --------
  vec3 bloom = mix(vec3(1.00, 0.86, 0.80), vec3(0.95, 0.72, 0.65),
                   smoothstep(0.35, 0.75, vRnd.y)) * (0.78 + 0.42 * vRnd.x);
  vec3 spark = vec3(1.00, 0.72, 0.62) * (0.75 + 0.5 * vRnd.x);

  float caret = 0.0;
  if (vFirst > 0.0) {
    bloom = vec3(1.00, 0.95, 0.90);
    spark = vec3(1.00, 0.70, 0.60) * 1.35;
    float upto = 1.0 - step(uEdge, vLocal.x);
    float lit  = 1.0 - smoothstep(uEdge - 0.015, uEdge + 0.05, vLocal.x);
    ink  *= upto;
    halo *= lit;
    float cx = abs(vLocal.x - uEdge - 0.012);
    caret = uCaret * step(cx, 0.0042) * step(abs(vLocal.y + 0.05), 0.30);
    halo += uCaret * 0.5 * exp(-cx * cx * 2600.0)
          * smoothstep(0.5, 0.2, abs(vLocal.y + 0.05));
  }

  float beat = 0.92 + 0.08 * sin(uTime * 1.2 + vRnd.z * 6.2832);
  vec3 before = (bloom * (ink * 0.95 + caret) + spark * halo * 0.5) * beat;

  // --- the photograph, carried by the letters -------------------------------
  // Brightness is spent on stroke weight as well as colour: a lit cheek is
  // written in heavier type than a shadow, which is most of what makes a face
  // readable from across a room.
  float weight = ink * (0.62 + 1.15 * tone) + halo * tone * tone * 0.22;

  vec3 ivory = vec3(1.0, 0.90, 0.79) * tone;
  // Divide out the brightest channel so the photograph's own exposure is
  // discarded and only its hue survives; then relight it by our own tone map,
  // so both variants share one contrast curve.
  vec3 full  = ph.rgb * (0.25 + tone * 1.15) / max(0.35, max(ph.r, max(ph.g, ph.b)));

  // A constant floor keeps faint lettering alive in the blackest areas, so
  // shadows read as dark cloth rather than as holes. It is the page's own plum,
  // which is what settles the picture into the room instead of onto it.
  vec3 after = (mix(ivory, full, uColour) * weight
               + vec3(0.052, 0.062, 0.054) * ink) * uGain;

  // --- under the finger: the photograph's own colours, glowing --------------
  float top  = max(ph.r, max(ph.g, ph.b));
  vec3 vivid = mix(vec3(dot(ph.rgb, vec3(0.3333))), ph.rgb, 1.55) / max(0.3, top);
  vec3 under = clamp(vivid, 0.0, 1.4)
             * (ink * (0.30 + 0.75 * tone) + halo * (0.05 + 0.26 * tone));

  vec3 col = mix(mix(before, after, vTurn), under,
                 smoothstep(0.0, 0.85, vNear) * vTurn);

  outColour = vec4(col * vShow, 1.0);
}`;
