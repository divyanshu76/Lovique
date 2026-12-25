"use client";

/**
 * The song while a gift is being opened.
 *
 * A small record in the corner, turning while there is music, which can be
 * pressed at any time. If the browser would not begin by itself, a card says so
 * once and waits. It never tries again on its own.
 */
import { Button } from "@/components/ui/Button";
import { PauseIcon, PlayIcon } from "@/components/extras/VoicePlayer";
import type { MusicSound } from "@/lib/music/player";
import type { Soundtrack } from "@/lib/music/song";
import { useMusic } from "./Turntable";
import { Vinyl } from "./Vinyl";

export function GiftMusic({ sound, track, asks }: {
  sound: MusicSound;
  track: Soundtrack;
  /** Whether there is room to ask. Over the portrait there is not, and the player is below it. */
  asks: boolean;
}) {
  const { at, on, trouble } = useMusic(sound);
  const going = at === "playing" || at === "loading";
  const press = () => {
    // Pressing it while the switch is off is asking for music.
    if (!on) sound.power(true);
    const { at: then } = sound.now();
    if (on || (then !== "playing" && then !== "loading")) sound.toggle();
  };
  return (
    <div className="gift-music" data-at={at}>
      {at === "blocked" && asks ? (
        <div className="melody" role="group" aria-label={`The song: ${track.title}`}>
          <span className="melody-disc" aria-hidden="true"><Vinyl cover={track.cover} turning={false} /></span>
          <p role="status">A little melody is waiting for you.</p>
          <div className="melody-acts">
            <Button variant="primary" className="btn-compact" icon={<PlayIcon />} onClick={sound.toggle}>Play the music</Button>
            <button type="button" className="link" onClick={() => sound.power(false)}>Not now</button>
          </div>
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
