/**
 * Models the twelve covers in clay and leaves them in public/covers.
 *
 *   node production/music/covers/make.mjs            all of them, 480 by 480
 *   node production/music/covers/make.mjs khat       one
 *   LOOK=folder SIZE=300 node …                      somewhere else, or quicker
 *
 * It uses the Chrome that is installed, and nothing from anywhere else.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const to = process.env.LOOK ?? path.join(here, "../../../public/covers");
const size = Number(process.env.SIZE ?? 480);

const SKY = "#99cdd8", MINT = "#daebe3", CREAM = "#fde8d3", SAKURA = "#f3c3b2", SAGE = "#cfd8c4", DEEP = "#657166";
const ROSE = "#cf7f6c", WINE = "#a85f52", MILK = "#fff6ea", HONEY = "#f2c48f", POND = "#6fa9b8";
/** Ground, dish, and then the clays in the order the scene takes them. */
const COVERS = [
  // The name of the file, and which scene in clay.glsl it is.
  ["dilruba-dilnasheen", "dilruba", CREAM, SAKURA, ROSE, HONEY, WINE, MILK],
  ["barsaat", "barsaat", SKY, POND, MILK, MINT, SAKURA, SKY],
  ["alfaaz", "alfaaz", SAGE, MINT, MILK, HONEY, DEEP, SAKURA],
  ["arz-kiya-hai", "arz", SAKURA, CREAM, MILK, DEEP, ROSE, SAGE],
  ["bairan", "bairan", MINT, SKY, SAKURA, DEEP, MILK, HONEY],
  ["gehra-hua", "gehra", CREAM, POND, MINT, POND, "#4f6a70", ROSE],
  ["khat", "khat", SKY, MINT, MILK, CREAM, WINE, SAKURA],
  ["jo-tum-mere-ho", "jotum", SAGE, CREAM, HONEY, ROSE, SAKURA, DEEP],
  ["guzarish", "guzarish", DEEP, SAGE, ROSE, HONEY, MILK, CREAM],
  ["tu-mil-jaaye", "tumil", DEEP, "#7f95a0", CREAM, HONEY, MINT, SAKURA],
  ["kalyani", "kalyani", MINT, SAGE, SAKURA, ROSE, MILK, DEEP],
  ["yours", "yours", CREAM, MINT, SAKURA, "#f8d4c6", HONEY, ROSE],
];
const only = process.argv[2];

const chrome = await chromium.launch({ channel: "chrome", args: [`--use-angle=${process.env.ANGLE ?? "vulkan"}`, "--ignore-gpu-blocklist"] });
const page = await chrome.newPage();
await page.setContent("<canvas></canvas>");
mkdirSync(to, { recursive: true });
const shader = readFileSync(path.join(here, "clay.glsl"), "utf8");
for (const [name, scene, ...clays] of COVERS) {
  if (only && only !== name) continue;
  const made = await page.evaluate(async ({ shader, clays, size }) => {
    const wide = size * 3;
    const canvas = new OffscreenCanvas(wide, wide);
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}"], [gl.FRAGMENT_SHADER, shader]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return { wrong: gl.getShaderInfoLog(s) };
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return { wrong: gl.getProgramInfoLog(program) };
    gl.useProgram(program);
    const at = (n) => gl.getUniformLocation(program, n);
    const part = (hex, k) => parseInt(hex.slice(1 + 2 * k, 3 + 2 * k), 16) / 255;
    gl.uniform2f(at("size"), wide, wide);
    gl.uniform2f(at("shift"), 0, 0);
    gl.uniform3fv(at("ink"), clays.flatMap((c) => [0, 1, 2].map((k) => part(c, k))));
    gl.viewport(0, 0, wide, wide);
    gl.enable(gl.SCISSOR_TEST);
    // A little at a time, or the graphics card is taken to have hung.
    const step = Math.ceil(wide / 16);
    for (let y = 0; y < wide; y += step) for (let x = 0; x < wide; x += step) {
      gl.scissor(x, y, step, step);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
    }
    // Three times the size, and every nine made one, which is what smooths the edges.
    const out = new OffscreenCanvas(size, size), ctx = out.getContext("2d");
    const all = new Uint8Array(wide * wide * 4), less = ctx.createImageData(size, size);
    gl.readPixels(0, 0, wide, wide, gl.RGBA, gl.UNSIGNED_BYTE, all);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let k = 0; k < 9; k++) sum += all[(((size - 1 - y) * 3 + ((k / 3) | 0)) * wide + x * 3 + (k % 3)) * 4 + c];
      less.data[(y * size + x) * 4 + c] = Math.round(sum / 9);
    }
    ctx.putImageData(less, 0, 0);
    const bytes = new Uint8Array(await (await out.convertToBlob({ type: "image/webp", quality: 0.9 })).arrayBuffer());
    return { b64: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")) };
  }, { shader: shader.replace("precision highp", `#define SCENE ${scene}\nprecision highp`), clays, size });
  if (made.wrong) throw new Error(made.wrong);
  const bytes = Buffer.from(made.b64, "base64");
  writeFileSync(path.join(to, `${name}.webp`), bytes);
  console.log(`${name.padEnd(20)}${Math.round(bytes.length / 1024)} KB`);
}
await chrome.close();
