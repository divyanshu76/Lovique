/**
 * Recording a voice, with the browser's own recorder.
 *
 * The microphone is opened by a press and by nothing else, and it is let go of
 * the moment there is no more to record: every way out of here, the good ones
 * and the bad ones, goes through `release`. What is recorded is held in this
 * tab until the gift is sent.
 *
 * It is a plain object with a listener rather than a hook, because a recording
 * is something that happens in the world. It should not depend on what gets
 * drawn again, or how often.
 */
import { clearFloor } from "@/lib/audio/sound";
import { VOICE, type Recording } from "@/lib/gift/extras";

export type RecorderState =
  | { at: "idle" | "asking" | "finishing"; trouble: string | null }
  | { at: "recording" | "paused"; seconds: number; levels: number[]; trouble: string | null };

/**
 * AAC first, wherever it can be made, because everything can play it. The
 * others are what Firefox and older Chromes have; a very old iPhone may not be
 * able to open those, and the player says so if it comes to that.
 */
const KINDS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];

export function recordable(): string | null {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") return null;
  // Absent on a page that is not secure, as well as in old browsers.
  if (!navigator.mediaDevices?.getUserMedia) return null;
  return KINDS.find((k) => MediaRecorder.isTypeSupported(k)) ?? null;
}

const TROUBLE: Record<string, string> = {
  NotAllowedError: "The microphone is blocked for this site. Allow it from the icon beside the address, then try again.",
  SecurityError: "The microphone is blocked for this site. Allow it from the icon beside the address, then try again.",
  NotFoundError: "No microphone was found. Plug one in, then try again.",
  NotReadableError: "Another app is using the microphone. Close it, then try again.",
};
const TICK = 100;

export class VoiceRecorder {
  private state: RecorderState = { at: "idle", trouble: null };
  private heard = new Set<() => void>();
  private stream: MediaStream | null = null;
  private media: MediaRecorder | null = null;
  private room: AudioContext | null = null;
  private timer = 0;
  private parts: Blob[] = [];
  private levels: number[] = [];
  /** Time recorded before the last pause, and when it was last taken up again. */
  private before = 0;
  private since = 0;
  /** Goes up whenever a recording is given up on, so that its late news is ignored. */
  private turn = 0;

  private onDone: (r: Recording) => void = () => {};
  /** Who the finished recording goes to. */
  giveTo = (fn: (r: Recording) => void) => void (this.onDone = fn);

  now = () => this.state;
  listen = (fn: () => void) => {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  };
  private say(state: RecorderState) {
    this.state = state;
    for (const fn of this.heard) fn();
  }

  async start() {
    if (this.state.at !== "idle") return;
    // Or the microphone would hear it.
    clearFloor();
    const kind = recordable();
    if (!kind) return this.say({ at: "idle", trouble: "This browser cannot record sound." });
    const turn = ++this.turn;
    this.say({ at: "asking", trouble: null });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      // Permission can take a minute to be given, and they may have left.
      if (turn !== this.turn) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream;
      this.parts = [];
      this.levels = [];
      this.before = 0;
      const media = new MediaRecorder(stream, { mimeType: kind, audioBitsPerSecond: VOICE.bitrate });
      this.media = media;
      media.ondataavailable = (e) => void (e.data.size && this.parts.push(e.data));
      media.onerror = () => turn === this.turn && this.stop("The recording was interrupted. What came before is kept.");
      media.onstop = () => turn === this.turn && this.finish(media.mimeType || kind);
      stream.getAudioTracks()[0].onended = () => turn === this.turn && this.stop("The microphone was disconnected. What came before is kept.");
      document.addEventListener("visibilitychange", this.away);
      this.listenIn(stream);
      // In pieces, so that being cut off costs a second and not all of it.
      media.start(1000);
      this.since = performance.now();
      this.tick();
      this.timer = window.setInterval(this.tick, TICK);
    } catch (err) {
      if (turn !== this.turn) return;
      this.release();
      this.say({ at: "idle", trouble: TROUBLE[(err as Error).name] ?? "The recording could not be started. Try again." });
    }
  }

  pause = (why: string | null = null) => {
    if (this.state.at !== "recording" || this.media?.state !== "recording") return;
    this.media.pause();
    this.before = this.length();
    this.since = 0;
    this.say({ at: "paused", seconds: this.before, levels: this.levels, trouble: why });
  };

  resume = () => {
    if (this.state.at !== "paused" || this.media?.state !== "paused") return;
    this.media.resume();
    void this.room?.resume();
    this.since = performance.now();
    this.tick();
  };

  /** Finished, whether or not they meant to be. */
  stop = (why: string | null = null) => {
    if (this.state.at !== "recording" && this.state.at !== "paused") return;
    this.before = this.length();
    this.since = 0;
    window.clearInterval(this.timer);
    this.say({ at: "finishing", trouble: why });
    if (this.media && this.media.state !== "inactive") this.media.stop();
    else this.finish(this.media?.mimeType ?? "");
  };

  /** Throw away whatever is going on. Safe at any time. */
  cancel = () => {
    this.turn++;
    if (this.media && this.media.state !== "inactive") this.media.stop();
    this.release();
    this.say({ at: "idle", trouble: null });
  };

  private finish(kind: string) {
    const why = this.state.trouble;
    const blob = new Blob(this.parts, { type: kind.split(";")[0] });
    const seconds = Math.min(VOICE.seconds, this.before);
    this.release();
    if (blob.size === 0 || seconds < 0.6) return this.say({ at: "idle", trouble: "That was too short to hear. Try again." });
    if (blob.size > VOICE.bytes) return this.say({ at: "idle", trouble: "That recording is too large to send. Try a shorter one." });
    this.say({ at: "idle", trouble: why });
    this.onDone({ blob, url: URL.createObjectURL(blob), seconds, peaks: barsOf(this.levels) });
  }

  private release() {
    window.clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.away);
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    void this.room?.close().catch(() => {});
    this.stream = this.media = this.room = null;
    this.parts = [];
  }

  /** Behind another app a phone stops listening, so say so and wait for them. */
  private away = () => {
    if (document.hidden) this.pause("Paused while you were away.");
  };

  private length = () => this.before + (this.since ? (performance.now() - this.since) / 1000 : 0);

  private loud: () => number = () => 0;
  private listenIn(stream: MediaStream) {
    this.room = new AudioContext();
    const ear = this.room.createAnalyser();
    ear.fftSize = 1024;
    this.room.createMediaStreamSource(stream).connect(ear);
    const wave = new Float32Array(ear.fftSize);
    this.loud = () => {
      ear.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const v of wave) sum += v * v;
      // Loudness is felt in proportion and not in amounts, so a quiet voice shows.
      return Math.min(1, Math.sqrt(Math.sqrt(sum / wave.length)) * 1.6);
    };
  }

  private tick = () => {
    if (!this.since) return;
    const seconds = this.length();
    this.levels = [...this.levels, this.loud()];
    this.say({ at: "recording", seconds: Math.min(seconds, VOICE.seconds), levels: this.levels, trouble: null });
    if (seconds >= VOICE.seconds) this.stop("That is as long as a recording can be.");
  };
}

/** However long it was, the same number of bars, the tallest of them full height. */
export function barsOf(levels: number[]): number[] {
  if (!levels.length) return [];
  const bars = Array.from({ length: VOICE.bars }, (_, i) => {
    const from = Math.floor((i * levels.length) / VOICE.bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / VOICE.bars));
    return Math.max(...levels.slice(from, to));
  });
  const most = Math.max(...bars, 0.05);
  return bars.map((b) => Math.round((b / most) * 100));
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds + 0.05));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
