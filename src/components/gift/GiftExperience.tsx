"use client";

/**
 * Opening the letter.
 *
 * One GSAP timeline runs the whole thing, because every part of it waits on
 * the part before: the flap cannot lift until the wax gives, the letter cannot
 * come out until the flap is up, and the portrait must not begin until the
 * letter has been read.
 *
 * All three stages are mounted from the start and stacked on one grid cell, so
 * nothing is being built while something is being watched. The time a recipient
 * spends with the envelope is time the portrait engine can spend getting
 * ready; if it still is not ready when the letter is put down, the sequence
 * waits for it here rather than uncovering an empty frame.
 *
 * The timeline is keyed to a run counter and nothing else, so no state that
 * changes *during* the sequence can restart or cancel it. Everything it does is
 * an inline style over a stylesheet that describes the sealed envelope, so
 * going back to the beginning is a matter of taking those styles off.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { Envelope } from "@/components/envelope/Envelope";
import { Letter } from "@/components/envelope/Letter";
import { SecretReveal } from "@/components/extras/SecretReveal";
import { VoicePlayer } from "@/components/extras/VoicePlayer";
import { PortraitStage } from "@/components/live-preview/PortraitStage";
import { Button, ReplayIcon } from "@/components/ui/Button";
import { prefersStill } from "@/components/ui/motion";
import type { PortraitHandle } from "@/hooks/usePortrait";
import type { HiddenSecret, VoiceCard } from "@/lib/gift/extras";
import { shown, type GiftConfig } from "@/lib/gift/types";
import { VoiceSound } from "@/lib/voice/player";
import { soundOf } from "@/lib/music/player";
import type { Soundtrack } from "@/lib/music/song";
import { GiftPlayer } from "@/components/music/GiftPlayer";
import { SpotifyTerms } from "@/components/music/SpotifyCard";
import { PETAL } from "@/lib/reveal/coat";
import { TIMING } from "@/lib/typography-engine/timeline";

/**
 * Where to pick the portrait's own film up.
 *
 * TIMING.reveal[0] is the instant the words begin gathering out of the dark; a
 * little past it there is already something on the screen. Its first four
 * seconds are a word being typed over black, which is right when the page is
 * the picture and wrong when something has just been uncovered.
 */
const PICK_UP = TIMING.reveal[0] + 0.9;

/** Long enough to read it, short enough not to strand anyone who has. */
const readingTime = (text: string) => Math.min(15, Math.max(4, 2.2 + text.length / 19));

const TOUCHED = [
  "[data-envelope]", "[data-env-body]", "[data-env-ground]", "[data-letter]", "[data-seal]",
  "[data-flap]", ".flap-strip", ".env-front", ".env-inside", ".env-cast", ".env-hand",
  ".flap-dim", ".wax-whole", ".wax-shard", ".wax-under", ".wax-glint i",
  "[data-letter-stage]", "[data-letter-open]", "[data-letter-real]", "[data-letter-folds]",
  "[data-fold]", ".fold-shade", "[data-on]", "[data-portrait-stage]",
].join(",");

/** Stands in for the picture when there is not one: ready at once, and inert. */
const nothing = () => {};
const NO_PICTURE = {
  state: { ready: true, failed: null, still: false },
  sleep: nothing,
  playFrom: nothing,
  animate: nothing,
  replay: nothing,
};

type Phase = "sealed" | "opening" | "letter" | "waiting" | "portrait";

