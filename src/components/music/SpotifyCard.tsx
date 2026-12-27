"use client";

/**
 * Spotify's own card, and what is said beside it.
 *
 * It is shown as Spotify makes it. Nothing of ours is laid on it, and it stays
 * where it can be seen for as long as it is heard.
 */
import { useEffect, useRef } from "react";
import type { SpotifySound } from "@/lib/music/player";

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
