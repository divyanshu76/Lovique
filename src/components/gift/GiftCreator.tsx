"use client";

/**
 * Wrapping a gift.
 *
 * Every field is live: the envelope beside the form is the same component
 * the recipient will open, with the same text in it, so there is no
 * difference between the preview and the thing. Limits are enforced on the
 * way in rather than checked on the way out, which is the only way to keep
 * a long name from running off the paper — a name cannot overflow an
 * envelope it was never allowed to be long enough to overflow.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { Envelope } from "@/components/envelope/Envelope";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { RISE, STAGGER, useStill } from "@/components/ui/motion";
import { canShare, copyText, shareLink } from "@/lib/gift/clipboard";
import { giftLink } from "@/lib/gift/share";
import { VideoExport } from "@/components/gift/VideoExport";
import {
  hostGift,
  hostingMinutes,
  readWithdrawalKey,
  revokeHosted,
  withdrawalKey,
  wrappingOf,
  type SentGift,
} from "@/lib/gift/upload";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { FramingId } from "@/lib/framing";
import type { StyleMode } from "@/lib/typography-engine/types";
import {
  LIMITS,
  PAPER_TONES,
  WAX_TONES,
  type GiftConfig,
  type PaperTone,
  type StampArt,
  type WaxTone,
} from "@/lib/gift/types";

type TextKey = keyof typeof LIMITS;

function Field({
  id,
  label,
  hint,
  value,
  onChange,
  limit,
  rows,
}: {
  id: TextKey;
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  limit: number;
  rows?: number;
}) {
  const left = limit - value.length;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label className="label" htmlFor={`gift-${id}`}>
          {label}
        </label>
        {left <= Math.max(12, Math.round(limit * 0.2)) ? (
          <span className="wrap-count" data-full={left === 0} aria-live="polite">
            {left} left
          </span>
        ) : null}
      </div>
      {rows ? (
        <textarea
          id={`gift-${id}`}
          className="field"
          rows={rows}
          value={value}
          placeholder={hint}
          maxLength={limit}
          onChange={(e) => onChange(e.target.value.slice(0, limit))}
        />
      ) : (
        <input
          id={`gift-${id}`}
          className="field"
          type="text"
          value={value}
          placeholder={hint}
          maxLength={limit}
          onChange={(e) => onChange(e.target.value.slice(0, limit))}
        />
      )}
    </div>
  );
}

/**
 * A link, as something to give rather than something to read.
 *
 * Neither of these addresses means anything to the person looking at them:
 * one is three hundred characters of encoded letter, the other a random
 * token. So they are never printed. What is shown is what the link does and
 * the two things anyone does with one.
 */
function ShareCard({
  title,
  note,
  link,
  shareTitle,
}: {
  title: string;
  note: string;
  link: () => string;
  shareTitle: string;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const native = useSyncExternalStore(NEVER, canShare, () => false);

  useEffect(() => {
    if (!said) return;
    const id = window.setTimeout(() => setSaid(null), 3200);
    return () => window.clearTimeout(id);
  }, [said]);

  const copy = async () =>
    setSaid((await copyText(link())) ? "Copied. Paste it wherever you talk to them." : BLOCKED);

  return (
    <div className="share">
      <span className="share-mark" aria-hidden="true">
        <LinkIcon />
      </span>
      <div>
        <p className="share-title">{title}</p>
        <p className="share-note" role="status">
          {said ?? note}
        </p>
      </div>
      <div className="share-acts">
        <Button variant="soft" className="btn-compact" onClick={copy}>
          Copy link
        </Button>
        {native ? (
          <Button
            variant="soft"
            className="btn-compact"
            onClick={async () => {
              if (!(await shareLink(link(), shareTitle))) await copy();
            }}
          >
            Share
          </Button>
        ) : null}
      </div>
    </div>
  );
}

const clockTime = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const NEVER = () => () => {};
const BLOCKED = "This browser would not allow copying. Try opening the page in Chrome or Safari.";

function LinkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1-1" />
    </svg>
  );
}

