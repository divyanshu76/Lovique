"use client";

/**
 * Finding the hidden message.
 *
 * A layer laid over the portrait, exactly its size. It is beside the portrait
 * in the page and not inside it, so a finger on it is never also a finger on
 * the picture, which has its own idea of what being touched means.
 *
 * Three ways of getting to the words, and a fourth that is always there: a
 * plain button. Not everyone can rub at a screen, and nobody should have to
 * in order to be told something kind.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { prefersStill } from "@/components/ui/motion";
import { PETAL, ScratchCoat, Uncovered } from "@/lib/reveal/coat";
import type { HiddenSecret, Reveal } from "@/lib/gift/extras";

const HINT: Record<Reveal, string> = {
  scratch: "Rub gently to see what is underneath",
  hold: "Press and hold the blossom",
  lens: "Move the lens to find the words",
};
const HOLD_FOR = 1500;
/** This much of the words, or this much of everything, and the rest is given. */
const ENOUGH = { scratch: { words: 0.62, all: 0.5 }, lens: { words: 0.9, all: 0.75 } };
const LENS = 0.21;

export function SecretReveal({ secret, onClose }: { secret: HiddenSecret; onClose: () => void }) {
  const { reveal, load } = secret;
  const [message, setMessage] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Found is what they have done; open is that and the words having arrived.
  const [found, setFound] = useState(false);
  const [round, setRound] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const open = found && message !== null;

  useEffect(() => {
    let gone = false;
    load().then(
      (text) => !gone && setMessage(text),
      (err: Error) => !gone && setTrouble(err.message),
    );
    return () => {
      gone = true;
    };
  }, [load, attempt]);

  // Somewhere for the keyboard to be, whenever what it was on has just gone.
  useEffect(() => {
    (open ? sheet : root).current?.focus({ preventScroll: true });
  }, [open, round]);

  const enough = useCallback((seen: Uncovered) => {
    const box = root.current?.getBoundingClientRect();
    const text = words.current?.getBoundingClientRect();
    if (!box || !text || reveal === "hold") return false;
    const most = ENOUGH[reveal];
    if (seen.within(0, 0, 1, 1) >= most.all) return true;
    if (!text.width) return false;
    const pad = 14;
    return (
      seen.within(
        (text.left - pad - box.left) / box.width, (text.top - pad - box.top) / box.height,
        (text.right + pad - box.left) / box.width, (text.bottom + pad - box.top) / box.height,
      ) >= most.words
    );
  }, [reveal]);

  const find = useCallback(() => setFound(true), []);

  return (
    <div ref={root} className="secret" data-way={reveal} data-open={open} tabIndex={-1} role="group" aria-label="A hidden message">
      <div ref={sheet} className="secret-sheet" tabIndex={-1} aria-hidden={!open} data-size={!message ? "s" : message.length > 150 ? "l" : message.length > 60 ? "m" : "s"}>
        <p ref={words} className="secret-words">{message ?? "\u00a0"}</p>
      </div>
      {/* Said aloud once found, and not before. */}
      <p className="sr-only" role="status">{open ? message : ""}</p>

      {trouble ? null : reveal === "scratch" ? (
        <Scratch key={round} gone={open} enough={enough} onFound={find} />
      ) : reveal === "hold" ? (
        <Hold key={round} gone={open} onFound={find} hintId={hintId} />
      ) : (
        <Lens key={round} gone={open} enough={enough} onFound={find} sheet={sheet} hintId={hintId} />
      )}

      {open && !prefersStill() ? <Petals key={`p${round}`} /> : null}

      {trouble ? (
        <div className="secret-trouble" role="alert">
          <p>{trouble}</p>
          <Button variant="soft" className="btn-small" onClick={() => { setTrouble(null); setAttempt((n) => n + 1); }}>
            Try again
          </Button>
        </div>
      ) : null}

      <div className="secret-foot">
        {open ? (
          <>
            <Button variant="soft" className="btn-small" onClick={() => { setFound(false); setRound((n) => n + 1); }}>
              Hide it again
            </Button>
            <Button variant="primary" className="btn-small" onClick={onClose}>
              To the portrait
            </Button>
          </>
        ) : (
          <>
            <p id={hintId} className="secret-hint">{found ? "It is on its way\u2026" : HINT[reveal]}</p>
            <span className="secret-ways">
              <button type="button" className="secret-plain" onClick={find}>Just show me</button>
              <button type="button" className="secret-plain" onClick={onClose}>Not now</button>
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** Follows one pointer over an element, and hands over where it has been once a frame. */
function usePath(onPath: (points: [number, number][]) => void) {
  const points = useRef<[number, number][]>([]);
  const frame = useRef(0);
  const id = useRef(-1);
  const act = useRef(onPath);
  useEffect(() => {
    act.current = onPath;
  });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const add = (e: React.PointerEvent, first: boolean) => {
    const box = e.currentTarget.getBoundingClientRect();
    const all = first ? [e.nativeEvent] : (e.nativeEvent.getCoalescedEvents?.() ?? []);
    for (const p of all.length ? all : [e.nativeEvent]) {
      points.current.push([(p.clientX - box.left) / box.width, (p.clientY - box.top) / box.height]);
    }
    frame.current ||= requestAnimationFrame(() => {
      frame.current = 0;
      const path = points.current;
      // The last of these is where the next begins.
      points.current = id.current === -1 ? [] : path.slice(-1);
      act.current(path);
    });
  };
  const end = (e: React.PointerEvent) => {
    if (e.pointerId !== id.current) return;
    id.current = -1;
    if (!frame.current) points.current = [];
  };
  return {
    down: (e: React.PointerEvent) => {
      if (id.current !== -1 || (e.pointerType === "mouse" && e.button !== 0)) return;
      id.current = e.pointerId;
      points.current = [];
      e.currentTarget.setPointerCapture?.(e.pointerId);
      add(e, true);
    },
    move: (e: React.PointerEvent) => e.pointerId === id.current && add(e, false),
    hover: (e: React.PointerEvent) => (e.pointerId === id.current || (e.pointerType === "mouse" && id.current === -1)) && add(e, false),
    end,
  };
}

type Enough = (seen: Uncovered) => boolean;

function Scratch({ gone, enough, onFound }: { gone: boolean; enough: Enough; onFound: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const coat = useRef<ScratchCoat | null>(null);
  const seen = useRef(new Uncovered());

  // Before it is ever shown: the words must not be seen first and covered after.
  useLayoutEffect(() => {
    if (canvas.current) coat.current = new ScratchCoat(canvas.current);
  }, []);

  const path = usePath((points) => {
    if (!coat.current) return;
    for (let i = 0; i < points.length; i++) {
      coat.current.scratch(points[Math.max(0, i - 1)], points[i], seen.current);
    }
    if (enough(seen.current)) onFound();
  });
  return (
    <canvas
      ref={canvas}
      className="secret-coat"
      data-gone={gone}
      aria-hidden="true"
      onPointerDown={path.down}
      onPointerMove={path.move}
      onPointerUp={path.end}
      onPointerCancel={path.end}
    />
  );
}

function Hold({ gone, onFound, hintId }: { gone: boolean; onFound: () => void; hintId: string }) {
  const [held, setHeld] = useState(false);
  const timer = useRef(0);
  const start = () => {
    window.clearTimeout(timer.current);
    setHeld(true);
    timer.current = window.setTimeout(onFound, HOLD_FOR);
  };
  const stop = () => {
    window.clearTimeout(timer.current);
    setHeld(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div className="secret-clay" data-gone={gone} data-held={held}>
      <button
        type="button"
        className="secret-bud"
        aria-label="Hold to reveal the message"
        aria-describedby={hintId}
        disabled={gone}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          start();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key !== " " && e.key !== "Enter") return;
          e.preventDefault();
          if (!e.repeat) start();
        }}
        onKeyUp={stop}
        onBlur={stop}
      >
        <svg viewBox="-60 -60 120 120" aria-hidden="true">
          <circle className="bud-track" r="55" pathLength="1" />
          <circle className="bud-ring" r="55" pathLength="1" transform="rotate(-90)" />
          {[0, 72, 144, 216, 288].map((a) => (
            <g key={a} transform={`rotate(${a})`}>
              <path className="bud-petal" d={PETAL} />
            </g>
          ))}
          <circle className="bud-heart" r="6.5" />
        </svg>
      </button>
    </div>
  );
}

function Lens({ gone, enough, onFound, sheet, hintId }: {
  gone: boolean;
  enough: Enough;
  onFound: () => void;
  sheet: React.RefObject<HTMLDivElement | null>;
  hintId: string;
}) {
  const rim = useRef<HTMLSpanElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const seen = useRef(new Uncovered());
  const at = useRef<[number, number]>([0.5, 0.62]);

  // Straight onto the elements. This happens on every frame of a drag, and
  // there is nothing in it for React to decide.
  const put = useCallback((x: number, y: number) => {
    at.current = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
    const box = face.current?.getBoundingClientRect();
    if (!box) return;
    const r = Math.min(box.width, box.height) * LENS;
    const [px, py] = [at.current[0] * box.width, at.current[1] * box.height];
    for (const el of [sheet.current, rim.current]) {
      el?.style.setProperty("--x", `${px}px`);
      el?.style.setProperty("--y", `${py}px`);
      el?.style.setProperty("--r", `${r}px`);
    }
    return { rx: (r * 0.92) / box.width, ry: (r * 0.92) / box.height };
  }, [sheet]);

  useLayoutEffect(() => {
    put(...at.current);
  }, [put]);

  const go = (points: [number, number][]) => {
    for (const [x, y] of points) {
      const r = put(x, y);
      if (r) seen.current.mark(...at.current, r.rx, r.ry);
    }
    if (enough(seen.current)) onFound();
  };
  const path = usePath(go);
  return (
    <div
      ref={face}
      className="secret-glass"
      data-gone={gone}
      role="application"
      aria-label="A lens over the portrait. Move it with the arrow keys."
      aria-describedby={hintId}
      tabIndex={gone ? -1 : 0}
      onPointerDown={path.down}
      onPointerMove={path.hover}
      onPointerUp={path.end}
      onPointerCancel={path.end}
      onKeyDown={(e) => {
        const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
        if (!step) return;
        e.preventDefault();
        go([[at.current[0] + step[0] * 0.07, at.current[1] + step[1] * 0.07]]);
      }}
    >
      <span ref={rim} className="secret-rim" />
    </div>
  );
}

/** A few, once. They belong to the garden behind the page and not to a party. */
function Petals() {
  return (
    <span className="secret-petals" aria-hidden="true">
      {[8, 22, 35, 47, 61, 74, 90].map((x, i) => (
        <i key={x} style={{ left: `${x}%`, "--i": i, "--drift": `${(i % 2 ? -1 : 1) * (14 + i * 5)}px` } as React.CSSProperties} />
      ))}
    </span>
  );
}
