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
 * the wall clock, and what is drawn is always one of the film's own numbered
 * moments — the one that is due — so a slow machine skips some instead of
 * producing a stretched and different film.
 */

import { hushScenery } from "@/lib/render/pulse";
import { Film, type FilmOptions } from "./film";
import { FILM_FPS, FILM_FRAMES, FILM_SECONDS } from "./cut";
import { Score } from "./score";

/** Tried in order. The first the browser admits to is the one used. */
const CODECS = [
  // High profile first: small letters in motion are the hardest thing there is
  // to compress, and it keeps more of them in the same number of bytes.
  { mime: "video/mp4;codecs=avc1.640028", ext: "mp4", label: "MP4 (H.264)" },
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

/** The same file with room in it for a song, or null if this browser cannot. */
export function withSound(format: VideoFormat): VideoFormat | null {
  const video = format.mime;
  const kinds = format.ext === "mp4" ? ["mp4a.40.2", "opus"] : ["opus"];
  for (const kind of kinds) {
    const mime = video.includes("codecs=") ? `${video},${kind}` : video;
    try {
      if (MediaRecorder.isTypeSupported(mime)) return { ...format, mime };
    } catch {
      // As above.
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
 * The shorter side of the film: 1080, or 720 on a device that cannot keep up.
 *
 * It is found out and not guessed. The film is opened large and timed, and only
 * if its own frames take too much of a thirtieth of a second, with an encoder
 * still to be fed out of the same thirtieth, is it opened again smaller.
 */
const LARGE = 1080;
const SMALL = 720;
const TOO_SLOW = 14;

async function openFilm(opts: FilmOptions, stopped: () => boolean): Promise<Film> {
  if (navigator.hardwareConcurrency > 4) {
    const film = await Film.open(opts, LARGE).catch(() => null);
    if (film) {
      film.warmUp();
      // A second look before settling for less: a machine that has only just
      // been asked can be slow for a moment and quick from then on.
      for (let look = 0; look < 2; look++) {
        if (stopped() || film.pace() < TOO_SLOW) return film;
        await new Promise((r) => setTimeout(r, 400));
      }
      film.dispose();
    }
  }
  const film = await Film.open(opts, SMALL);
  film.warmUp();
  return film;
}

/**
 * Resolves once the encoder is really taking frames.
 *
 * `start()` returns at once, but a hardware encoder can need more than a
 * second before it accepts anything, and what it is given meanwhile is held
 * back or lost. The `start` event is what says it is ready.
 */
function rolling(tape: MediaRecorder, track: CanvasCaptureMediaStreamTrack, atMost: number) {
  return new Promise<void>((resolve) => {
    let feed = 0;
    const go = () => {
      clearInterval(feed);
      clearTimeout(limit);
      resolve();
    };
    // Not every browser says so. None of them should be waited on for ever.
    const limit = setTimeout(go, atMost);
    tape.addEventListener("start", go, { once: true });
    tape.start();
    track.requestFrame();
    feed = window.setInterval(() => track.requestFrame(), 100);
  });
}

/** Run the encoder until it is awake, and throw the result away. */
async function rehearse(stream: MediaStream, track: CanvasCaptureMediaStreamTrack, options: MediaRecorderOptions) {
  try {
    const tape = new MediaRecorder(stream, options);
    await rolling(tape, track, 3000);
    await new Promise<void>((resolve) => {
      tape.onstop = () => resolve();
      setTimeout(resolve, 1500);
      tape.stop();
    });
  } catch {
    // Only a rehearsal. If there is something wrong the real one will say so.
  }
}

export function renderFilm(
  opts: FilmOptions,
  onProgress: (stage: Stage, fraction: number) => void,
  /** Where the song is, for a film with one. Only one that may be used so. */
  song: string | null = null,
): RenderHandle {
  let stop: (() => void) | null = null;
  let cancelled = false;
  const ears = song ? new AudioContext() : null;

  const done = (async () => {
    const silent = pickFormat();
    const format = silent && ears ? withSound(silent) : silent;
    if (silent && !format) {
      void ears?.close();
      throw new Error("This browser cannot put a song in a video. Leave the song out, or make it in Chrome or Edge.");
    }
    if (!format) {
      void ears?.close();
      throw new Error(
        "This browser cannot record video. Chrome, Edge and Safari can; " +
          "Firefox needs a recent version.",
      );
    }

    onProgress("preparing", 0);
    // The petals and butterflies wait: the encoder needs the machine.
    const release = hushScenery();
    let film: Film | null = null;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let onHide: (() => void) | null = null;

    try {
      const score = ears && song ? await Score.open(ears, song) : null;
      if (cancelled) throw new Error(CANCELLED);
      film = await openFilm(opts, () => cancelled);
      if (cancelled) throw new Error(CANCELLED);
      const movie = film;

      // A zero frame rate means the canvas never emits on its own.
      stream = film.canvas.captureStream(0);
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
      if (score) stream.addTrack(score.track);

      const options: MediaRecorderOptions = {
        mimeType: format.mime,
        // Enough for the letters to stay letters, and still a file that can
        // be sent in a message.
        videoBitsPerSecond: Math.round(film.width * film.height * FILM_FPS * 0.24),
        ...(score ? { audioBitsPerSecond: 160_000 } : {}),
      };

      // Everything involved is used once before it is needed, or it would all
      // wake up during the opening second and take that second with it.
      await rehearse(stream, track, options);
      if (cancelled) throw new Error(CANCELLED);

      const tape = (recorder = new MediaRecorder(stream, options));
      const chunks: BlobPart[] = [];
      tape.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const ended = new Promise<void>((resolve, reject) => {
        tape.onstop = () => resolve();
        tape.onerror = () =>
          reject(new Error("The browser stopped recording partway through."));
      });

      // One frame before the recorder starts, so the file opens on the
      // composed picture rather than on whatever the canvas happened to
      // contain.
      film.draw(0);
      // A frame asked for during the rehearsal can still be on its way. Let it
      // go by, or the film opens on two frames with one timestamp.
      await new Promise((r) => setTimeout(r, 90));
      await rolling(tape, track, 1200);

      /*
        Captured at a fixed cadence rather than once per animation frame.

        Pushing a frame on every rAF looked right and produced a file whose
        timestamps were not strictly increasing: on a fast display two
        frames can land inside the same millisecond, and the muxer then
        writes two frames claiming the same moment. Players mostly cope;
        some do not, and "mostly" is not a thing to ship. Thirty a second
        also costs the encoder less, which matters on the phone.
      */
      const GAP = 1000 / FILM_FPS;
      const last = FILM_FRAMES;
      let began = performance.now();
      let shot = began;
      let drawn = 0;
      score?.start(FILM_SECONDS);

      // A page in the background gets no frames, but a recorder keeps running:
      // the film would hold still for however long they were away and then
      // jump. So both the tape and the clock stop, and pick up together.
      let left = 0;
      onHide = () => {
        if (document.hidden) {
          left = performance.now();
          if (tape.state === "recording") tape.pause();
          score?.pause();
        } else if (left) {
          const away = performance.now() - left;
          began += away;
          shot += away;
          left = 0;
          if (tape.state === "paused") tape.resume();
          score?.resume();
        }
      };
      document.addEventListener("visibilitychange", onHide);
      if (document.hidden) onHide();

      await new Promise<void>((resolve, reject) => {
        let raf = 0;
        stop = () => {
          cancelAnimationFrame(raf);
          reject(new Error(CANCELLED));
        };
        const step = () => {
          raf = requestAnimationFrame(step);
          const now = performance.now();
          const due = Math.min(last, Math.floor((now - began) / GAP));
          // Never two within a few milliseconds of each other, or the muxer
          // may give them the same timestamp.
          if (left || due <= drawn || now - shot < GAP * 0.6) return;
          try {
            movie.draw(due / FILM_FPS);
          } catch (err) {
            cancelAnimationFrame(raf);
            reject(err);
            return;
          }
          track.requestFrame();
          drawn = due;
          shot = now;
          onProgress("rendering", due / last);
          if (due >= last) {
            cancelAnimationFrame(raf);
            // Give the closing frame a moment of its own before the tape stops.
            setTimeout(resolve, GAP * 2);
          }
        };
        raf = requestAnimationFrame(step);
      });
      if (cancelled) throw new Error(CANCELLED);

      onProgress("finishing", 1);
      tape.stop();
      await ended;

      const blob = new Blob(chunks, { type: format.mime.split(";")[0] });
      if (blob.size < 2048) {
        throw new Error(
          "The recording came back empty. This browser accepted the format " +
            "but did not write any video.",
        );
      }
      return { blob, format, seconds: FILM_SECONDS };
    } finally {
      if (onHide) document.removeEventListener("visibilitychange", onHide);
      if (recorder && recorder.state !== "inactive") recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
      film?.dispose();
      void ears?.close();
      release();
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