export function GiftCreator({
  gift,
  onChange,
  sent,
  onSent,
  onPreview,
  photo,
  crop,
  framing,
  colour,
}: {
  /** Held by the page, so that looking at the gift does not lose the words. */
  gift: GiftConfig;
  onChange: (gift: GiftConfig) => void;
  /** The gift that has been sent to storage, if one has. */
  sent: SentGift | null;
  onSent: (sent: SentGift | null) => void;
  /** Opens the finished gift in the full experience. */
  onPreview: () => void;
  /** The picture, when there is one to send. */
  photo: DecodedPhoto | null;
  crop: CropTransform;
  framing: FramingId;
  colour: StyleMode;
}) {
  const still = useStill();

  /*
    Two kinds of link, and the difference is the whole privacy question.

    The fragment link carries words only and never reaches a server, so the
    photograph cannot travel with it, and whoever opens it is told so. The
    hosted link brings the picture, because that is kept in private storage
    for as long as the gift is open. It is only offered where the deployment
    actually has storage configured, and where it is it comes first: a sender
    who copies the first link they see means the gift, picture and all.

    Null until the server has said which, so that nothing changes places.
  */
  const [minutes, setMinutes] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [passcode, setPasscode] = useState("");
  const [social, setSocial] = useState(false);
  const [keyCopied, setKeyCopied] = useState<boolean | null>(null);

  useEffect(() => {
    let gone = false;
    void hostingMinutes().then((n) => {
      if (!gone) setMinutes(n);
    });
    return () => {
      gone = true;
    };
  }, []);

  // A link that has stopped working is not left on the table to be copied.
  useEffect(() => {
    if (!sent) return;
    const id = window.setTimeout(() => {
      onSent(null);
      setTrouble("The link you made has expired. You can make a new one.");
    }, Math.max(0, sent.until - Date.now()));
    return () => window.clearTimeout(id);
  }, [sent, onSent]);

  const send = async () => {
    if (!photo) return;
    setSending(true);
    setTrouble(null);
    setKeyCopied(null);
    try {
      onSent(await hostGift({ photo, gift, crop, framing, colour, passcode, social }));
    } catch (err) {
      setTrouble(err instanceof Error ? err.message : "The gift could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const withdraw = async () => {
    if (!sent) return;
    setSending(true);
    setTrouble(null);
    try {
      await revokeHosted(sent.token, sent.manageKey);
      onSent(null);
      setTrouble("That gift has been withdrawn. The photograph is deleted.");
    } catch (err) {
      setTrouble(err instanceof Error ? err.message : "It could not be withdrawn.");
    } finally {
      setSending(false);
    }
  };

  const set = <K extends keyof GiftConfig>(key: K, value: GiftConfig[K]) =>
    onChange({ ...gift, [key]: value });

  const changed =
    sent !== null &&
    (sent.photo !== photo || sent.wrapping !== wrappingOf({ gift, crop, framing, colour }));

  const shareTitle = "Someone has wrapped something for you";

  const wordsOnly = (
    <>
      <ShareCard
        title="The letter on its own"
        note="Your words and the envelope, without the photograph."
        link={() => giftLink(gift)}
        shareTitle={shareTitle}
      />
      <p className="wrap-note">
        This link never sends what you wrote to a server, this one included, so
        it does not expire and it cannot carry your photograph: whoever opens it
        reads the letter and is told that the picture was not sent.
        {minutes === 0
          ? " Links that bring the picture are not switched on for this site yet."
          : ""}
      </p>
    </>
  );

  return (
    <div className="wrap-grid">
      <motion.div
        className="wrap-fields"
        variants={STAGGER}
        initial={still ? false : "hidden"}
        animate="shown"
      >
        <motion.div variants={RISE} className="contents">
          <Field
            id="recipient"
            label="Who it is for"
            hint="My dearest"
            value={gift.recipient}
            onChange={(v) => set("recipient", v)}
            limit={LIMITS.recipient}
          />
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <Field
            id="sender"
            label="Who it is from"
            hint="Someone who loves you"
            value={gift.sender}
            onChange={(v) => set("sender", v)}
            limit={LIMITS.sender}
          />
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <Field
            id="envelopeMessage"
            label="On the envelope"
            hint="A little piece of my heart, wrapped just for you."
            value={gift.envelopeMessage}
            onChange={(v) => set("envelopeMessage", v)}
            limit={LIMITS.envelopeMessage}
            rows={2}
          />
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <Field
            id="letterMessage"
            label="The letter inside"
            hint="Write the thing you would say out loud."
            value={gift.letterMessage}
            onChange={(v) => set("letterMessage", v)}
            limit={LIMITS.letterMessage}
            rows={6}
          />
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <Field
            id="portraitTitle"
            label="Above the picture"
            hint="until it became you"
            value={gift.portraitTitle}
            onChange={(v) => set("portraitTitle", v)}
            limit={LIMITS.portraitTitle}
          />
        </motion.div>

        <motion.div variants={RISE} className="contents">
          <div>
            <span className="label">Wax</span>
            <div className="mt-2">
              <SegmentedControl
                label="Wax"
                value={gift.wax}
                onChange={(v) => set("wax", v)}
                options={(Object.keys(WAX_TONES) as WaxTone[]).map((k) => ({ id: k, label: WAX_TONES[k].label, swatch: WAX_TONES[k].body, hint: `${WAX_TONES[k].label} sealing wax` }))}
              />
            </div>
          </div>
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <div>
            <span className="label">Pressed into the wax</span>
            <div className="mt-2">
              <SegmentedControl
                label="Pressed into the wax"
                value={gift.stamp}
                onChange={(v) => set("stamp", v)}
                options={[
                  { id: "blossom" as StampArt, label: "Blossom", hint: "A cherry blossom" },
                  { id: "heart" as StampArt, label: "Heart", hint: "A heart" },
                  { id: "monogram" as StampArt, label: "Monogram", hint: "Your initial, or the LOVIQUE L" },
                ]}
              />
            </div>
          </div>
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <div>
            <span className="label">Paper</span>
            <div className="mt-2">
              <SegmentedControl
                label="Paper"
                value={gift.paper}
                onChange={(v) => set("paper", v)}
                options={(Object.keys(PAPER_TONES) as PaperTone[]).map((k) => ({ id: k, label: PAPER_TONES[k].label, swatch: PAPER_TONES[k].face, hint: `${PAPER_TONES[k].label} envelope paper` }))}
              />
            </div>
          </div>
        </motion.div>
      </motion.div>

      <div className="wrap-preview">
        <Envelope gift={gift} />

        <Button variant="primary" onClick={onPreview} className="w-full">
          Open it yourself
        </Button>

        {minutes ? (
          <div className="wrap-host">
            <h3 className="label">Send it, picture and all</h3>
            <p className="wrap-note">
              This puts your photograph in private storage so the gift works on
              anyone&rsquo;s phone. Be clear about what that means: the picture
              leaves this device. It is kept where only this site can read it,
              never at a public address. For {minutes} minutes after you make it,
              anyone holding the link can open it, as often as they like. Then
              it closes. You can take it back sooner.
            </p>

            {sent ? (
              <>
                <ShareCard
                  title={changed ? "The gift you made earlier" : "Your gift is ready"}
                  note={
                    changed
                      ? `Without what you have changed since. Open until ${clockTime(sent.until)}.`
                      : `The picture, the letter and the envelope, on any phone. Open until ${clockTime(sent.until)}.`
                  }
                  link={() => `${window.location.origin}/gift/${sent.token}`}
                  shareTitle={shareTitle}
                />
                <div className="share">
                  <span className="share-mark" aria-hidden="true">
                    <KeyIcon />
                  </span>
                  <div>
                    <p className="share-title">Your withdrawal key</p>
                    <p className="share-note" role="status">
                      {keyCopied === null
                        ? "For taking the gift back later. It is given out once, and we cannot look it up."
                        : keyCopied
                          ? "Copied. Keep it to yourself: whoever has it can delete the gift."
                          : BLOCKED}
                    </p>
                  </div>
                  <div className="share-acts">
                    <Button
                      variant="soft"
                      className="btn-compact"
                      onClick={async () =>
                        setKeyCopied(await copyText(withdrawalKey(sent)))
                      }
                    >
                      Copy key
                    </Button>
                    <Button
                      variant="quiet"
                      className="btn-compact"
                      onClick={withdraw}
                      disabled={sending}
                    >
                      Withdraw now
                    </Button>
                  </div>
                </div>
                {changed ? (
                  <Button variant="soft" className="btn-compact" onClick={() => onSent(null)}>
                    Make a new link
                  </Button>
                ) : null}
                {trouble ? (
                  <p className="notice" role="status">
                    {trouble}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <label className="label" htmlFor="gift-pass-set">
                  Passcode, if you want one
                </label>
                <input
                  id="gift-pass-set"
                  className="field"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value.slice(0, 32))}
                  placeholder="Leave empty for none"
                  autoComplete="off"
                />

                <label className="wrap-check">
                  <input
                    type="checkbox"
                    checked={social}
                    onChange={(e) => setSocial(e.target.checked)}
                  />
                  <span>
                    Put their name on the chat preview. Anyone the link reaches,
                    including anyone it is forwarded to, can see that preview
                    without opening the gift — and once a chat app has cached
                    it, withdrawing the gift cannot pull it back from them. Your
                    photograph is never used for it.
                  </span>
                </label>

                {trouble ? (
                  <p className="notice" role="status">
                    {trouble}
                  </p>
                ) : null}

                <Button
                  variant="primary"
                  onClick={send}
                  disabled={sending || !photo}
                  className="w-full"
                >
                  {sending ? "Sending…" : "Send the picture and make a link"}
                </Button>
                {!photo ? (
                  <p className="wrap-note">
                    There is no photograph to send yet — choose one first.
                  </p>
                ) : null}

                <TakeBack />
              </>
            )}
          </div>
        ) : null}
        {minutes === 0 ? wordsOnly : null}

        <VideoExport
          photo={photo}
          crop={crop}
          framing={framing}
          colour={colour}
          title={gift.portraitTitle}
          signature={gift.sender}
        />

        {minutes ? <div className="wrap-host">{wordsOnly}</div> : null}
      </div>
    </div>
  );
}

/**
 * For the sender who closed the tab. The key they were given is only worth
 * keeping if there is somewhere to bring it back to.
 */
function TakeBack() {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const go = async () => {
    const parts = readWithdrawalKey(key);
    if (!parts) {
      setSaid("That does not look like a withdrawal key.");
      return;
    }
    setBusy(true);
    try {
      await revokeHosted(parts.token, parts.manageKey);
      setKey("");
      setSaid("That gift has been withdrawn. The photograph is deleted.");
    } catch {
      setSaid("That gift could not be withdrawn. The key may be wrong, or it may already be gone.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="takeback">
      <summary>Take back a gift you sent earlier</summary>
      <label className="label" htmlFor="gift-key">
        Withdrawal key
      </label>
      <input
        id="gift-key"
        className="field"
        type="password"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        autoComplete="off"
        placeholder="Paste it here"
      />
      <Button variant="soft" className="btn-compact" onClick={go} disabled={busy || !key.trim()}>
        {busy ? "Withdrawing…" : "Withdraw that gift"}
      </Button>
      {said ? (
        <p className="notice" role="status">
          {said}
        </p>
      ) : null}
    </details>
  );
}

function KeyIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8M16 7l3 3" />
    </svg>
  );
}
