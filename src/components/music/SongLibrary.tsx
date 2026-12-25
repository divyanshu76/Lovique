"use client";

/**
 * Looking for a song, and listening to it before it is chosen.
 *
 * One window with two sides to it. The shelf stays as it was while a record is
 * on the player, so that going back is going back to the same place. Nothing is
 * settled by listening: only "Use this song" is, and every other way out leaves
 * the gift with whatever song it had.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CATALOGUE, MOODS, asAgreed, matches, type Entry, type Mood, type Terms } from "@/lib/music/catalogue";
import { ACCEPT, SongError, letGo, mayNotTravel, songFrom } from "@/lib/music/device";
import { MusicSound } from "@/lib/music/player";
import { MUSIC, songOf, type Song } from "@/lib/music/song";
import { PlayIcon } from "@/components/extras/VoicePlayer";
import { SongCover } from "./SongCover";
import { Turntable } from "./Turntable";

interface OnPlayer { song: Song; sound: MusicSound }
const putOn = (song: Song): OnPlayer => ({ song, sound: new MusicSound(song.track.src, song.track.seconds) });

/** India, Nepal and Sri Lanka. */
function countries(codes: readonly string[]): string {
  const names = new Intl.DisplayNames("en", { type: "region" });
  return new Intl.ListFormat("en").format(codes.map((c) => names.of(c) ?? c));
}

