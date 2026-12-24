/**
 * The renderer.
 *
 * Ten thousand words, every one individually coloured, weighted and moving,
 * sixty times a second. That rules out drawing them one at a time on the CPU:
 * a single `fillText` per word per frame is roughly two orders of magnitude too
 * slow. So the words are rasterised once into an atlas (see atlas.ts) and from
 * then on live as one instanced draw call — the GPU places and shades all of
 * them in a single pass, and the CPU's only job each frame is to hand over a
 * dozen numbers.
 *
 * The cost of that choice is that text shaping has to happen before the GPU
 * sees anything, which is exactly why the atlas holds whole words.
 */

import { buildAtlas, type GlyphAtlas, type AtlasWord } from "./atlas";
import { layoutWords, wordAt, STRIDE, type Layout } from "./layout";
import { VERTEX_SRC, FRAGMENT_SRC } from "./shaders";
import type { Frame } from "./timeline";
import type { TonedPhoto } from "../image-processing/tone";

const UNIFORMS = [
  "uCam", "uZoom", "uView", "uReveal", "uPhoto", "uTime", "uSway",
  "uSpot", "uSpotR", "uSpotAt", "uColour", "uGain", "uSoft", "uEdge",
  "uCaret", "uSharp", "uGlow", "uPhotoTex", "uWorldW",
] as const;

type UniformName = (typeof UNIFORMS)[number];

const smoothstep = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

export class PortraitRenderer {
  readonly atlas: GlyphAtlas;
  layout: Layout;
  private gl: WebGL2RenderingContext;
  private at = {} as Record<UniformName, WebGLUniformLocation | null>;
  private photoTex: WebGLTexture;
  private instances: WebGLBuffer;
  private sway: number;
  private canvas: HTMLCanvasElement;
  /** The framing's width in world units; its height is always 1. */
  private worldW: number;
  private spots: [number, number][] = [
    [-0.1, 0.12],
    [0.1, 0.05],
    [0, -0.1],
  ];

  constructor(canvas: HTMLCanvasElement, aspect: number) {
    this.canvas = canvas;
    this.worldW = aspect;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      // The picture is expensive to draw and barely changes between frames when
      // it has settled, so we want to be able to skip frames without the canvas
      // going blank.
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;

    this.sway = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1;

    this.atlas = buildAtlas();
    this.layout = this.buildLayout();

    const program = this.link(VERTEX_SRC, FRAGMENT_SRC);
    gl.useProgram(program);
    for (const name of UNIFORMS) this.at[name] = gl.getUniformLocation(program, name);

    // A unit quad, shared by every instance.
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Per-word attributes: three vec4s read once per instance.
    this.instances = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.layout.data, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(i + 1, 1);
    }

    this.bindMask(0, this.atlas.w, this.atlas.h, this.atlas.sharp);
    this.bindMask(1, this.atlas.gw, this.atlas.gh, this.atlas.glow);

    // A placeholder until a photograph arrives, so the first frames are not black.
    gl.activeTexture(gl.TEXTURE2);
    this.photoTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([150, 120, 95, 70]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.uniform1i(this.at.uSharp, 0);
    gl.uniform1i(this.at.uGlow, 1);
    gl.uniform1i(this.at.uPhotoTex, 2);
    gl.uniform1f(this.at.uWorldW, this.worldW);

    // Letters are light. Overlapping strokes should add up, not cover one
    // another, so the mosaic behaves like ink glowing rather than paint.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    // The page's own background, so the picture has no edge of its own.
    gl.clearColor(0x26 / 255, 0x2c / 255, 0x27 / 255, 1);
  }

  /**
   * Lay the words out for the current framing.
   *
   * The reach is how far past the picture the camera can see, so a wide stage
   * is filled with rows of text rather than with background.
   */
  private buildLayout(): Layout {
    const [halfW, halfH] = this.view();
    return layoutWords(
      this.atlas,
      Math.min(1.9, Math.max(0.5, halfW * 1.06)),
      Math.min(1.2, Math.max(0.5, halfH * 1.06)),
      this.worldW,
    );
  }

