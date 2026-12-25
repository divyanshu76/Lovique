"use client";

/**
 * Looking for a song, choosing which part of it, and listening before settling.
 *
 * One window with two sides to it. The shelf stays as it was while a record is
 * on the player, so that going back is going back to the same place. Nothing is
 * settled by listening: only "Use This Song" is, and every other way out leaves
 * the gift with whatever song it had.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CATALOGUE, MOODS, matches, partOf, termsOf, type Cover, type Entry, type Licensed, type Mood } from "@/lib/music/catalogue";
import { CLIP, usualClip, type Clip } from "@/lib/music/clip";
import { ACCEPT, FILE, SongError, openFile, type Opened } from "@/lib/music/device";
import { MusicSound } from "@/lib/music/player";
import { PLAIN_COVER, type Song } from "@/lib/music/song";
import { PauseIcon, PlayIcon } from "@/components/extras/VoicePlayer";
import { ClipEditor } from "./ClipEditor";
import { SongCover } from "./SongCover";
import { Turntable, useMusic } from "./Turntable";

/** A whole song, from wherever it is, of which part can be chosen. */
interface Source {
  id: string;
  title: string;
  line: string;
  cover: Cover;
  seconds: number;
  heights: string;
  sync: boolean;
  where?: readonly string[];
  /** Only for one from this device. */
  opened?: Opened;
}
interface OnPlayer { source: Source; clip: Clip; sound: MusicSound; free: () => void }

const NONE: Licensed = {};
const fromLibrary = (e: Entry, licensed: Licensed): Source | null => {
  const terms = termsOf(e, licensed);
  return terms && { id: e.id, title: e.title, line: e.by, cover: e.cover, ...terms };
};
const fromDevice = (opened: Opened): Source => ({ ...opened, id: opened.file.name, cover: PLAIN_COVER, sync: false, opened });

function putOn(source: Source, clip: Clip, like?: MusicSound): OnPlayer {
  const { opened } = source;
  let made = "";
  // Cut only when it is to be heard: the part may be dragged about a good deal first.
  const src = opened ? () => (made = URL.createObjectURL(opened.hear(clip))) : partOf(source.id, clip);
  return { source, clip, sound: new MusicSound(src, clip.length, like), free: () => URL.revokeObjectURL(made) };
}

/** India, Nepal and Sri Lanka. */
function countries(codes: readonly string[]): string {
  const names = new Intl.DisplayNames("en", { type: "region" });
  return new Intl.ListFormat("en").format(codes.map((c) => names.of(c) ?? c));
}

