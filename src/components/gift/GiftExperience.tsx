"use client";

/**
 * Opening the letter.
 *
 * One GSAP timeline runs the whole thing, because every part of it waits on
 * the part before: the seal cannot break while the flap is down, the letter
 * cannot come out until the flap is up, and the portrait must not begin
 * assembling until the letter is open and still.
 *
 * Two things here are deliberate and were both learned the hard way.
 *
 * First, all three stages are mounted from the start and stacked on one
 * grid cell; the timeline moves between them. Mounting them as the sequence
 * reached them meant GSAP built tweens against elements that did not exist
 * yet, and — worse — the scene change re-ran the effect that owned the
 * timeline and tore it down mid-flight. It also wastes the best thing about
 * an envelope: the thirty seconds a recipient spends opening it are thirty
 * seconds the portrait engine can spend building its atlas.
 *
 * Second, the timeline is keyed to a run counter rather than to the scene,
 * so nothing that happens *during* the sequence can restart or cancel it.
 *
 * The portrait is passed in rather than built here. It is the one thing on
 * the page that already worked, and the point of the sequence is to arrive
 * at it untouched.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import gsap from "gsap";
import { Envelope } from "@/components/envelope/Envelope";
import { Letter } from "@/components/envelope/Letter";
import { Button, ReplayIcon } from "@/components/ui/Button";
import { prefersStill } from "@/components/ui/motion";
import { shown, type GiftConfig } from "@/lib/gift/types";
import { TIMING } from "@/lib/typography-engine/timeline";

/** The middle of each wax fragment, so each is shoved the way it faces. */
const SHARD_BEARING = [0.12, 1.12, 2.37, 3.52, 4.6];

