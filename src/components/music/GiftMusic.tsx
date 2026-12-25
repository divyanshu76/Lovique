"use client";

/**
 * The song while a gift is being opened.
 *
 * A small record in the corner, turning while there is music, which can be
 * pressed at any time. If the browser would not begin by itself, a card says so
 * once and waits. It never tries again on its own.
 *
 * While the record player itself is on the screen it steps aside: it would be
 * the same thing twice, and on a phone it would lie on the words beside it.
 *
 * A song that Spotify plays has its card here instead of the small record, once
 * it has been asked for, and that never steps aside.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PauseIcon, PlayIcon } from "@/components/extras/VoicePlayer";
import { SpotifySound, type MusicSound } from "@/lib/music/player";
import type { Soundtrack } from "@/lib/music/song";
import { SpotifyDock, SpotifyTerms } from "./SpotifyCard";
import { useMusic } from "./Turntable";
import { Vinyl } from "./Vinyl";

export function GiftMusic({ sound, track, asks }: {
  sound: MusicSound;
  track: Soundtrack;
  /** Whether there is room to ask. Over the portrait there is not, and the player is below it. */
  asks: boolean;
}) {
  const { at, on, trouble } = useMusic(sound);
  const [aside, setAside] = useState(false);
  useEffect(() => {
    const player = asks ? null : document.querySelector(".gift-words .tt");
    if (!player) return;
    const watch = new IntersectionObserver(([seen]) => setAside(seen.isIntersecting), { threshold: 0.5 });
    watch.observe(player);
    return () => { watch.disconnect(); setAside(false); };
  }, [asks]);
  const going = at === "playing" || at === "loading";
  const theirs = sound instanceof SpotifySound ? sound : null;
  if (theirs?.out) return <div className="gift-music" data-at={at} data-spot="true"><SpotifyDock sound={theirs} track={track} /></div>;
  const press = () => {
    // Pressing it while the switch is off is asking for music.
    if (!on) sound.power(true);
    const { at: then } = sound.now();
    if (on || (then !== "playing" && then !== "loading")) sound.toggle();
  };
  return (
    <div className="gift-music" data-at={at} data-aside={aside}>
      {at === "blocked" && asks ? (
        <div className="melody" role="group" aria-label={`The song: ${track.title}`}>
          <span className="melody-disc" aria-hidden="true"><Vinyl cover={track.cover} turning={false} /></span>
          <p role="status">A little melody is waiting for you.</p>
          <div className="melody-acts">
            <Button variant="primary" className="btn-compact" icon={<PlayIcon />} onClick={sound.toggle}>Tap to Play</Button>
            <button type="button" className="link" onClick={sound.later}>Not now</button>
          </div>
          {theirs ? <SpotifyTerms doing="It plays on Spotify. By playing it" /> : null}
        </div>
      ) : (
        <button type="button" className="melody-mark" onClick={press} aria-label={`${going ? "Pause" : "Play"} the music, ${track.title}`} title={trouble ?? track.title}>
          <Vinyl cover={track.cover} turning={at === "playing"} />
          <span className="melody-badge" aria-hidden="true">{going ? <PauseIcon /> : <PlayIcon />}</span>
        </button>
      )}
    </div>
  );
}
