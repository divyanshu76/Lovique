"use client";

/** The gift's song, as it stands on the wrapping table. */
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { letGo } from "@/lib/music/device";
import type { Extras } from "@/lib/gift/extras";
import type { Song, Soundtrack } from "@/lib/music/song";
import { SongLibrary } from "./SongLibrary";
import { Vinyl } from "./Vinyl";

export function SongChoice({ value, onChange }: { value: Extras["music"]; onChange: (next: Extras["music"]) => void }) {
  const [open, setOpen] = useState<"shelf" | "player" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { song } = value;
  const set = (next: Song | null, mine: boolean) => {
    if (song !== next) letGo(song);
    onChange({ ...value, song: next, mine });
  };
  return (
    <div ref={box} className="song-choice" tabIndex={-1}>
      {song ? (
        <>
          <OnTheLabel track={song.track} />
          <div className="extra-acts">
            <Button variant="soft" className="btn-compact" onClick={() => setOpen("player")}>Listen</Button>
            <Button variant="soft" className="btn-compact" onClick={() => setOpen("shelf")}>Change song</Button>
            <Button variant="quiet" onClick={() => { set(null, false); box.current?.focus(); }}>Remove it</Button>
          </div>
          {song.from === "device" ? <p className="extra-about">It stays on this device until you send the gift, and is deleted with it.</p> : null}
        </>
      ) : (
        <>
          <Button variant="primary" className="w-full" onClick={() => setOpen("shelf")}>Choose a love song</Button>
          <p className="extra-about">It begins as they open your letter. If their browser waits to be asked, they press once.</p>
        </>
      )}
      {open ? (
        <SongLibrary
          value={song}
          listen={open === "player"}
          onUse={(next, mine) => {
            set(next, next === song ? value.mine : mine);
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