export function SongLibrary({ value, mine: was, adjust, onUse, onClose }: {
  /** The gift's song as it stands, and whether they have said that it is theirs to share. */
  value: Song | null;
  mine: boolean;
  /** Open with that one already on the player. */
  adjust: boolean;
  onUse: (song: Song, mine: boolean) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  /** Null until the server has said. Until then nothing is said about any song either. */
  const [said, setLicensed] = useState<Licensed | null>(null);
  const licensed = said ?? NONE;
  const [asked, setAsked] = useState("");
  const [mood, setMood] = useState<Mood | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const [busy, setBusy] = useState<"opening" | "keeping" | null>(adjust ? "opening" : null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [player, setPlayer] = useState<OnPlayer | null>(null);

  // What is on the player now, for the ways out that no render follows.
  const now = useRef<OnPlayer | null>(null);
  const settled = useRef(false);
  const change = useCallback((next: OnPlayer | null) => {
    const last = now.current;
    now.current = next;
    last?.sound.reset();
    last?.free();
    setPlayer(next);
  }, []);

  const first = useRef({ value, was, adjust });
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    let gone = false;
    const had = first.current.adjust ? first.current.value : null;
    const known = fetch("/api/music", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((answer: { licensed?: Licensed } | null) => answer?.licensed ?? {})
      // Not knowing is the same as having none.
      .catch((): Licensed => ({}));
    void known.then((all) => !gone && setLicensed(all));
    const again = async () => {
      if (!had) return null;
      if (had.file) return fromDevice(await openFile(had.file));
      const entry = CATALOGUE.find((e) => e.id === had.id);
      return entry ? fromLibrary(entry, await known) : null;
    };
    void again().catch(() => null).then((source) => {
      if (gone || !had) return;
      setBusy(null);
      if (!source) return setTrouble("That song cannot be opened again just now. The gift still has it as it was.");
      setMine(first.current.was);
      change(putOn(source, had.clip));
    });
    return () => {
      gone = true;
      now.current?.sound.reset();
      now.current?.free();
    };
  }, [change]);

  /** Shut by the browser before it is taken away, which puts the focus back. */
  const shut = () => {
    box.current?.close();
    onClose();
  };
  /** Out, by whichever way. The song on the player is given up. */
  const leave = () => {
    if (!settled.current) change(null);
    settled.current = true;
    shut();
  };

  // --- from the shelf to the player and back
  const place = useRef({ top: 0, from: null as HTMLElement | null });
  const play = (source: Source) => {
    if (!now.current) place.current = { top: sheet.current?.scrollTop ?? 0, from: document.activeElement as HTMLElement | null };
    const next = putOn(source, usualClip(source.seconds), now.current?.sound);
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

  /** Another part of the same song. Whatever was playing was a part that is not chosen any more. */
  const cut = (clip: Clip) => {
    const last = now.current;
    if (last && (clip.start !== last.clip.start || clip.length !== last.clip.length)) change(putOn(last.source, clip, last.sound));
  };

  const ready = useMemo(() => CATALOGUE.filter((e) => termsOf(e, licensed)), [licensed]);
  const here = player && !player.source.opened ? ready.findIndex((e) => e.id === player.source.id) : -1;
  /** On to the next record. If the last was playing, so is this one. */
  const step = (by: number) => {
    const source = fromLibrary(ready[(here + by + ready.length) % ready.length], licensed);
    const { at } = now.current?.sound.now() ?? {};
    if (source) {
      const { sound } = play(source);
      if (at === "playing" || at === "loading") sound.toggle();
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy("opening");
    setTrouble(null);
    try {
      const opened = await openFile(file);
      // They may have shut the window while it was being opened.
      if (!settled.current && box.current) play(fromDevice(opened));
    } catch (err) {
      setTrouble(err instanceof SongError ? err.message : "That file could not be opened. Try an MP3 or M4A.");
    } finally {
      setBusy(null);
    }
  };

  const use = async () => {
    // Pressed twice, it is still chosen once.
    if (!player || settled.current || busy) return;
    const { source, clip, sound } = player;
    const { id, title, line, cover, sync, opened } = source;
    sound.hush();
    if (adjust && value && value.id === id && value.file === opened?.file && value.clip.start === clip.start && value.clip.length === clip.length && mine === was) return leave();
    let blob: Blob | undefined;
    if (opened) {
      setBusy("keeping");
      try {
        blob = await opened.keep(clip);
      } catch {
        setBusy(null);
        return setTrouble("That part could not be made ready. Try another part, or another file.");
      }
    }
    // They may have thought better of it in the meantime.
    if (settled.current) return;
    settled.current = true;
    change(null);
    const src = blob ? URL.createObjectURL(blob) : partOf(id, clip);
    onUse({ from: opened ? "device" : "library", id, clip, sync, blob, file: opened?.file, track: { title, line, src, seconds: clip.length, cover } }, mine);
    shut();
  };

  const shown = CATALOGUE.filter((e) => (!mood || e.moods.includes(mood)) && matches(e, asked));
  const playable = shown.filter((e) => ready.includes(e));
  const named = shown.filter((e) => !ready.includes(e));
  const opened = player?.source.opened;

  const card = (e: Entry) => {
    const source = fromLibrary(e, licensed);
    const chosen = value?.from === "library" && value.id === e.id;
    const open = told === e.id;
    return (
      <li key={e.id} className="song" data-can={source !== null} data-chosen={chosen}>
        <button
          type="button"
          className="song-card"
          disabled={!said}
          aria-expanded={source ? undefined : open}
          onClick={() => (source ? play(source).sound.toggle() : setTold(open ? null : e.id))}
        >
          <span className="song-sleeve"><SongCover cover={e.cover} /></span>
          <span className="song-words">
            <span className="song-title">{e.title}</span>
            <span className="song-film">{e.by}</span>
          </span>
          <span className="song-does">
            {chosen ? <span className="song-chosen">Chosen</span> : null}
            {source ? <span className="song-hear"><PlayIcon /><span>Preview</span></span> : <span className="song-own">{said ? "Use your own copy" : "\u00a0"}</span>}
          </span>
        </button>
        {open && !source ? (
          <div className="song-why" role="status">
            <p>We do not have permission to play this recording for you. If you have a copy that you may share, it can go in your gift from your device.</p>
            <button type="button" className="link" onClick={() => picker.current?.click()}>Choose from device</button>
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

          <input type="search" className="field songs-find" value={asked} onChange={(e) => setAsked(e.target.value.slice(0, 60))} placeholder="A song or a singer" aria-label="Search the songs" autoComplete="off" />
          <div className="songs-moods" role="group" aria-label="What kind of love song">
            {([null, ...(Object.keys(MOODS) as Mood[])]).map((m) => (
              <button key={m ?? "all"} type="button" aria-pressed={mood === m} onClick={() => setMood(m)}>{m ? MOODS[m] : "All"}</button>
            ))}
          </div>

          <div className="songs-own">
            <span className="songs-own-disc" aria-hidden="true"><SongCover cover={PLAIN_COVER} /></span>
            <div>
              <h3>Choose from device</h3>
              <p>WAV, MP3, M4A, AAC or OGG, up to {FILE.seconds / 60} minutes. You pick up to {CLIP.most} seconds of it, and only that part is sent with the gift.</p>
            </div>
            <Button variant="soft" className="btn-compact" disabled={busy !== null} onClick={() => picker.current?.click()}>{busy === "opening" ? "Opening\u2026" : "Choose a file"}</Button>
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
              <h3 id="songs-named" className="songs-shelf">{playable.length ? "Bring your own copy" : "The love songs"}</h3>
              <p className="songs-note" data-known={said !== null}>These recordings belong to their owners, so we cannot play them for you. A copy of your own that you may share can go in your gift.</p>
              <ul className="songs-list">{named.map(card)}</ul>
            </section>
          ) : null}
          {shown.length ? null : <p className="songs-none">No song like that here. If you have it as a file, choose it from your device.</p>}
        </div>

        {player ? (
          <div className="songs-player">
            <div className="how-head">
              <h2 id="song-on" ref={heading} tabIndex={-1}>Make it yours</h2>
              <button type="button" className="how-x" onClick={leave} aria-label="Close"><span aria-hidden="true">&times;</span></button>
            </div>
            <Turntable
              sound={player.sound}
              track={{ ...player.source, seconds: player.clip.length }}
              onPrev={here >= 0 && ready.length > 1 ? () => step(-1) : undefined}
              onNext={here >= 0 && ready.length > 1 ? () => step(1) : undefined}
            />
            <div className="songs-cut">
              {opened ? <p className="songs-file"><span>From your device</span>{opened.file.name}</p> : null}
              <ClipEditor seconds={player.source.seconds} heights={player.source.heights} clip={player.clip} sound={player.sound} onChange={cut} />
              <div className="clip-acts">
                <PreviewButton sound={player.sound} />
                <Button variant="quiet" onClick={() => cut(usualClip(player.source.seconds))}>Reset</Button>
              </div>
              {player.source.where ? <p className="songs-note">This song can only be played in {countries(player.source.where)}. Opened anywhere else, your gift will have no music.</p> : null}
              {opened ? (
                <label className="wrap-check">
                  <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                  <span>I made this recording, or I have permission to share it with the person this gift is for.</span>
                </label>
              ) : null}
              {trouble ? <p className="notice notice-bad" role="alert">{trouble}</p> : null}
              <div className="songs-acts">
                <Button variant="primary" onClick={() => void use()} disabled={busy !== null || (opened !== undefined && !mine)}>{busy === "keeping" ? "Getting it ready\u2026" : "Use This Song"}</Button>
                <Button variant="soft" onClick={adjust ? leave : back}>Cancel</Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}

/** The same music as the player's own key, said in words beside the part that will be heard. */
function PreviewButton({ sound }: { sound: MusicSound }) {
  const { at, on } = useMusic(sound);
  const going = at === "playing" || at === "loading";
  const press = () => {
    if (!on) sound.power(true);
    sound.toggle();
  };
  return <Button variant="soft" icon={going ? <PauseIcon /> : <PlayIcon />} onClick={press}>{going ? "Pause Preview" : "Play Preview"}</Button>;
}
