"use client";

/** The gift's song, as it stands on the wrapping table. */
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Extras } from "@/lib/gift/extras";
import { exactly } from "@/lib/music/clip";
import type { Song, Soundtrack } from "@/lib/music/song";
import { SongLibrary } from "./SongLibrary";
import { Vinyl } from "./Vinyl";

export function SongChoice({ value, onChange }: { value: Extras["music"]; onChange: (next: Extras["music"]) => void }) {
  const [open, setOpen] = useState<"shelf" | "part" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { song } = value;
  const part = song?.from === "spotify" ? song.track.part : song?.clip;
  const set = (next: Song | null, mine: boolean) => {
    // A part cut from a file is held in memory until something else is chosen.
    if (song !== next && song?.blob) URL.revokeObjectURL(song.track.src);
    onChange({ ...value, song: next, mine });
  };
  return (
    <div ref={box} className="song-choice" tabIndex={-1}>
      {song ? (
        <>
          <OnTheLabel track={song.track} note={[song.track.line, part && `${exactly(part.start)} to ${exactly(part.start + part.length)}`, song.from === "spotify" && "on Spotify"].filter(Boolean).join(" \u00b7 ")} />
          <div className="extra-acts">
            <Button variant="soft" className="btn-compact" onClick={() => setOpen("part")}>Change the part</Button>
            <Button variant="soft" className="btn-compact" onClick={() => setOpen("shelf")}>Change song</Button>
            <Button variant="quiet" onClick={() => { set(null, false); box.current?.focus(); }}>Remove it</Button>
          </div>
          {song.from === "spotify" ? <p className="extra-about">Spotify plays it once they press play. {!song.track.part ? "They hear a preview of up to half a minute, or perhaps the whole song if they are signed in to Spotify." : song.track.part.of < 31 ? "They hear your part. If they are signed in to Spotify, it may be the whole song instead." : "They hear your part if they are signed in to Spotify, and a preview if not."}</p> : null}
          {song.from === "device" ? <p className="extra-about">The part you chose stays on this device until you send the gift, and is deleted with it.</p> : null}
        </>
      ) : (
        <>
          <Button variant="primary" className="w-full" onClick={() => setOpen("shelf")}>Choose a love song</Button>
          <p className="extra-about">Your own song begins as they open your letter. One from the list waits for them to press play.</p>
        </>
      )}
      {open ? (
        <SongLibrary
          value={song}
          mine={value.mine}
          adjust={open === "part"}
          onUse={(next, mine) => {
            set(next, mine);
            // The button that opened it may have gone.
            requestAnimationFrame(() => box.current?.focus({ preventScroll: true }));
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/** A small record with its name beside it. */
export function OnTheLabel({ track, note }: { track: Soundtrack; note?: string }) {
  return (
    <div className="on-label">
      <span className="on-label-disc" aria-hidden="true"><Vinyl cover={track.cover} turning={false} /></span>
      <span>
        <span className="song-title">{track.title}</span>
        <span className="song-film">{note ?? track.line}</span>
      </span>
    </div>
  );
}

export const SongIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.2" /><path d="M12 5.8a6.2 6.2 0 0 1 6.2 6.2" />
  </svg>
);
