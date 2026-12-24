/**
 * The living portrait, kept outside React.
 *
 * This owns the canvas, the renderer, the clock and the finger. React decides
 * *where* the picture is shown by handing over a host element, and is told
 * about the few things that change slowly enough to be worth a render.
 *
 * The canvas belongs to this object and not to the page, and that is the
 * important part. The page moves between rooms — the studio, the wrapping
 * table, the opened gift — and each has its own frame for the picture. When
 * the canvas was part of those frames it was thrown away with them, while the
 * engine went on faithfully drawing into the discarded one. The recipient's
 * frame held a new canvas that nothing had ever drawn on. Now the same canvas
 * is carried from frame to frame, with its context, its atlas and its
 * photograph intact, so there is nothing to rebuild and nothing to miss.
 */

import { PortraitRenderer } from "./portrait-gl";
import { frameAt, restingFrame, typeSchedule, TIMELINE_END, type Frame } from "./timeline";
import { prepareTone } from "../image-processing/prepare";
import type { TonedPhoto } from "../image-processing/tone";
import type { CropTransform } from "../image-processing/sampler";
import type { DecodedPhoto } from "../image-processing/decode";
import { Governor } from "../render/governor";
import { isScrolling, onPulse, setStrain } from "../render/pulse";

export interface PortraitState {
  /** The picture has been built and can be shown. */
  ready: boolean;
  /** A photograph is being made ready; the previous picture is still up. */
  preparing: boolean;
  /** WebGL2 was unavailable, or the atlas could not be built. */
  failed: string | null;
  /** Language under the finger, while the magnifier is held. */
  chip: string | null;
  /** How many languages this device can actually show. */
  languages: number;
  /** The shape of the picture now on the canvas, which the frame should match. */
  aspect: number;
  /** Goes up each time a different photograph is put on the canvas. */
  picture: number;
  /** The visitor asked for less motion, so the picture is standing still. */
  still: boolean;
}

/** The words over the picture, moved by hand so that React need not be. */
export interface Captions {
  line1: HTMLElement | null;
  line2: HTMLElement | null;
  hint: HTMLElement | null;
  tag: HTMLElement | null;
}

const phoneLike = () => window.matchMedia("(pointer: coarse)").matches;

/** How long a finger must rest before it is holding rather than scrolling. */
const HOLD_MS = 190;
const HOLD_SLOP = 9;

export class PortraitScene {
  private canvas: HTMLCanvasElement;
  private host: HTMLElement | null = null;
  private renderer: PortraitRenderer | null = null;
  private opening: Promise<void>;
  private schedule: number[] = [];
  private dead = false;

  private state: PortraitState;
  private governor = new Governor();
  private refit = false;

  private clock = 0;
  /** Set when something else has said where to start, so a late photo does not rewind. */
  private cued = false;
  private stopPulse: (() => void) | null = null;
  private visible = true;
  private asleep = false;
  private still: boolean;

  private toned: TonedPhoto | null = null;
  private shown: DecodedPhoto | null = null;
  private job = 0;

  private box = { w: 0, h: 0 };
  private fitTimer = 0;
  private resizer: ResizeObserver;
  private watcher: IntersectionObserver;

  private colourTarget = 0;
  private colourNow = 0;
  private held: { x: number; y: number } | null = null;
  private holdMix = 0;
  private frame: Frame | null = null;

  private touch = { id: -1, x: 0, y: 0, timer: 0 };
  private written = { line1: "", line2: "", hint: "" };

  constructor(
    aspect: number,
    colour: number,
    private readonly captions: Captions,
    private readonly tell: (state: PortraitState) => void,
  ) {
    this.still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.colourTarget = this.colourNow = colour;
    this.state = {
      ready: false,
      preparing: false,
      failed: null,
      chip: null,
      languages: 0,
      aspect,
      picture: 0,
      still: this.still,
    };
    this.canvas = this.newCanvas();
    this.resizer = new ResizeObserver(([entry]) => {
      this.box = { w: entry.contentRect.width, h: entry.contentRect.height };
      this.settleSize();
    });
    this.watcher = new IntersectionObserver(
      ([entry]) => {
        this.visible = entry.isIntersecting;
        this.run();
      },
      { rootMargin: "60px" },
    );
    document.addEventListener("visibilitychange", this.onVisibility);
    this.opening = this.open();
  }

