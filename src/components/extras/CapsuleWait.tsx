"use client";

/**
 * A gift that is not open yet.
 *
 * The count is for company. It decides nothing: when it reaches the end it
 * asks the server, and it is the server's yes that breaks the seal. It keeps
 * its time from what the server said and from how long this page has been
 * here, and never from the clock on the device, which may be an hour out, or a
 * year if somebody is impatient.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { WaxSeal } from "@/components/envelope/WaxSeal";
import { CornerBranch } from "@/components/atmosphere/CornerBranch";
import { Button } from "@/components/ui/Button";
import { prefersStill } from "@/components/ui/motion";
import { dayIn, leftOf, offsetIn, placeOf, timeIn, weekdayIn } from "@/lib/gift/when";
import type { Waiting } from "@/lib/gift/extras";

const Atmosphere = dynamic(() => import("@/components/atmosphere/Atmosphere"), { ssr: false });
const NEVER = () => () => {};
/** How long to leave it before asking again, when the answer is no or there is none. */
const PATIENCE = [1500, 3000, 6000, 15_000, 30_000];

export function CapsuleWait({ token, now, waiting }: { token: string; now: number; waiting: Waiting }) {
  const { opensAt, zone, note, recipient, wax, stamp } = waiting;
  const opens = Date.parse(opensAt);
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(() => Math.max(0, opens - now));
  const [phase, setPhase] = useState<"waiting" | "asking" | "opening" | "stuck">("waiting");

  useEffect(() => {
    // The server's time at a moment on this page's own stopwatch.
    let anchor = { server: now, here: performance.now() };
    const remaining = () => opens - (anchor.server + performance.now() - anchor.here);
    let asking = false;
    let tries = 0;
    let retry = 0;
    let timer = 0;
    let due = false;
    let gone = false;

    /** Ask what time it really is, and whether it is time. */
    const ask = async () => {
      if (asking || gone) return;
      asking = true;
      window.clearTimeout(retry);
      const sentAt = performance.now();
      const res = await fetch(`/api/gift/${encodeURIComponent(token)}`, { cache: "no-store" }).catch(() => null);
      const said = res?.ok ? ((await res.json().catch(() => null)) as { open: boolean; now: number } | null) : null;
      asking = false;
      if (gone) return;
      // Withdrawn while they waited, or over. The page knows how to say that.
      if (res && [401, 404, 410].includes(res.status)) return router.refresh();
      if (said) {
        const back = performance.now();
        anchor = { server: said.now + (back - sentAt) / 2, here: back };
      }
      setLeft(Math.max(0, remaining()));
      if (said?.open) return setPhase((p) => (p === "stuck" ? p : "opening"));
      if (remaining() <= 0 || !said) {
        retry = window.setTimeout(ask, PATIENCE[Math.min(tries++, PATIENCE.length - 1)]);
      } else {
        // It had run fast. There is some of the wait left after all.
        tries = 0;
        due = false;
        setPhase((p) => (p === "asking" ? "waiting" : p));
      }
    };

    const tick = () => {
      const ms = remaining();
      setLeft(Math.max(0, ms));
      if (ms <= 0 && !due) {
        due = true;
        setPhase((p) => (p === "waiting" ? "asking" : p));
        void ask();
      }
      // To the next whole second, so that none is skipped or shown twice.
      timer = window.setTimeout(tick, ms <= 0 ? 1000 : (ms % 1000) + 12);
    };
    tick();
    // The page may have been painted long before this ran, and a stopwatch can
    // stand still while a phone is asleep. Both are put right by asking.
    void ask();
    const back = () => {
      if (!document.hidden) void ask();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    window.addEventListener("pageshow", back);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
      window.removeEventListener("pageshow", back);
    };
  }, [token, router, opens, now]);

  // --- the seal gives -----------------------------------------------------------
  useEffect(() => {
    const scope = root.current;
    if (phase !== "opening" || !scope) return;
    const next = () => router.refresh();
    // If the page behind this one does not come, say so and offer the plain way.
    const late = window.setTimeout(() => setPhase("stuck"), 12_000);
    const ctx = gsap.context(() => {
      if (prefersStill()) {
        gsap.to("[data-keep-all]", { autoAlpha: 0, duration: 0.3, ease: "none", onComplete: next });
        return;
      }
      const u = (scope.querySelector<HTMLElement>(".keep-seal")?.offsetWidth ?? 90) / 100;
      const bearing = (el: HTMLElement) => Number(el.dataset.bearing ?? 0);
      gsap.timeline({ onComplete: next })
        .to("[data-keep-words]", { autoAlpha: 0, y: 14, duration: 0.6, ease: "power2.in" }, 0)
        .to("[data-keep]", { scale: 1.05, y: 24, duration: 1, ease: "power2.inOut" }, 0.1)
        .to(".wax-glint i", { xPercent: 520, duration: 0.9, ease: "power1.inOut" }, 0.4)
        .to(".keep-seal", { scale: 0.95, duration: 0.16, ease: "power2.in" }, 1.15)
        .set(".wax-whole", { autoAlpha: 0 }, 1.31)
        .set(".wax-shard", { autoAlpha: 1 }, 1.31)
        .to(".keep-seal", { scale: 1, duration: 0.3, ease: "power3.out" }, 1.31)
        .to(".wax-under", { opacity: 0, duration: 0.4 }, 1.5)
        .to(".wax-shard", { x: (_i, el) => Math.cos(bearing(el)) * 52 * u, duration: 0.95, ease: "power1.out", stagger: 0.035 }, 1.5)
        .to(".wax-shard", {
          y: (i, el) => (Math.sin(bearing(el)) * 20 + 190 + i * 16) * u,
          rotation: (i) => (i % 2 ? 1 : -1) * (70 + i * 24),
          duration: 0.95, ease: "power2.in", stagger: 0.035,
        }, 1.5)
        .to(".wax-shard", { autoAlpha: 0, duration: 0.3, ease: "none", stagger: 0.035 }, 2.15)
        // The clay sinks a little under the hand before the lid comes away.
        .to(".keep-lid", { y: 4, scaleY: 0.985, duration: 0.18, ease: "power2.out" }, 1.7)
        .to(".keep-lid", { y: "-62%", rotation: -5, scaleY: 1, duration: 1.15, ease: "power2.inOut" }, 1.88)
        .to(".keep-glow", { opacity: 1, scale: 1.15, duration: 1, ease: "sine.out" }, 2)
        .to("[data-keep]", { autoAlpha: 0, y: 70, duration: 0.7, ease: "power2.in" }, 3);
    }, scope);
    return () => {
      window.clearTimeout(late);
      ctx.revert();
    };
  }, [phase, router]);

  // Only once it is a browser: the server does not know where this one is.
  const here = useSyncExternalStore(NEVER, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => zone);
  const elsewhere = offsetIn(opens, here) !== offsetIn(opens, zone);
  const parts = leftOf(left);
  const spoken = `${parts.days} days, ${parts.hours} hours and ${parts.minutes} minutes left`;

  return (
    <div className="page" ref={root}>
      <Atmosphere />
      <CornerBranch corner="top-left" />
      <CornerBranch corner="bottom-right" />
      <main className="wait" data-phase={phase} data-keep-all>
        <div className="keep" data-keep aria-hidden="true">
          <span className="keep-ground" />
          <span className="keep-glow" />
          <span className="keep-box" />
          <span className="keep-lid"><i /></span>
          <span className="keep-seal"><WaxSeal tone={wax} art={stamp} initial="L" /></span>
        </div>

        <div className="wait-words" data-keep-words>
          <h1>{recipient ? `${recipient}, a little moment is waiting for you.` : "A little moment is waiting for you."}</h1>
          <p className="wait-opens">It opens on</p>
          <p className="wait-day"><time dateTime={opensAt}>{dayIn(opens, zone)}</time></p>
          <p className="wait-time">
            {weekdayIn(opens, zone)}, {timeIn(opens, zone)} in {placeOf(zone)}
            {elsewhere ? <span>{weekdayIn(opens, here)}, {timeIn(opens, here)} where you are</span> : null}
          </p>

          {phase === "stuck" ? (
            <div className="wait-now">
              <p>It is time.</p>
              <Button onClick={() => window.location.reload()}>Open it now</Button>
            </div>
          ) : (
            <>
              <div className="count" role="timer" aria-label={spoken}>
                {(["days", "hours", "minutes", "seconds"] as const).map((k) => (
                  <span key={k} className="count-cell" aria-hidden="true">
                    <b>{String(parts[k]).padStart(2, "0")}</b>
                    <small>{parts[k] === 1 ? k.slice(0, -1) : k}</small>
                  </span>
                ))}
              </div>
              <span className="count-track" aria-hidden="true">
                <i style={{ "--at": left ? 1 - parts.seconds / 60 : 1 } as React.CSSProperties} />
              </span>
            </>
          )}

          {note ? <p className="wait-note">{note}</p> : null}
          <p className="wait-quiet" role="status">
            {phase === "asking" ? "It is time. Fetching it for you\u2026" : "Come back when the time is right. This same link will open it."}
          </p>
        </div>
      </main>
    </div>
  );
}