export function SongLibrary({ value, listen, onUse, onClose }: {
  /** The gift's song as it stands. */
  value: Song | null;
  /** Open with that one already on the player. */
  listen: boolean;
  onUse: (song: Song, mine: boolean) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [licensed, setLicensed] = useState<Record<string, Terms>>({});
  const [asked, setAsked] = useState("");
  const [mood, setMood] = useState<Mood | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [player, setPlayer] = useState<OnPlayer | null>(() => (listen && value ? putOn(value) : null));

  // What is on the player now, for the ways out that no render follows.
  const now = useRef(player);
  const settled = useRef(false);
  const change = useCallback((next: OnPlayer | null) => {
    const last = now.current;
    now.current = next;
    last?.sound.reset();
    // The gift's own song is still the gift's, whatever is listened to here.
    if (last && last.song !== value && last.song !== next?.song) letGo(last.song);
    setPlayer(next);
  }, [value]);

  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    let gone = false;
    fetch("/api/music", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((said: { licensed?: Record<string, Terms> } | null) => !gone && said?.licensed && setLicensed(said.licensed))
      // Not knowing is the same as having none. The site's own are there either way.
      .catch(() => {});
    return () => {
      gone = true;
      now.current?.sound.reset();
    };
  }, []);

  /** Shut by the browser before it is taken away, which puts the focus back. */
  const shut = () => {
    box.current?.close();
    onClose();
  };
  /** Out, by whichever way. The song on the player is given up unless it was kept. */
  const leave = () => {
    if (!settled.current) change(null);
    settled.current = true;
    shut();
  };

  // --- from the shelf to the player and back
  const place = useRef({ top: 0, from: null as HTMLElement | null });
  const play = (song: Song) => {
    const next = putOn(song);
    if (!now.current) place.current = { top: sheet.current?.scrollTop ?? 0, from: document.activeElement as HTMLElement | null };
    change(next);
    setMine(false);
    setTrouble(null);
    return next;
  };
  const back = () => {
    change(null);
    requestAnimationFrame(() => {
      if (sheet.current) sheet.current.scrollTop = place.current.top;
      const to = place.current.from;
      (to?.isConnected ? to : sheet.current?.querySelector<HTMLElement>(".songs-find"))?.focus({ preventScroll: true });
    });
  };
  const onDeck = player !== null;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!onDeck) return;
    if (sheet.current) sheet.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [onDeck]);

  const songFor = useCallback((e: Entry) => songOf(e, licensed), [licensed]);
  const all = useMemo(() => CATALOGUE.map((e) => asAgreed(e, licensed)), [licensed]);
  const ready = useMemo(() => all.filter((e) => songFor(e)), [all, songFor]);
  const here = player?.song.from === "library" ? ready.findIndex((e) => e.id === player.song.id) : -1;
  /** On to the next record. If the last was playing, so is this one. */
  const step = (by: number) => {
    const song = songFor(ready[(here + by + ready.length) % ready.length]);
    const { at } = now.current?.sound.now() ?? {};
    if (song) {
      const { sound } = play(song);
      if (at === "playing" || at === "loading") sound.toggle();
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setTrouble(null);
    try {
      const song = await songFrom(file);
      // They may have shut the window while it was being opened.
      if (settled.current || !box.current) letGo(song);
      else play(song);
    } catch (err) {
      setTrouble(err instanceof SongError ? err.message : "That file could not be opened. Try an MP3 or M4A.");
    } finally {
      setBusy(false);
    }
  };

  const use = () => {
    // Pressed twice, it is still chosen once.
    if (!player || settled.current) return;
    settled.current = true;
    player.sound.reset();
    onUse(player.song, mine);
    shut();
  };

  const shown = all.filter((e) => (!mood || e.moods.includes(mood)) && matches(e, asked));
  const playable = shown.filter((e) => ready.includes(e));
  const named = shown.filter((e) => !ready.includes(e));
  const file = player?.song.from === "device";
  const kept = player !== null && player.song === value;
  const where = player?.song.from === "library" ? licensed[player.song.id]?.where : undefined;

  const card = (e: Entry) => {
    const song = songFor(e);
    const chosen = value?.from === "library" && value.id === e.id;
    const open = told === e.id;
    return (
      <li key={e.id} className="song" data-can={song !== null} data-chosen={chosen}>
        <button
          type="button"
          className="song-card"
          aria-expanded={song ? undefined : open}
          onClick={() => (song ? play(song).sound.toggle() : setTold(open ? null : e.id))}
        >
          <span className="song-sleeve"><SongCover cover={e.cover} /></span>
          <span className="song-words">
            <span className="song-title">{e.title}</span>
            <span className="song-film">{e.film ?? "A LOVIQUE original"}</span>
            {e.film ? <span className="song-by">{e.by}</span> : null}
          </span>
          <span className="song-does">
            {chosen ? <span className="song-chosen">Chosen</span> : null}
            {song ? <span className="song-hear"><PlayIcon /><span>Preview</span></span> : <span className="song-not">Not available to play</span>}
          </span>
        </button>
        {open && !song ? (
          <div className="song-why" role="status">
            <p>We do not have the rights to play this recording, so it is here by name only. If you have a copy that you may share, choose it from your device.</p>
            <button type="button" className="link" onClick={() => picker.current?.click()}>Choose from your device</button>
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <dialog ref={box} className="how songs" onClose={leave} onClick={(e) => e.target === box.current && leave()} aria-labelledby={onDeck ? "song-on" : "songs-title"}>
      <div className="how-sheet songs-sheet" ref={sheet} data-deck={onDeck}>
        <input ref={picker} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Choose a song from your device" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />

        <div hidden={onDeck}>
          <div className="how-head">
            <div>
              <h2 id="songs-title">Choose Your Love Song</h2>
              <p className="songs-sub">Some feelings deserve their own melody.</p>
            </div>
            <button type="button" className="how-x" onClick={leave} aria-label="Close"><span aria-hidden="true">&times;</span></button>
          </div>

          <input type="search" className="field songs-find" value={asked} onChange={(e) => setAsked(e.target.value.slice(0, 60))} placeholder="A song, a film or a singer" aria-label="Search the songs" autoComplete="off" />
          <div className="songs-moods" role="group" aria-label="What kind of love song">
            {([null, ...(Object.keys(MOODS) as Mood[])]).map((m) => (
              <button key={m ?? "all"} type="button" aria-pressed={mood === m} onClick={() => setMood(m)}>{m ? MOODS[m] : "All"}</button>
            ))}
          </div>

          <div className="songs-own">
            <div>
              <h3>Choose from Your Device</h3>
              <p>MP3, M4A, OGG or WebM, up to {MUSIC.seconds} seconds and {MUSIC.bytes / 1024 / 1024} MB. It stays on this device until you send the gift.</p>
            </div>
            <Button variant="soft" className="btn-compact" disabled={busy} onClick={() => picker.current?.click()}>{busy ? "Opening\u2026" : "Choose a file"}</Button>
            {trouble ? <p className="notice notice-bad" role="alert">{trouble}</p> : null}
          </div>

          <p className="sr-only" role="status">{shown.length} {shown.length === 1 ? "song" : "songs"}</p>
          {playable.length ? (
            <section aria-labelledby="songs-ready">
              <h3 id="songs-ready" className="songs-shelf">Ready to play</h3>
              <ul className="songs-list">{playable.map(card)}</ul>
            </section>
          ) : null}
          {named.length ? (
            <section aria-labelledby="songs-named">
              <h3 id="songs-named" className="songs-shelf">Bollywood love songs</h3>
              <p className="songs-note">Listed by name. These recordings belong to their labels, and we will not play one without permission.</p>
              <ul className="songs-list">{named.map(card)}</ul>
            </section>
          ) : null}
          {shown.length ? null : <p className="songs-none">No song like that here. If you have it as a file, choose it from your device.</p>}
        </div>

        {player ? (
          <div className="songs-player">
            <div className="how-head">
              <h2 id="song-on" ref={heading} tabIndex={-1}>{kept ? "Your song" : "Have a listen"}</h2>
              <button type="button" className="how-x" onClick={leave} aria-label="Close"><span aria-hidden="true">&times;</span></button>
            </div>
            <Turntable
              sound={player.sound}
              track={player.song.track}
              onPrev={here >= 0 && ready.length > 1 ? () => step(-1) : undefined}
              onNext={here >= 0 && ready.length > 1 ? () => step(1) : undefined}
            />
            {file && player.song.track.cover.art ? <p className="songs-note">The picture inside the file is shown to you and is not sent. They will see a LOVIQUE label.</p> : null}
            {where ? <p className="songs-note">This song can only be played in {countries(where)}. Opened anywhere else, your gift will have no music.</p> : null}
            {file && mayNotTravel(player.song.blob?.type ?? "") ? <p className="songs-note">Some phones cannot play this kind of file. An MP3 or M4A plays on all of them.</p> : null}
            {file && !kept ? (
              <label className="wrap-check">
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                <span>I made this recording, or I have permission to share it with the person this gift is for.</span>
              </label>
            ) : null}
            <div className="songs-acts">
              <Button variant="primary" onClick={use} disabled={file && !kept && !mine}>{kept ? "Keep this song" : "Use this song"}</Button>
              <Button variant="soft" onClick={back}>Change song</Button>
              <Button variant="quiet" onClick={listen && kept ? leave : back}>Cancel</Button>
            </div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