  // --- where it is shown ----------------------------------------------------

  /** Move the picture into a frame, or out of all of them. */
  attach(host: HTMLElement | null) {
    if (host === this.host) return;
    if (this.host) {
      this.resizer.disconnect();
      this.watcher.disconnect();
      this.unbind(this.host);
      this.letGo();
    }
    this.host = host;
    this.written = { line1: "", line2: "", hint: "" };
    if (host) {
      host.prepend(this.canvas);
      this.bind(host);
      this.visible = true;
      this.resizer.observe(host);
      this.watcher.observe(host);
    } else {
      this.canvas.remove();
    }
    this.run();
  }

  /** Stop drawing while something is in front of the picture. */
  sleep(asleep: boolean) {
    this.asleep = asleep;
    this.run();
  }

  // --- what it shows --------------------------------------------------------

  async setPhoto(photo: DecodedPhoto, crop: CropTransform, aspect: number) {
    // Only the newest request counts: someone flicking between framings gets
    // the last one they chose, and never sees the others go by.
    const job = ++this.job;
    this.emit({ preparing: true });
    try {
      const [toned] = await Promise.all([prepareTone(photo, crop, aspect), this.opening]);
      if (this.dead || job !== this.job) return;
      this.toned = toned;
      const fresh = this.shown !== photo;
      this.shown = photo;
      this.renderer?.setFraming(aspect);
      this.renderer?.setPhoto(toned);
      // A new photograph starts from the beginning. A new framing does not:
      // the visitor is comparing shapes, and a restart would hide the answer.
      if (fresh && !this.cued) this.clock = 0;
      this.emit({
        ready: this.renderer !== null,
        preparing: false,
        aspect,
        picture: this.state.picture + (fresh ? 1 : 0),
      });
      this.paint();
      this.run();
    } catch {
      if (this.dead || job !== this.job) return;
      this.emit({
        preparing: false,
        failed: this.state.ready ? null : "That photo could not be turned into words. Try another.",
      });
    }
  }

  setColour(colour: number) {
    this.colourTarget = colour;
    if (this.still) {
      this.colourNow = colour;
      this.paint();
    }
  }

  /**
   * Start the sequence part-way in.
   *
   * It opens on four and a half seconds of a word being typed over black.
   * That is right when the page is the picture. It is wrong when something
   * else has just handed over, because the hand-over then lands on an empty
   * rectangle and reads as a failure to load.
   */
  playFrom(seconds: number) {
    this.clock = seconds;
    this.cued = true;
    this.asleep = false;
    this.paint();
    this.run();
  }

  replay() {
    this.cued = false;
    this.clock = 0;
    this.paint();
    this.run();
  }

  /** Someone who prefers stillness has asked to see it move, this once. */
  animate(from: number) {
    this.still = false;
    this.emit({ still: false });
    this.playFrom(from);
  }