export function GiftExperience({
  gift,
  portrait,
  onReveal,
  onReplay,
}: {
  gift: GiftConfig;
  portrait: ReactNode;
  /** Hands over, naming where in the portrait's film to pick it up. */
  onReveal: (atSeconds: number) => void;
  onReplay?: () => void;
}) {
  const [run, setRun] = useState(0);
  const [broken, setBroken] = useState(false);
  const [done, setDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);

  // Held in a ref so a parent that passes a fresh callback each render
  // cannot restart the sequence underneath the person watching it.
  const reveal = useRef(onReveal);
  // Declared before the timeline effect below, and effects run in the order
  // they are written, so the timeline never reads a stale callback.
  useEffect(() => {
    reveal.current = onReveal;
  });

  /** Everything back to the sealed envelope, before paint. */
  const reset = useCallback(() => {
    const scope = root.current;
    if (!scope) return;
    gsap.set(scope.querySelectorAll("[data-letter-stage], [data-portrait-stage]"), {
      autoAlpha: 0,
    });
    gsap.set(scope.querySelectorAll("[data-envelope]"), {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      clearProps: "transform",
    });
    gsap.set(scope.querySelectorAll("[data-flap]"), { "--flap": "0deg" });
    gsap.set(scope.querySelectorAll("[data-letter]"), { yPercent: 0, z: 4 });
    gsap.set(scope.querySelectorAll(".wax-shard"), {
      autoAlpha: 1,
      x: 0,
      y: 0,
      rotate: 0,
    });
  }, []);

  useLayoutEffect(reset, [reset]);

  const open = useCallback(() => {
    if (run > 0) return;
    setBroken(true);
    setRun(1);
  }, [run]);

  useEffect(() => {
    if (run === 0 || !root.current) return;
    const scope = root.current;
    const still = prefersStill();

    const ctx = gsap.context(() => {
      /*
        Where to pick the film up.

        TIMING.reveal[0] is the instant the words begin gathering out of the
        dark; a little past it there is already a face forming. Landing
        there means the uncovering lands on a picture assembling itself,
        which is the thing the envelope was built to lead to — rather than
        on the title card, which is black.
      */
      const PICK_UP = TIMING.reveal[0] + 0.9;

      const finish = () => setDone(true);

      if (still) {
        // Everything arrives; nothing travels.
        gsap.set("[data-flap]", { "--flap": "-166deg" });
        gsap.set(".wax-shard", { autoAlpha: 0 });
        gsap.set("[data-envelope]", { autoAlpha: 0 });
        gsap.set("[data-portrait-stage]", { autoAlpha: 1 });
        reveal.current(PICK_UP);
        finish();
        return;
      }

      const tl = gsap.timeline({ defaults: { ease: "power2.inOut" }, onComplete: finish });
      timeline.current = tl;

      // 1 — the envelope takes the knock, and the wax gives.
      tl.to("[data-envelope]", { scale: 1.03, duration: 0.22, ease: "power2.out" })
        .to("[data-envelope]", { scale: 1, duration: 0.5, ease: "elastic.out(1, 0.5)" }, "<0.1")
        /*
          The break, in two parts, because that is how a seal gives way: it
          cracks and the pieces are shoved apart, and only then do they
          drop. Doing both in one tween makes them drift off like smoke.
        */
        .to(
          ".wax-shard",
          {
            x: (i: number) => Math.cos(SHARD_BEARING[i] ?? 0) * (11 + i * 2.4),
            y: (i: number) => Math.sin(SHARD_BEARING[i] ?? 0) * (11 + i * 2.4),
            rotate: (i: number) => (i % 2 ? 1 : -1) * (5 + i * 3),
            duration: 0.26,
            ease: "power4.out",
            stagger: 0.012,
          },
          "<",
        )
        // Then gravity has them.
        .to(
          ".wax-shard",
          {
            x: (i: number) => Math.cos(SHARD_BEARING[i] ?? 0) * (26 + i * 6),
            y: (i: number) => 54 + i * 11,
            rotate: (i: number) => (i % 2 ? 1 : -1) * (46 + i * 17),
            autoAlpha: 0,
            duration: 0.95,
            ease: "power2.in",
            stagger: 0.04,
          },
          ">-0.05",
        )

        // 2 — the flap lets go and folds back over the crease.
        .to("[data-flap]", { "--flap": "-166deg", duration: 1.15, ease: "power3.inOut" }, "-=0.45")

        // 3 — the letter is drawn out, rising toward the viewer as it comes.
        // Slowly: this is the moment the whole sequence exists for.
        .fromTo(
          "[data-letter]",
          { yPercent: 0, z: 4 },
          { yPercent: -62, z: 44, duration: 1.5, ease: "power2.inOut" },
          "-=0.3",
        )
        // It hangs there a moment, half out, the way a letter does.
        .to({}, { duration: 0.4 })

        // 4 — the envelope has done its work and stands down.
        .to("[data-envelope]", { autoAlpha: 0, y: 52, scale: 0.93, duration: 0.85, ease: "power2.in" })

        // 5 — the letter opens, from its middle crease outward.
        .fromTo(
          "[data-letter-stage]",
          { autoAlpha: 0, scaleY: 0.34, y: 26 },
          {
            autoAlpha: 1,
            scaleY: 1,
            y: 0,
            duration: 1,
            ease: "power3.out",
            transformOrigin: "50% 50%",
          },
          "-=0.5",
        )
        .fromTo("[data-intro]", { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.7 }, "-=0.55")

        // A beat to read it, then the page turns to the picture.
        .to("[data-letter-stage]", { autoAlpha: 0, y: -26, duration: 0.8 }, "+=3.4")
        .add(() => reveal.current(PICK_UP), "-=0.45")
        .fromTo(
          "[data-portrait-stage]",
          { autoAlpha: 0, y: 24 },
          { autoAlpha: 1, y: 0, duration: 0.9, ease: "power3.out" },
          "-=0.35",
        );
    }, scope);

    return () => {
      /*
        Order matters here, and getting it wrong is what made replaying
        unreliable. `revert` restores whatever the context touched, so a
        reset performed before it is simply undone again a moment later.
        Resetting inside the cleanup, after the revert, is the only point
        where the sequence is guaranteed to be the last thing to have
        written to these elements.
      */
      ctx.revert();
      timeline.current = null;
      reset();
    };
  }, [run, reset]);

  const again = useCallback(() => {
    timeline.current?.kill();
    timeline.current = null;
    setDone(false);
    setBroken(false);
    setRun(0);
    onReplay?.();
  }, [onReplay]);

  return (
    <div ref={root} className="gift">
      <div className="gift-stage" data-envelope>
        <Envelope gift={gift} broken={broken} interactive={run === 0} onOpen={open} />
        <Button
          variant="primary"
          onClick={open}
          className="gift-open"
          disabled={run > 0}
        >
          Tap to open your letter
        </Button>
      </div>

      <div className="gift-stage" data-letter-stage>
        <p className="gift-intro" data-intro>
          Someone has something to tell you…
        </p>
        <Letter gift={gift} />
      </div>

      {/*
        Mounted from the first frame, hidden but laid out, so the typography
        engine builds its atlas and lays out its words while the envelope is
        still being opened. By the time it is uncovered it is already drawing.
      */}
      <div className="gift-stage gift-reveal" data-portrait-stage>
        {portrait}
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
          {done ? (
            <Button variant="soft" icon={<ReplayIcon />} onClick={again} className="btn-compact">
              Replay this moment
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
