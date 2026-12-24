"use client";

/**
 * What this thing actually does.
 *
 * Built on the native `<dialog>` element rather than a div with
 * `role="dialog"`. The platform then owns the parts that are easy to get
 * wrong and tedious to test: Escape closes it, focus is trapped inside it,
 * everything behind it goes inert, and screen readers announce it without
 * being told to. The styling is ours; the behaviour is the browser's.
 */

import { useCallback, useEffect, useRef } from "react";
import Image from "next/image";

interface Step {
  n: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    n: "1",
    title: "Choose your photo",
    body: "Pick a photograph you love. It is read in this tab \u2014 nothing is sent anywhere unless you later choose to host the gift.",
  },
  {
    n: "2",
    title: "Watch your portrait transform",
    body: "Every tone in the picture is redrawn as a word. Thousands of them, in dozens of languages, all of them saying the same thing.",
  },
  {
    n: "3",
    title: "Personalise your creation",
    body: "Choose the shape, the colour, and the words that sit above the picture. The portrait rebuilds as you change them.",
  },
  {
    n: "4",
    title: "Wrap it as a gift",
    body: "Put it in an envelope with their name, a message, and a wax seal pressed with your mark. They open it with a tap.",
  },
  {
    n: "5",
    title: "Share the love",
    body: "Make a private link, or keep the whole thing as an eighteen-second video you can send anywhere.",
  },
];

export function HowItWorks({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Escape fires `cancel` then `close`; the backdrop fires neither, so it is
  // handled below. Both routes end at the same callback.
  const closed = useCallback(() => onClose(), [onClose]);

  return (
    <dialog ref={ref} className="how" onClose={closed} aria-labelledby="how-title">
      <div
        className="how-sheet"
        onClick={(e) => e.stopPropagation()}
        role="document"
      >
        <div className="how-head">
          <h2 id="how-title">How LOVIQUE works</h2>
          <button
            type="button"
            className="how-x"
            onClick={onClose}
            aria-label="Close"
          >
            <span aria-hidden="true">&times;</span>
          </button>
        </div>

        <div className="how-show" aria-hidden="true">
          <Image
            src="/sample.webp"
            alt=""
            width={168}
            height={210}
            className="how-shot"
          />
          <span className="how-arrow">&rarr;</span>
          <span className="how-words">
            {"I love you ich liebe dich ti amo \u0906\u0908 \u0932\u0935 \u092F\u0942 \u0442\u0435\u0431\u044F \u043B\u044E\u0431\u043B\u044E te quiero \u611B\u3057\u3066\u308B je t'aime "
              .repeat(5)}
          </span>
        </div>

        <ol className="how-steps">
          {STEPS.map((s) => (
            <li key={s.n}>
              <span className="how-n" aria-hidden="true">{s.n}</span>
              <div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="how-foot">Every pixel holds a little love.</p>
      </div>
    </dialog>
  );
}