  dispose() {
    this.dead = true;
    this.attach(null);
    window.clearTimeout(this.fitTimer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.stopPulse?.();
    this.stopPulse = null;
    this.renderer?.dispose();
    this.renderer = null;
    setStrain("easy");
  }

  // --- the engine -----------------------------------------------------------

  private newCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    // The right shape from the start: the words are laid out to fill whatever
    // the camera can see, and it can see the shape of the canvas.
    canvas.height = 600;
    canvas.width = Math.round(600 * this.state.aspect);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      // Phones take contexts back when memory is short or a tab is put away.
      // Without this the picture returns as a black rectangle for good.
      if (!this.dead && canvas === this.canvas) {
        this.renderer = null;
        this.run();
        if (!document.hidden) window.setTimeout(this.rebuild, 250);
      }
    });
    return canvas;
  }

  private async open() {
    const canvas = this.canvas;
    try {
      const renderer = await PortraitRenderer.open(canvas, this.state.aspect);
      if (this.dead || canvas !== this.canvas) {
        renderer.dispose();
        return;
      }
      this.renderer = renderer;
      this.schedule = typeSchedule(renderer.atlas.words[0].text);
      this.emit({ languages: renderer.atlas.kept, failed: null });
      if (this.toned) {
        renderer.setFraming(this.state.aspect);
        renderer.setPhoto(this.toned);
      }
      this.fit();
      this.run();
    } catch (err) {
      if (this.dead) return;
      this.emit({
        failed:
          err instanceof Error && /WebGL2/.test(err.message)
            ? "This browser cannot draw the portrait \u2014 it needs WebGL 2."
            : "The portrait could not be built on this device.",
      });
    }
  }

  private rebuild = () => {
    if (this.dead || this.renderer) return;
    const old = this.canvas;
    this.canvas = this.newCanvas();
    old.remove();
    this.host?.prepend(this.canvas);
    this.opening = this.open();
  };

  private onVisibility = () => {
    if (!document.hidden && !this.renderer && this.state.languages > 0) this.rebuild();
    this.run();
  };

  // --- size -----------------------------------------------------------------

  /**
   * A changed shape is applied at once; a changed size waits until it has
   * stopped changing. Assigning a canvas its size empties it and hands the
   * driver a new surface to find, so doing it on every step of a resize is
   * how a smooth drag becomes a flickering one. CSS stretches the old frame
   * for the fraction of a second in between, and nobody can tell.
   */
  private settleSize() {
    window.clearTimeout(this.fitTimer);
    const { w, h } = this.box;
    if (!w || !h) return;
    const shape = this.canvas.width / this.canvas.height;
    const small = w * 1.4 > this.canvas.width;
    if (small || Math.abs(shape - w / h) > 0.02) this.fit();
    else this.fitTimer = window.setTimeout(() => this.fit(), 160);
  }

  private fit() {
    const { w, h } = this.box;
    if (!w || !h) return;
    // Letters four pixels tall gain nothing visible past twice the density,
    // and three times is more than double the work.
    const dpr = Math.min(window.devicePixelRatio || 1, phoneLike() ? 2 : 2.5);
    const k = dpr * this.governor.scale;
    const width = Math.max(1, Math.round(w * k));
    const height = Math.max(1, Math.round(h * k));
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    // In the same task as the resize, so an empty canvas is never presented.
    this.paint();
  }

  // --- time -----------------------------------------------------------------

  private run() {
    const wanted =
      !this.dead &&
      !!this.renderer &&
      !!this.host &&
      this.visible &&
      !this.asleep &&
      !this.still &&
      !document.hidden;
    if (wanted && !this.stopPulse) {
      this.stopPulse = onPulse(this.beat, 0, this.gap);
    } else if (!wanted && this.stopPulse) {
      this.stopPulse();
      this.stopPulse = null;
      // Nothing is being drawn, so nothing should be holding back for it.
      setStrain("easy");
    }
  }

  /** Once it has settled, only the breathing is left, and thirty is plenty. */
  private get resting() {
    return (
      this.clock > TIMELINE_END + 0.5 &&
      !this.held &&
      this.holdMix < 0.002 &&
      this.colourNow === this.colourTarget
    );
  }

  private gap = () => (this.resting || this.governor.fps === 30 ? 31 : 10);

  private beat = (_now: number, since: number) => {
    const dt = Math.min(0.25, since / 1000);
    // The clock waits for the photograph, and it waits while nobody can see.
    if (this.state.ready) this.clock += dt;

    if (!this.resting && this.state.ready && this.governor.note(since)) this.refit = true;
    if (this.refit && !isScrolling() && !this.held) {
      this.refit = false;
      setStrain(this.governor.strain);
      this.fit();
    }

    // Ease between the two colour variants rather than snapping: the words
    // change hue one by one as the ease sweeps the contrast curve.
    const away = this.colourTarget - this.colourNow;
    this.colourNow =
      Math.abs(away) < 0.001 ? this.colourTarget : this.colourNow + away * (1 - Math.exp(-dt * 5.7));
    this.holdMix += ((this.held ? 1 : 0) - this.holdMix) * (1 - Math.exp(-dt * 12));
    this.paint();
  };

  /** Draw the present moment. Safe to call at any time, from anywhere. */
  private paint() {
    const r = this.renderer;
    if (!r) return;
    const t = this.clock;
    const frame = this.still
      ? restingFrame(r.tourSpots)
      : frameAt({ t, schedule: this.schedule, spots: r.tourSpots, start: r.layout.start });
    this.frame = frame;
    if (this.still) this.holdMix = this.held ? 1 : 0;

    // The magnifier overrides the automatic tour while a finger is down.
    let drawn = frame;
    if (this.holdMix > 0.002) {
      drawn = { ...frame, spot: Math.max(frame.spot * (1 - this.holdMix), this.holdMix) };
      if (this.held) {
        drawn.spotX = this.held.x;
        drawn.spotY = this.held.y;
      }
    }
    r.draw(drawn, t, this.colourNow);

    const { line1, line2, hint } = this.captions;
    this.write("line1", line1, frame.line1.toFixed(3));
    this.write("line2", line2, frame.line2.toFixed(3));
    const on = String(frame.settled && !this.held && (this.still || t < TIMELINE_END + 14));
    if (hint && this.written.hint !== on) hint.dataset.on = this.written.hint = on;
  }

  /** Only touch the page when the value moved: most frames, it has not. */
  private write(key: "line1" | "line2", el: HTMLElement | null, value: string) {
    if (!el || this.written[key] === value) return;
    el.style.opacity = this.written[key] = value;
  }

  private emit(change: Partial<PortraitState>) {
    if (this.dead) return;
    this.state = { ...this.state, ...change };
    this.tell(this.state);
  }

  // --- the finger -----------------------------------------------------------
  /*
    A picture this tall is most of a phone's screen, and it used to swallow
    every touch that landed on it: the page could not be scrolled from the
    middle of the page. A finger that moves is scrolling. A finger that rests
    is holding, and from then on its movement belongs to the magnifier.
  */

  private bind(host: HTMLElement) {
    host.addEventListener("pointerdown", this.onDown);
    host.addEventListener("pointermove", this.onMove);
    host.addEventListener("pointerup", this.letGo);
    host.addEventListener("pointercancel", this.letGo);
    host.addEventListener("pointerleave", this.letGo);
    host.addEventListener("contextmenu", this.onMenu);
    // The one listener on the page that may refuse a scroll, so it is the one
    // that must not be passive. It only ever refuses while holding.
    host.addEventListener("touchmove", this.onTouchMove, { passive: false });
  }

  private unbind(host: HTMLElement) {
    host.removeEventListener("pointerdown", this.onDown);
    host.removeEventListener("pointermove", this.onMove);
    host.removeEventListener("pointerup", this.letGo);
    host.removeEventListener("pointercancel", this.letGo);
    host.removeEventListener("pointerleave", this.letGo);
    host.removeEventListener("contextmenu", this.onMenu);
    host.removeEventListener("touchmove", this.onTouchMove);
  }

  private onDown = (e: PointerEvent) => {
    if (!e.isPrimary || !this.state.ready) return;
    if (e.pointerType === "mouse") {
      if (e.button !== 0) return;
      try {
        this.host?.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer is already gone */
      }
      this.look(e.clientX, e.clientY);
      return;
    }
    window.clearTimeout(this.touch.timer);
    this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: 0 };
    this.touch.timer = window.setTimeout(() => this.look(this.touch.x, this.touch.y), HOLD_MS);
  };

  private onMove = (e: PointerEvent) => {
    if (this.held) {
      this.look(e.clientX, e.clientY);
      return;
    }
    if (e.pointerId !== this.touch.id) return;
    if (Math.hypot(e.clientX - this.touch.x, e.clientY - this.touch.y) > HOLD_SLOP) {
      window.clearTimeout(this.touch.timer);
      this.touch.id = -1;
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    if (this.held && e.cancelable) e.preventDefault();
  };

  private onMenu = (e: Event) => {
    if (this.held) e.preventDefault();
  };

  private look(clientX: number, clientY: number) {
    const r = this.renderer;
    if (!r || !this.host || !this.frame) return;
    const box = this.host.getBoundingClientRect();
    const px = clientX - box.left;
    const py = clientY - box.top;
    const [x, y] = r.toWorld(px / box.width, py / box.height, this.frame);
    this.held = { x, y };
    const lang = r.wordAt(x, y)?.lang ?? null;
    if (lang !== this.state.chip) this.emit({ chip: lang });
    const { tag } = this.captions;
    if (tag) {
      tag.style.transform = `translate(${px}px, ${Math.max(6, py - 86)}px) translateX(-50%)`;
    }
    if (this.still) this.paint();
  }

  private letGo = () => {
    window.clearTimeout(this.touch.timer);
    this.touch.id = -1;
    if (!this.held) return;
    this.held = null;
    if (this.state.chip !== null) this.emit({ chip: null });
    if (this.still) this.paint();
  };
}
