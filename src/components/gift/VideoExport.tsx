"use client";

/**
 * Keeping the film.
 *
 * The render runs in real time, for as long as the film is, so this is not a
 * button that does something invisible and then surprises you. It shows the
 * stage, the proportion done, and a way out, and it says which format the
 * file will be before you commit to waiting.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import {
  CANCELLED,
  keep,
  pickFormat,
  renderFilm,
  type Stage,
  type VideoFormat,
} from "@/lib/video/record";
import { FILM_SECONDS } from "@/lib/video/cut";
import type { FilmOptions } from "@/lib/video/film";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { FramingId } from "@/lib/framing";
import type { Song } from "@/lib/music/song";
import type { StyleMode } from "@/lib/typography-engine/types";

/*
  What this browser can write, worked out once.

  Asking during render would be wrong — MediaRecorder does not exist on the
  server, so the first client render has to agree with the server's. Asking
  in an effect means a second render on mount. useSyncExternalStore is the
  shape React provides for exactly this: a value that differs between server
  and client and never changes afterwards. The cache is what makes the
  snapshot referentially stable; without it React would loop.
*/
let cached: VideoFormat | null | undefined;
const FORMAT = {
  subscribe: () => () => {},
  client: () => {
    if (cached === undefined) cached = pickFormat();
    return cached;
  },
  server: () => null,
};

const WORDING: Record<Stage, string> = {
  preparing: "Laying out the words\u2026",
  rendering: "Filming your portrait\u2026",
  finishing: "Closing the file\u2026",
};

export function VideoExport({
  photo,
  crop,
  framing,
  colour,
  title,
  signature,
  song,
}: {
  photo: DecodedPhoto | null;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
  title: string;
  signature: string;
  /** The gift's song. Whether it may be in the film is a question of its own. */
  song: Song | null;
}) {
  const [wanted, setWanted] = useState(true);
  const score = song?.sync && wanted ? song.track.src : null;
  const format = useSyncExternalStore(FORMAT.subscribe, FORMAT.client, FORMAT.server);
  const [stage, setStage] = useState<Stage | null>(null);
  const [done, setDone] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const handle = useRef<ReturnType<typeof renderFilm> | null>(null);

  useEffect(() => () => handle.current?.cancel(), []);

  const start = useCallback(async () => {
    if (!photo) return;
    setFailed(null);
    setSaved(null);
    setDone(0);
    setStage("preparing");

    const opts: FilmOptions = { photo, crop, framing, colour, title, signature };
    const run = renderFilm(opts, (s, f) => {
      setStage(s);
      // Whole percents: the bar should not redraw the page thirty times a second.
      setDone(Math.round(f * 100) / 100);
    }, score);
    handle.current = run;

    try {
      const { blob, format: used } = await run.done;
      keep(blob, used.ext);
      setSaved(`lovique-love-keepsake.${used.ext}`);
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      if (why !== CANCELLED) setFailed(why);
    } finally {
      handle.current = null;
      setStage(null);
    }
  }, [photo, crop, framing, colour, title, signature, score]);

  const busy = stage !== null;

  if (typeof window !== "undefined" && !format) {
    return (
      <div className="film-box">
        <h3 className="label">Keep it as a video</h3>
        <p className="wrap-note">
          This browser cannot record video. Chrome, Edge and Safari can, and
          the gift link works here either way.
        </p>
      </div>
    );
  }

  return (
    <div className="film-box">
      <h3 className="label">Keep it as a video</h3>
      <p className="wrap-note">
        The portrait as you watched it: the first words, the picture gathering
        out of them, the slow look at the letters up close, and the whole of it
        again. About {Math.round(FILM_SECONDS)} seconds
        {format ? `, saved as ${format.label}` : ""}. It is filmed in real time,
        so keep this page open while it works.
      </p>

      {busy ? (
        <>
          <div
            className="film-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(done * 100)}
            aria-label="Rendering your video"
          >
            <span style={{ transform: `scaleX(${Math.max(0.02, done)})` }} />
          </div>
          <p className="film-stage" aria-live="polite">
            {WORDING[stage]} {Math.round(done * 100)}%
          </p>
          <Button
            variant="quiet"
            className="btn-compact"
            onClick={() => handle.current?.cancel()}
          >
            Stop
          </Button>
        </>
      ) : (
        <>
          {saved ? (
            <p className="film-stage" aria-live="polite">
              Saved as <strong>{saved}</strong>. Check your downloads.
            </p>
          ) : null}
          {failed ? (
            <p className="film-stage film-bad" role="alert">
              {failed}
            </p>
          ) : null}
          {song?.sync ? (
            <label className="wrap-check film-song">
              <input type="checkbox" checked={wanted} onChange={(e) => setWanted(e.target.checked)} />
              <span>Include the soundtrack, &ldquo;{song.track.title}&rdquo;</span>
            </label>
          ) : song ? (
            <p className="wrap-note">
              The video will be silent. &ldquo;{song.track.title}&rdquo; plays in the gift, but putting a song in a
              video needs a separate licence that we {song.from === "device" ? "cannot confirm for your own files" : "do not have for it"}.
            </p>
          ) : null}
          <Button
            variant="primary"
            onClick={start}
            disabled={!photo}
            className="w-full"
          >
            {failed ? "Try again" : saved ? "Make another" : "Download video"}
          </Button>
          {!photo ? (
            <p className="wrap-note">Choose a photograph first.</p>
          ) : null}
        </>
      )}
    </div>
  );
}
