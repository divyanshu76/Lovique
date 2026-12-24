"use client";

/**
 * Turning the film into a file.
 *
 * Two approaches were on the table. WebCodecs gives frame-exact control and
 * would let the film render faster than real time, but it hands back raw
 * encoded chunks and needs a container written by hand — an MP4 muxer is a
 * lot of code to get subtly wrong, and a subtly wrong MP4 plays in the one
 * player you tested and nowhere else. MediaRecorder writes a container the
 * platform itself vouches for.
 *
 * So: MediaRecorder, fed by a stream whose frames this module pushes by
 * hand. `captureStream(0)` means the canvas emits nothing on its own; every
 * frame in the file is one this code asked for. Rendering is paced against
 * the wall clock and the film is sampled by elapsed *time* rather than by
 * frame number, so a slow machine drops frames instead of producing a
 * stretched eighteen seconds of someone else's film.
 */

import { Film, FILM_SECONDS, type FilmOptions } from "./film";

/** Tried in order. The first the browser admits to is the one used. */
const CODECS = [
  { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4", label: "MP4 (H.264)" },
  { mime: "video/mp4;codecs=avc1", ext: "mp4", label: "MP4 (H.264)" },
  { mime: "video/mp4", ext: "mp4", label: "MP4" },
  { mime: "video/webm;codecs=vp9", ext: "webm", label: "WebM (VP9)" },
  { mime: "video/webm;codecs=vp8", ext: "webm", label: "WebM (VP8)" },
  { mime: "video/webm", ext: "webm", label: "WebM" },
] as const;

export interface VideoFormat {
  mime: string;
  ext: string;
  label: string;
}

/** What this browser can actually write, or null if it cannot write video. */
export function pickFormat(): VideoFormat | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const c of CODECS) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return { ...c };
    } catch {
      // isTypeSupported throws on some older builds rather than returning
      // false. A throw is an answer: move on.
    }
  }
  return null;
}

export type Stage = "preparing" | "rendering" | "finishing";

export interface RenderHandle {
  /** Stops the render and rejects the promise with `CANCELLED`. */
  cancel(): void;
  done: Promise<{ blob: Blob; format: VideoFormat; seconds: number }>;
}

export const CANCELLED = "cancelled";

/**
 * Height of the exported frame.
 *
 * 1080 where there is room for it. A phone encoding 1080p in real time
 * while also running the portrait's WebGL will drop frames and heat up, so
 * narrow viewports get 720 — which is still more than the picture needs to
 * survive being sent to someone.
 */
function exportHeight(): number {
  if (typeof window === "undefined") return 1080;
  const small = window.innerWidth < 820 || navigator.hardwareConcurrency <= 4;
  return small ? 720 : 1080;
}

export function renderFilm(
  opts: FilmOptions,
  onProgress: (stage: Stage, fraction: number) => void,
): RenderHandle {
  let stop: (() => void) | null = null;
  let cancelled = false;

  const done = (async () => {
    const format = pickFormat();
    if (!format) {
      throw new Error(
        "This browser cannot record video. Chrome, Edge and Safari can; " +
          "Firefox needs a recent version.",
      );
    }

    onProgress("preparing", 0);
    const film = await Film.open(opts, exportHeight());
    if (cancelled) {
      film.dispose();
      throw new Error(CANCELLED);
    }

    try {
      // A zero frame rate means the canvas never emits on its own.
      const stream = film.canvas.captureStream(0);
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;

      const recorder = new MediaRecorder(stream, {
        mimeType: format.mime,
        videoBitsPerSecond: film.height >= 1000 ? 8_000_000 : 4_500_000,
      });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const ended = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () =>
          reject(new Error("The browser stopped recording partway through."));
      });

      // One frame before the recorder starts, so the file opens on the
      // composed picture rather than on whatever the canvas happened to
      // contain.
      film.draw(0);
      recorder.start();
      track.requestFrame();

      /*
        Captured at a fixed cadence rather than once per animation frame.

        Pushing a frame on every rAF looked right and produced a file whose
        timestamps were not strictly increasing: on a fast display two
        frames can land inside the same millisecond, and the muxer then
        writes two frames claiming the same moment. Players mostly cope;
        some do not, and "mostly" is not a thing to ship. Thirty a second
        also costs the encoder less, which matters on the phone.
      */
      const GAP = 1000 / 30;
      let began = performance.now();
      let shot = began;
      began = shot;

      await new Promise<void>((resolve, reject) => {
        let raf = 0;
        stop = () => {
          cancelAnimationFrame(raf);
          reject(new Error(CANCELLED));
        };
        const step = () => {
          if (cancelled) {
            cancelAnimationFrame(raf);
            reject(new Error(CANCELLED));
            return;
          }
          const now = performance.now();
          const t = (now - began) / 1000;
          const room = now - shot >= GAP - 1.5;

          if (t >= FILM_SECONDS) {
            // Hold the closing frame back until it has a timestamp of its
            // own, rather than stamping it on top of the one before.
            if (!room) {
              raf = requestAnimationFrame(step);
              return;
            }
            film.draw(FILM_SECONDS);
            track.requestFrame();
            resolve();
            return;
          }

          if (room) {
            film.draw(t);
            track.requestFrame();
            shot = now;
            onProgress("rendering", t / FILM_SECONDS);
          }
          raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      });

      onProgress("finishing", 1);
      recorder.stop();
      await ended;
      track.stop();

      const blob = new Blob(chunks, { type: format.mime.split(";")[0] });
      if (blob.size < 2048) {
        throw new Error(
          "The recording came back empty. This browser accepted the format " +
            "but did not write any video.",
        );
      }
      return { blob, format, seconds: FILM_SECONDS };
    } finally {
      film.dispose();
    }
  })();

  return {
    cancel() {
      cancelled = true;
      stop?.();
    },
    done,
  };
}

/** Hands the finished file to the browser's own download machinery. */
export function keep(blob: Blob, ext: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lovique-love-keepsake.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked late: Safari has been known to abandon the download if the URL
  // dies in the same tick as the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
