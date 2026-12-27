"use client";

/**
 * The song while a gift is opened: the record player, with a place of its own
 * beside what is being read or looked at, or over it where there is one column.
 *
 * There is one of it, from the moment the envelope is touched until the page is
 * left, and it never moves to another place in the page. That is for Spotify's
 * card, which is under the record where Spotify plays the song: a browser that
 * is made to move a frame begins it again.
 *
 * If the browser would not let the song begin by itself, the keys give way to
 * one thing to press. It never tries again on its own.
 */
import { Button } from "@/components/ui/Button";
import { PlayIcon } from "@/components/extras/VoicePlayer";
import { SpotifySound, type MusicSound } from "@/lib/music/player";
import type { Soundtrack } from "@/lib/music/song";
import { SpotifySeat } from "./SpotifyCard";
import { Turntable, useMusic } from "./Turntable";

export function GiftPlayer({ sound, track }: { sound: MusicSound; track: Soundtrack }) {
  const { at } = useMusic(sound);
  const theirs = sound instanceof SpotifySound ? sound : null;
  return (
    <section className="gift-player" data-at={at} data-spot={theirs !== null} aria-label="The song">
      <Turntable
        sound={sound}
        track={track}
        ask={at !== "blocked" ? null : (
          <div className="melody">
            <p role="status">{theirs ? "Your browser is waiting for you. Press here, or on Spotify\u2019s card." : "A little melody is waiting for you."}</p>
            <div className="melody-acts">
              <Button variant="primary" className="btn-compact" icon={<PlayIcon />} onClick={sound.toggle}>Tap to Play</Button>
              <button type="button" className="link" onClick={sound.later}>Not now</button>
            </div>
          </div>
        )}
      />
      {theirs ? <SpotifySeat sound={theirs} /> : null}
    </section>
  );
}