  /**
   * Change the framing.
   *
   * The atlas survives — the words themselves have not changed, and rasterising
   * them is by far the expensive part. Only the arrangement is rebuilt, which
   * is a few milliseconds, so switching framing is not a reload.
   *
   * The caller must hand the photograph over again afterwards: it has to be
   * re-cropped and re-toned at the new shape.
   */
  setFraming(aspect: number) {
    if (aspect === this.worldW) return;
    this.worldW = aspect;
    this.layout = this.buildLayout();
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.layout.data, gl.STATIC_DRAW);
    gl.uniform1f(this.at.uWorldW, this.worldW);
  }

  private link(vertex: string, fragment: string) {
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) || "shader failed to compile");
      }
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "program failed to link");
    }
    return program;
  }

  /** Upload an alpha-only atlas. Mipmapped, so distant text softens instead of aliasing. */
  private bindMask(unit: number, w: number, h: number, data: Uint8Array) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  setPhoto(photo: TonedPhoto) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, photo.width, photo.height, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, photo.pixels);
    this.spots = photo.spots;
  }

  /** The places the camera tours, for the timeline. */
  get tourSpots() {
    return this.spots;
  }

  /**
   * Half the world the screen shows at zoom 1.
   *
   * The portrait's *height* always fills the stage; on a wide screen the extra
   * width is taken up by more rows of words running off the picture, which is
   * why a desktop stage looks like a page of text with a face in it.
   */
  view(): [number, number] {
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const half = Math.max(1, this.worldW / aspect) / 2;
    return [half * aspect, half];
  }

  draw(frame: Frame, time: number, colour: number) {
    const gl = this.gl;
    const at = this.at;
    const [halfW, halfH] = this.view();

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // The breathing only starts once the photograph is there — before that the
    // words are still arriving and extra motion just reads as noise.
    const breath = this.sway * frame.photo;

    gl.uniform1f(at.uSway, this.sway);
    gl.uniform2f(
      at.uCam,
      frame.x + (0.011 * breath * Math.sin(time * 0.47)) / frame.zoom,
      frame.y + (0.009 * breath * Math.sin(time * 0.38 + 1.2)) / frame.zoom,
    );
    gl.uniform1f(at.uZoom, frame.zoom * (1 + 0.012 * breath * (1 + Math.sin(time * 0.42))));
    gl.uniform2f(at.uView, halfW, halfH);
    gl.uniform1f(at.uReveal, frame.reveal);
    gl.uniform1f(at.uPhoto, frame.photo);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uSpot, frame.spot);
    gl.uniform1f(at.uSpotR, 0.085);
    gl.uniform2f(at.uSpotAt, frame.spotX, frame.spotY);
    gl.uniform1f(at.uColour, colour);

    // Seen whole, the letters are hairline-thin and the picture goes muddy, so
    // it is lifted; seen close, the strokes are solid and need no help.
    gl.uniform1f(at.uGain, 1.6 + (1 - 1.6) * smoothstep(1, 2.3, frame.zoom));
    gl.uniform1f(at.uSoft, 0.35 * (1 - smoothstep(1, 2.2, frame.zoom)));

    const edges = this.atlas.edges;
    const typed = Math.min(frame.typed, edges.length - 1);
    const i = Math.min(edges.length - 2, Math.floor(typed));
    gl.uniform1f(
      at.uEdge,
      frame.typed >= edges.length - 1
        ? 2 // past the end: show the whole word, no caret boundary
        : edges[i] + (edges[i + 1] - edges[i]) * (typed - i),
    );
    gl.uniform1f(at.uCaret, frame.caret);

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.layout.count);
  }

  /** Canvas pixel coordinates → world coordinates, for the magnifier. */
  toWorld(px: number, py: number, frame: Frame): [number, number] {
    const [halfW, halfH] = this.view();
    const clipX = (px / this.canvas.clientWidth) * 2 - 1;
    const clipY = 1 - (py / this.canvas.clientHeight) * 2;
    return [
      frame.x + (clipX * halfW) / frame.zoom,
      frame.y + (clipY * halfH) / frame.zoom,
    ];
  }

  /** Which word is under a point in the world. */
  wordAt(x: number, y: number): AtlasWord | null {
    return wordAt(this.layout, this.atlas, x, y);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