export function GiftExperience({
  gift,
  portrait,
  description,
  secret = null,
  voice = null,
  music = null,
  closed,
}: {
  gift: GiftConfig;
  /** Null when the link did not bring a photograph. Nothing takes its place. */
  portrait: PortraitHandle | null;
  /** What the picture is, for screen readers. */
  description: string;
  /** Words hidden in the portrait. Asked for only once they are looked for. */
  secret?: HiddenSecret | null;
  voice?: VoiceCard | null;
  /** Begins as the letter opens, if the browser allows it. */
  music?: Soundtrack | null;
  /** Whether the gift has been taken back or has run out since the page came. */
  closed?: () => Promise<boolean>;
}) {
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>("sealed");
  const root = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const entrance = useRef<gsap.core.Tween | null>(null);

  const { sleep, playFrom, animate, replay, state } = portrait ?? NO_PICTURE;
  // Read by the timeline when it gets there, not when it was built.
  const ready = useRef(false);
  useEffect(() => {
    ready.current = state.ready || state.failed !== null;
    if (ready.current && phase === "waiting") timeline.current?.play("on");
  }, [state.ready, state.failed, phase]);

  /**
   * The letter has been put down, by whoever is reading it or by the time to
   * read it running out. The only way past it: the picture turning up can end
   * the wait that this begins, and can never end the letter.
   */
  const told = useRef(false);
  const putDown = useCallback(() => {
    told.current = true;
    if (ready.current) {
      timeline.current?.play("on");
    } else {
      timeline.current?.pause();
      setPhase("waiting");
    }
  }, []);

  /*
    The voice has its own clock, and the timeline below never looks at it. It
    can go on talking while the letter is put down and the portrait gathers,
    which is rather the point of it.
  */
  const src = voice?.src ?? null;
  const sound = useMemo(() => (src ? new VoiceSound(src) : null), [src]);
  useEffect(() => () => sound?.reset(), [sound]);

  // One player for as long as the page is open. Leaving the page is lifting the needle.
  const tuneSrc = music?.src ?? null;
  const tuneLength = music?.seconds ?? 0;
  const spotify = music?.spotify, part = music?.part;
  const tune = useMemo(() => (tuneSrc ? soundOf({ src: tuneSrc, seconds: tuneLength, spotify, part }) : null), [tuneSrc, tuneLength, spotify, part]);
  useEffect(() => () => tune?.reset(), [tune]);

  // The server gives nothing more out once a gift has closed, but a sound is
  // most often all here by then. So from the first note on it is asked now and
  // again, except while nobody is looking or listening.
  useEffect(() => {
    const sounds = [sound, tune].filter((s) => s !== null);
    if (!closed || !sounds.length) return;
    let gone = false;
    const id = window.setInterval(async () => {
      const at = sounds.map((s) => s.now().at);
      if (!at.includes("playing") && (document.hidden || !at.some((a) => a === "loading" || a === "paused" || a === "ended"))) return;
      if (!(await closed()) || gone) return;
      window.clearInterval(id);
      for (const s of sounds) s.end();
    }, 10_000);
    return () => {
      gone = true;
      window.clearInterval(id);
    };
  }, [closed, sound, tune]);

  // Looking for the hidden message, which is a layer over the picture. Where
  // that layer cannot be seen through, the picture need not be drawn.
  const [seeking, setSeeking] = useState(false);
  const covered = seeking && secret !== null && secret.reveal !== "lens";
  useEffect(() => {
    if (!covered) return;
    sleep(true);
    return () => sleep(false);
  }, [covered, sleep]);
  const seek = useCallback(() => {
    setSeeking(true);
    root.current?.querySelector(".gift .stage-wrap")?.scrollIntoView({ block: "center", behavior: prefersStill() ? "instant" : "smooth" });
  }, []);

  const unseek = useCallback(() => {
    setSeeking(false);
    // Back to where they were, once it is there again.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(".secret-mark")?.focus({ preventScroll: true }));
  }, []);

  // Behind a sealed envelope the picture has nobody to perform for.
  useEffect(() => {
    if (run === 0) sleep(true);
  }, [run, sleep]);

  const wipe = useCallback(() => {
    const scope = root.current;
    if (scope) gsap.set(scope.querySelectorAll(TOUCHED), { clearProps: "all" });
  }, []);

  // --- arriving ---------------------------------------------------------------
  useLayoutEffect(() => {
    if (run !== 0 || !root.current || prefersStill()) return;
    const ctx = gsap.context(() => {
      entrance.current = gsap.from("[data-env-body]", {
        autoAlpha: 0,
        y: 54,
        rotationX: 26,
        rotationZ: -2.6,
        scale: 0.94,
        transformPerspective: 1300,
        duration: 1.5,
        ease: "power3.out",
        clearProps: "all",
      });
      gsap.from("[data-env-ground]", { opacity: 0, scale: 0.8, duration: 1.5, ease: "power2.out" });
    }, root);
    return () => ctx.revert();
  }, [run]);

  /** Where the envelope lay when it was touched. The record player comes, and it makes room. */
  const lay = useRef<DOMRect | null>(null);
  const open = useCallback(() => {
    // Inside the press itself, which is what most browsers want to have seen.
    // Pressing it a second time asks for nothing, since it only ever begins once.
    tune?.begin();
    lay.current = root.current?.querySelector(".env")?.getBoundingClientRect() ?? null;
    setRun((n) => (n === 0 ? 1 : n));
    setPhase((p) => (p === "sealed" ? "opening" : p));
  }, [tune]);

  const hasVoice = sound !== null;
  // --- opening ------------------------------------------------------------------
  useEffect(() => {
    const scope = root.current;
    if (run === 0 || !scope) return;
    told.current = false;
    const $ = <T extends Element = HTMLElement>(s: string) => scope.querySelector<T>(s)!;
    const top = scope.getBoundingClientRect().top + window.scrollY;
    const toTop = (behavior: ScrollBehavior) => window.scrollTo({ top, behavior });

    const reveal = () => {
      toTop("instant");
      sleep(false);
      playFrom(PICK_UP);
    };

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        defaults: { ease: "power2.inOut" },
        onComplete: () => setPhase("portrait"),
      });
      timeline.current = tl;

      if (prefersStill()) {
        // Everything arrives; nothing travels. And nothing moves on by itself:
        // the letter stays until it is put down.
        tl.to("[data-envelope]", { autoAlpha: 0, duration: 0.25, ease: "none" })
          .to("[data-letter-stage]", { autoAlpha: 1, duration: 0.3, ease: "none" })
          .add(() => setPhase("letter"))
          // Nothing may be called at "on". A pause does not stop what shares its
          // moment, so it would be called now, with the letter not yet read.
          .addPause()
          .addLabel("on")
          .to("[data-letter-stage]", { autoAlpha: 0, duration: 0.25, ease: "none" })
          .add(reveal)
          .to("[data-portrait-stage]", { autoAlpha: 1, duration: 0.3, ease: "none" });
        return;
      }

      toTop("smooth");
      const throwBy = (reach: number) => ({
        x: (_i: number, el: HTMLElement) => Math.cos(Number(el.dataset.bearing)) * reach,
        y: (_i: number, el: HTMLElement) => Math.sin(Number(el.dataset.bearing)) * reach,
      });
      const u = $("[data-seal]").offsetWidth / 100;
      // How far down it has to come for the open flap to clear the top.
      const env = $(".env");
      const lies = env.getBoundingClientRect();
      const headroom = lies.top - $("[data-envelope]").getBoundingClientRect().top;
      const room = Math.max(26, env.offsetHeight * 0.69 + 18 - headroom);

      if (lay.current) tl.from("[data-envelope]", { x: lay.current.left - lies.left, y: lay.current.top - lies.top, duration: 0.6, ease: "power2.out" }, 0);

      // 1 — closer. The hand is already reaching for it.
      tl.to("[data-env-body], [data-env-ground]", { scale: 1.07, y: 26, duration: 1.15, ease: "power2.inOut" }, 0)
        .to("[data-on='open']", { autoAlpha: 0, y: 14, duration: 0.45, ease: "power2.in" }, 0)

        // 2 — the light finds the wax.
        .to(".wax-glint i", { xPercent: 520, duration: 0.95, ease: "power1.inOut" }, 0.45)

        // 3 — and it gives. A crack first, with nothing going anywhere; then
        // the pieces are let go of, and gravity has them.
        .to("[data-seal]", { scale: 0.95, duration: 0.16, ease: "power2.in" }, 1.28)
        .set(".wax-whole", { autoAlpha: 0 }, 1.44)
        .set(".wax-shard", { autoAlpha: 1 }, 1.44)
        .to("[data-seal]", { scale: 1, duration: 0.3, ease: "power3.out" }, 1.44)
        .to(".wax-shard", { ...throwBy(4.5 * u), rotation: (i: number) => (i % 2 ? 3 : -4), duration: 0.2, ease: "power4.out" }, 1.44)
        .to(".wax-under", { opacity: 0, duration: 0.4, ease: "power2.out" }, 1.7)
        .to(
          ".wax-shard",
          {
            x: (_i: number, el: HTMLElement) => Math.cos(Number(el.dataset.bearing)) * 46 * u,
            duration: 0.95,
            ease: "power1.out",
            stagger: 0.035,
          },
          1.72,
        )
        .to(
          ".wax-shard",
          {
            y: (i: number, el: HTMLElement) => (Math.sin(Number(el.dataset.bearing)) * 20 + 190 + i * 16) * u,
            rotation: (i: number) => (i % 2 ? 1 : -1) * (70 + i * 24),
            duration: 0.95,
            ease: "power2.in",
            stagger: 0.035,
          },
          1.72,
        )
        .to(".wax-shard", { autoAlpha: 0, duration: 0.3, ease: "none", stagger: 0.035 }, 2.38);

      // 4 — the flap, back over its own fold. The hinge leads and the rest of
      // the sheet trails after it, so it bends on the way up and is still
      // straightening once it is there.
      const lift = 1.95;
      const strips = gsap.utils.toArray<HTMLElement>(".flap-strip");
      tl.to(strips[0], { rotationX: 172, duration: 1.45, ease: "power2.inOut" }, lift);
      tl.to(
        strips.slice(1),
        { rotationX: (i: number) => -(5 + i * 1.7), duration: 0.62, ease: "sine.out" },
        lift,
      )
        .to(
          strips.slice(1),
          { rotationX: (i: number) => 1.1 + i * 0.5, duration: 0.85, ease: "sine.inOut" },
          lift + 0.62,
        )
        .to(strips.slice(1), { rotationX: 0.7, duration: 0.7, ease: "sine.out" }, lift + 1.47)
        .to(strips[0], { rotationX: 176, duration: 0.7, ease: "sine.out" }, lift + 1.45)
        // Its lining comes round out of its own shade and into the light.
        .set(".flap-dim", { opacity: 0.42 }, lift)
        .to(".flap-dim", { opacity: 0, duration: 0.8, ease: "sine.out" }, lift + 0.72)
        // Room above for the flap to stand up in, and the letter after it.
        .to("[data-env-body], [data-env-ground]", { y: room, duration: 1.3, ease: "sine.inOut" }, lift - 0.15)
        .to(".env-cast", { opacity: 0, scaleY: 1.12, transformOrigin: "50% 0", duration: 0.65, ease: "power1.out" }, lift + 0.05)
        // Edge-on, there is nothing of it to see: the moment to go from being
        // in front of the letter to being behind it.
        .set("[data-flap]", { zIndex: 1 }, lift + 0.745);

      // 5 — the letter, drawn slowly up out of the pocket it is still inside.
      const rise = lift + 1.2;
      tl.to("[data-letter]", { yPercent: -10, duration: 0.5, ease: "sine.inOut" }, rise)
        .to("[data-letter]", { yPercent: -74, rotation: -0.7, duration: 1.5, ease: "power2.inOut" }, rise + 0.42)
        .to("[data-env-body], [data-env-ground]", { y: room + 34, duration: 1.7, ease: "power1.inOut" }, rise + 0.2);

      // 6 — the envelope has done its work and is lowered away.
      const away = rise + 1.75;
      tl.to(
        ".env-front, .env-inside, [data-flap]",
        { y: "+=190", opacity: 0, duration: 0.95, ease: "power2.in" },
        away,
      ).to("[data-env-ground]", { opacity: 0, duration: 0.6, ease: "power1.in" }, away);

      // 7 — the same sheet, now in the hand. The folded letter takes over from
      // exactly where the other one was, whatever size either happens to be.
      const swap = away + 0.86;
      const takeOver = () => {
        const a = $("[data-letter]").getBoundingClientRect();
        const b = $("[data-fold='mid']").getBoundingClientRect();
        gsap.set("[data-letter-open]", {
          x: a.left + a.width / 2 - b.left - b.width / 2,
          y: a.top + a.height / 2 - b.top - b.height / 2,
          scaleX: a.width / b.width,
          scaleY: a.height / b.height,
        });
      };
      tl.set("[data-fold='top']", { rotationX: -180, transformPerspective: 1300 }, 0)
        .set("[data-fold='low']", { rotationX: 180, transformPerspective: 1300 }, 0)
        .set("[data-letter-real]", { autoAlpha: 0 }, 0)
        .set("[data-letter-folds]", { autoAlpha: 1 }, 0)
        .set("[data-on='letter']", { autoAlpha: 0 }, 0)
        .add(takeOver, swap)
        .to(
          "[data-letter-open]",
          { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: 1.05, ease: "power2.inOut" },
          swap + 0.001,
        )
        .set("[data-letter-stage]", { autoAlpha: 1 }, swap)
        .set("[data-envelope]", { autoAlpha: 0 }, swap + 0.02);

      // 8 — unfolded: the top away from you, then the bottom let down.
      const unfold = swap + 0.42;
      tl.to("[data-fold='top']", { rotationX: 0, duration: 1.05, ease: "power2.inOut" }, unfold)
        .to("[data-fold='low']", { rotationX: 0, duration: 1.05, ease: "power2.inOut" }, unfold + 0.5)
        .fromTo(".fold-top .fold-shade", { opacity: 0.34 }, { opacity: 0, duration: 0.6, ease: "sine.out" }, unfold + 0.5)
        .fromTo(".fold-low .fold-shade", { opacity: 0.34 }, { opacity: 0, duration: 0.6, ease: "sine.out" }, unfold + 1)
        // Flat now, and identical to the real one, which takes its place.
        .set("[data-letter-real]", { autoAlpha: 1 })
        .set("[data-letter-folds]", { autoAlpha: 0 })
        .add(() => setPhase("letter"))
        .to("[data-on='letter']", { autoAlpha: 1, duration: 0.5, ease: "power1.out" })

        // Time to read it. Touching the letter stops the clock altogether.
        .addLabel("reading")
        .to({}, { duration: readingTime(shown(gift, "letterMessage")) })

        // 9 — put down, and the picture is underneath. With a voice to listen
        // to, only they know when they have finished, so it is theirs to do.
        // Going on from here passes this moment a second time, so it has to know
        // whether it has been answered.
        .add(() => {
          if (told.current) return;
          if (hasVoice) tl.pause();
          else if (!ready.current) putDown();
        })
        .addLabel("on")
        .to("[data-letter-open], [data-on='letter']", { y: -34, autoAlpha: 0, duration: 0.7, ease: "power2.in" })
        .add(reveal)
        .set("[data-letter-stage]", { autoAlpha: 0 })
        .fromTo(
          "[data-portrait-stage]",
          { autoAlpha: 0, y: 26 },
          { autoAlpha: 1, y: 0, duration: 1, ease: "power3.out" },
        );
    }, scope);

    return () => {
      // Order matters. `revert` puts back whatever the context first saw, and
      // only then can everything be wiped back to the stylesheet.
      timeline.current = null;
      ctx.revert();
      wipe();
    };
    // `gift` is what is being opened; it does not change while it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, wipe, sleep, playFrom, putDown, hasVoice]);

  /** Whoever touches the letter is reading it, and will say when they are done. */
  const keepReading = useCallback(() => {
    const tl = timeline.current;
    if (tl && phase === "letter" && tl.time() < tl.labels.on) tl.pause();
  }, [phase]);

  const again = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setPhase("sealed");
    setRun(0);
    setSeeking(false);
    sound?.reset();
    tune?.reset();
  }, [sound, tune]);

  const listen = sound && voice ? (
    <VoicePlayer
      sound={sound}
      seconds={voice.seconds}
      peaks={voice.peaks}
      title={gift.sender.trim() ? `In ${gift.sender.trim()}\u2019s own voice` : "In their own voice"}
    />
  ) : null;

  return (
    <div ref={root} className="gift" data-phase={phase} data-secret={secret !== null} data-music={tune !== null}>
      {tune && music && phase !== "sealed" ? <GiftPlayer sound={tune} track={music} /> : null}
      <div className="gift-stage" data-envelope>
        <Envelope gift={gift} interactive={run === 0} onOpen={open} />
        <div data-on="open">
          <Button variant="primary" onClick={open} className="gift-open" disabled={run > 0}>
            Tap to open your letter
          </Button>
          {spotify ? <SpotifyTerms doing="It opens with a song, played by Spotify. By opening it" /> : null}
        </div>
      </div>

      <div
        className="gift-stage"
        data-letter-stage
        onPointerDown={keepReading}
        onWheel={keepReading}
        onTouchMove={keepReading}
      >
        <Letter gift={gift} />
        {/* Playing it is staying with the letter, by mouse or by keyboard. */}
        {listen ? <div className="gift-voice" data-on="letter" onClickCapture={keepReading}>{listen}</div> : null}
        <div className="gift-on" data-on="letter">
          <Button
            variant="primary"
            // Its own press must not count as touching the letter.
            onPointerDown={(e) => e.stopPropagation()}
            onClick={putDown}
            disabled={phase !== "letter"}
          >
            {phase === "waiting"
              ? "Gathering the words\u2026"
              : portrait
                ? "Turn to your portrait"
                : "Put the letter down"}
          </Button>
        </div>
      </div>

      <div className="gift-stage gift-reveal" data-portrait-stage>
        {portrait ? (
          <PortraitStage
            portrait={portrait}
            title={shown(gift, "portraitTitle")}
            description={description}
            over={
              !secret || phase !== "portrait" ? null : seeking ? (
                <SecretReveal secret={secret} onClose={unseek} />
              ) : (
                <button type="button" className="secret-mark" onClick={seek}>
                  <svg viewBox="-50 -50 100 100" aria-hidden="true">
                    {[0, 72, 144, 216, 288].map((a) => <path key={a} transform={`rotate(${a})`} d={PETAL} />)}
                    <circle r="6.5" />
                  </svg>
                  <span>Something is hidden here</span>
                </button>
              )
            }
          />
        ) : (
          <div className="gift-closed-card gift-no-picture">
            <h2>The photograph is not in this link.</h2>
            <p>
              Only the letter was sent this way. For the portrait, ask{" "}
              {gift.sender.trim() || "whoever sent it"} to share the link that carries the picture.
            </p>
          </div>
        )}
        <div className="gift-words">
          <p className="gift-salut">{shown(gift, "recipient")},</p>
          <div className="gift-letter-text">
            {shown(gift, "letterMessage")
              .split(/\n{2,}/)
              .map((para, i) => (
                <p key={i}>{para}</p>
              ))}
          </div>
          <p className="gift-sign">{shown(gift, "sender")}</p>
          {listen}
          {phase === "portrait" ? (
            <div className="gift-acts">
              {!portrait ? null : state.still ? (
                <Button variant="primary" onClick={() => animate(PICK_UP)} className="btn-compact">
                  Play the portrait
                </Button>
              ) : (
                <Button variant="soft" icon={<ReplayIcon />} onClick={replay} className="btn-compact">
                  Play it again
                </Button>
              )}
              <Button variant="soft" onClick={again} className="btn-compact">
                Open the letter again
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
