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

import { loadAtlas, openMask, type GlyphAtlas, type AtlasWord } from "./atlas";
import { layoutWords, wordAt, STRIDE, type Layout } from "./layout";
import { VERTEX_SRC, FRAGMENT_SRC } from "./shaders";
import { breathe } from "../render/yield";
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

/** One arrangement per framing, shared by the page and the film. */
const layouts = new Map<number, Layout>();

/** Start the shaders compiling. Nothing is asked about them yet: asking waits. */
function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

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

  /**
   * Build a renderer once everything it needs is in hand.
   *
   * Asynchronous because both slow parts can be waited for without holding
   * the page: the atlas arrives in slices, and drivers that support it link
   * the shaders on a thread of their own and only stall whoever asks too soon.
   */
  static async open(canvas: HTMLCanvasElement, aspect: number): Promise<PortraitRenderer> {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      // A canvas that is simply not redrawn keeps showing its last frame.
      // Preserving the buffer is only for reading it back later, and on a
      // phone it costs a full copy of the surface every single frame.
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 is not available");
    const program = link(gl, VERTEX_SRC, FRAGMENT_SRC);
    const atlas = await loadAtlas();
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    if (parallel) {
      for (let i = 0; i < 120; i++) {
        if (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) break;
        await new Promise((r) => setTimeout(r, 8));
      }
    }
    const opened = await Promise.all(
      [atlas.sharp, atlas.glow].map((mask) => (mask instanceof Blob ? openMask(mask) : mask)),
    );
    try {
      const renderer = new PortraitRenderer(canvas, gl, program, atlas, aspect);
      renderer.bindMask(0, atlas.w, atlas.h, opened[0]);
      await breathe();
      renderer.bindMask(1, atlas.gw, atlas.gh, opened[1]);
      return renderer;
    } finally {
      for (const mask of opened) if ("close" in mask) mask.close();
    }
  }

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    program: WebGLProgram,
    atlas: GlyphAtlas,
    aspect: number,
  ) {
    this.canvas = canvas;
    this.worldW = aspect;
    this.gl = gl;
    if (!gl.isContextLost() && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "program failed to link");
    }

    this.sway = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1;

    this.atlas = atlas;
    this.layout = this.buildLayout();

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
   * The words, arranged for the current framing.
   *
   * The reach is how far past the picture the camera can see. Every stage is
   * the shape of its framing, so it is worked out from that and not from the
   * canvas — which, in the moment a framing changes, is still the old shape,
   * and used to have half as many rows again laid out above and below where
   * nobody would ever see them.
   *
   * Kept once made. The arrangement is seeded, so there is only ever one per
   * framing, and going back to a shape should cost nothing.
   */
  private buildLayout(): Layout {
    let made = layouts.get(this.worldW);
    if (!made) {
      made = layoutWords(this.atlas, Math.max(0.5, (this.worldW / 2) * 1.06), 0.53, this.worldW);
      layouts.set(this.worldW, made);
    }
    return made;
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

  /** Upload an alpha-only atlas. Mipmapped, so distant text softens instead of aliasing. */
  private bindMask(unit: number, w: number, h: number, data: Uint8Array | ImageBitmap) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (data instanceof Uint8Array) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    } else {
      // A greyscale picture, so any one channel of it is the coverage.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, data);
    }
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

  /** Whether the words drift and the camera breathes. Defaults to the visitor's own setting. */
  setSway(sway: number) {
    this.sway = sway;
  }

  /** Where the camera really is, once the breathing is counted. */
  camera(frame: Frame, time: number): { x: number; y: number; zoom: number } {
    // The breathing only starts once the photograph is there — before that the
    // words are still arriving and extra motion just reads as noise.
    const breath = this.sway * frame.photo;
    return {
      x: frame.x + (0.011 * breath * Math.sin(time * 0.47)) / frame.zoom,
      y: frame.y + (0.009 * breath * Math.sin(time * 0.38 + 1.2)) / frame.zoom,
      zoom: frame.zoom * (1 + 0.012 * breath * (1 + Math.sin(time * 0.42))),
    };
  }

  draw(frame: Frame, time: number, colour: number) {
    const gl = this.gl;
    const at = this.at;
    const [halfW, halfH] = this.view();

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const camera = this.camera(frame, time);
    gl.uniform1f(at.uSway, this.sway);
    gl.uniform2f(at.uCam, camera.x, camera.y);
    gl.uniform1f(at.uZoom, camera.zoom);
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

  /** Wait for everything asked of the GPU so far. Costly; never while on show. */
  settle() {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** A point on the picture, as fractions of its width and height → world. */
  toWorld(u: number, v: number, frame: Frame): [number, number] {
    const [halfW, halfH] = this.view();
    return [
      frame.x + ((u * 2 - 1) * halfW) / frame.zoom,
      frame.y + ((1 - v * 2) * halfH) / frame.zoom,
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
