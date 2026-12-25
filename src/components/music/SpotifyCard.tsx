"use client";

/**
 * Spotify's own card, and what is said beside it.
 *
 * It is shown as Spotify makes it. Nothing of ours is laid on it, and it stays
 * where it can be seen for as long as it is heard.
 */
import { useEffect, useRef } from "react";
import { PauseIcon, PlayIcon } from "@/components/extras/VoicePlayer";
import type { SpotifySound } from "@/lib/music/player";
import type { Soundtrack } from "@/lib/music/song";
import { useMusic } from "./Turntable";
import { Vinyl } from "./Vinyl";

export function SpotifySeat({ sound }: { sound: SpotifySound }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => sound.seat(place.current!), [sound]);
  return <div className="spot-seat" ref={place} />;
}

const out = { target: "_blank", rel: "noopener" } as const;
/** What anybody has to be told before Spotify is sent for. */
export function SpotifyTerms({ doing }: { doing: string }) {
  return (
    <p className="spot-terms">
      {doing}, you agree to <a href="https://www.spotify.com/legal/end-user-agreement/" {...out}>Spotify&rsquo;s terms</a> and{" "}
      <a href="https://www.spotify.com/legal/privacy-policy/" {...out}>privacy policy</a>. See also <a href="/privacy" {...out}>ours</a>.
    </p>
  );
}

/** While a gift is open: the record and its keys, and Spotify's card under them. */
export function SpotifyDock({ sound, track }: { sound: SpotifySound; track: Soundtrack }) {
  const { at, trouble } = useMusic(sound);
  const going = at === "playing" || at === "loading";
  return (
    <section className="spot-dock" aria-label={`The song: ${track.title}`}>
      <div className="spot-bar">
        <span className="spot-disc" aria-hidden="true"><Vinyl cover={track.cover} turning={at === "playing"} /></span>
        <p className="spot-name">
          <span>{track.title}</span>
          <span>{track.line}</span>
        </p>
        <button type="button" className="tt-key" onClick={sound.toggle} aria-label={`${going ? "Pause" : "Play"} the music, ${track.title}`}>{going ? <PauseIcon /> : <PlayIcon />}</button>
        <button type="button" className="tt-key spot-x" onClick={sound.away} aria-label="Stop the music and put it away"><span aria-hidden="true">&times;</span></button>
      </div>
      <SpotifySeat sound={sound} />
      {trouble ? <p className="spot-says" role="status">{trouble}</p> : null}
    </section>
  );
}
