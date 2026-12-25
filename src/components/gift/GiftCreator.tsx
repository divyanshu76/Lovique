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

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { Envelope } from "@/components/envelope/Envelope";
import { Button } from "@/components/ui/Button";
import { GrowingTextarea } from "@/components/ui/GrowingTextarea";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { RISE, STAGGER, useStill } from "@/components/ui/motion";
import { canShare, copyText, shareLink } from "@/lib/gift/clipboard";
import { giftLink } from "@/lib/gift/share";
import { VideoExport } from "@/components/gift/VideoExport";
import { CapsuleIcon, Extra, SecretIcon, VoiceIcon } from "@/components/extras/Extra";
import { SecretEditor } from "@/components/extras/SecretEditor";
import { OnTheLabel, SongChoice, SongIcon } from "@/components/music/SongChoice";
import { VoiceLetter } from "@/components/extras/VoiceLetter";
import { CapsuleSettings, hereZone } from "@/components/extras/CapsuleSettings";
import type { Extras } from "@/lib/gift/extras";
import { dayIn, momentOf, placeOf, timeIn, weekdayIn } from "@/lib/gift/when";
import {
  hostGift,
  hostingTerms,
  readWithdrawalKey,
  revokeHosted,
  unready,
  withdrawalKey,
  wrappingOf,
  type HostingTerms,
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
  // Something pasted that did not fit. It is said, and not just cut short.
  const [cut, setCut] = useState(false);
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
        <>
          <GrowingTextarea
            id={`gift-${id}`}
            rows={rows}
            value={value}
            placeholder={hint}
            maxLength={limit}
            aria-describedby={`gift-${id}-full`}
            onPaste={(e) => {
              const { selectionStart, selectionEnd } = e.currentTarget;
              const more = e.clipboardData.getData("text").replace(/\r\n?/g, "\n").length;
              setCut(value.length - (selectionEnd - selectionStart) + more > limit);
            }}
            onChange={(e) => onChange(e.target.value.slice(0, limit))}
          />
          <p id={`gift-${id}-full`} className="wrap-full" role="status">
            {left > 0 ? "" : cut ? `Only the first ${limit} characters fit, so the end was left out.` : `That is all ${limit} characters it can hold.`}
          </p>
        </>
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
/** How long the link still works for, by the second. What ends it is the server; this only says so. */
function TimeLeft({ until }: { until: number }) {
  const [left, setLeft] = useState(() => until - Date.now());
  useEffect(() => {
    const tick = () => setLeft(until - Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [until]);
  const s = Math.max(0, Math.ceil(left / 1000));
  return (
    <p className="time-left" role="timer" data-soon={s <= 300}>
      <span>This link works for another</span>
      <strong>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</strong>
    </p>
  );
}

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

/** The whole of it, day and place, so that nothing about it can be mistaken. */
const momentWords = (ms: number, zone: string) =>
  `${weekdayIn(ms, zone)}, ${dayIn(ms, zone)}, ${timeIn(ms, zone)} in ${placeOf(zone)}`;

const WITHDRAWN = (deleted: boolean) =>
  deleted
    ? "That gift has been withdrawn, and everything in it is deleted."
    : "That gift has been withdrawn and nobody can open it. Its files are still being cleared, which can take a day.";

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
  extras,
  onExtras,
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
  /** What is tucked in with it. Held by the page for the same reason. */
  extras: Extras;
  onExtras: (extras: Extras) => void;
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
  const [terms, setTerms] = useState<HostingTerms | null>(null);
  const minutes = terms && terms.minutes;
  const [sealing, setSealing] = useState(false);
  const [sending, setSending] = useState(false);
  const [gone, setGone] = useState(0);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [passcode, setPasscode] = useState("");
  const [social, setSocial] = useState(false);
  const [keyCopied, setKeyCopied] = useState<boolean | null>(null);

  useEffect(() => {
    let gone = false;
    void hostingTerms().then((t) => {
      if (!gone) setTerms(t);
    });
    return () => {
      gone = true;
    };
  }, []);

  // A link that has stopped working is not left on the table to be copied.
  useEffect(() => {
    if (!sent) return;
    // Longer than a timer can count, which is what a capsule is. Asked for one
    // of those, a timer goes off at once.
    const left = sent.until - Date.now();
    if (left > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => {
      onSent(null);
      setTrouble("The link you made has expired. You can make a new one.");
    }, Math.max(0, left));
    return () => window.clearTimeout(id);
  }, [sent, onSent]);

  const { secret, voice, music, capsule } = extras;
  const tune = music.on ? music.song : null;
  const opening = capsule.on ? momentOf(capsule.date, capsule.time, capsule.zone) : null;

  /** A day cannot be changed afterwards, so it is read back before it is kept. */
  const ask = () => {
    const why = unready(extras, terms?.maxDays ?? 0);
    setTrouble(why);
    if (why) return;
    if (capsule.on) setSealing(true);
    else void send();
  };

  const send = async () => {
    if (!photo) return;
    setSealing(false);
    // Asked again: they may have thought about it for longer than there was.
    const why = unready(extras, terms?.maxDays ?? 0);
    if (why) return setTrouble(why);
    setSending(true);
    setGone(0);
    setTrouble(null);
    setKeyCopied(null);
    try {
      onSent(await hostGift({ photo, gift, crop, framing, colour, passcode, social, extras }, (part) => setGone(Math.round(part * 100))));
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
      const deleted = await revokeHosted(sent.token, sent.manageKey);
      onSent(null);
      setTrouble(WITHDRAWN(deleted));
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
    (sent.photo !== photo || sent.wrapping !== wrappingOf({ gift, crop, framing, colour, extras }));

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
        {secret.on || voice.on || music.on || capsule.on
          ? " The hidden message, your voice, the song and the waiting stay behind too."
          : ""}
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

        {/* Only where a gift can be sent whole. None of these can travel in the
            link that carries nothing but words. */}
        {minutes && terms ? (
          <motion.div className="extras" initial={still ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <Extra
              icon={<SecretIcon />}
              title="A Little Secret, Just for You"
              text="Hide a message inside your artwork. Let them discover it when the moment feels right."
              on={secret.on}
              onToggle={(on) => onExtras({ ...extras, secret: { ...secret, on } })}
            >
              <SecretEditor
                value={secret}
                onChange={(next) => onExtras({ ...extras, secret: next })}
                photo={photo}
                crop={crop}
                framing={framing}
              />
            </Extra>
            <Extra
              icon={<VoiceIcon />}
              title="Let Them Hear Your Heart"
              text="Sometimes, a voice says what words cannot."
              on={voice.on}
              onToggle={(on) => onExtras({ ...extras, voice: { ...voice, on } })}
            >
              <VoiceLetter value={voice.recording} onChange={(recording) => onExtras({ ...extras, voice: { ...voice, recording } })} />
            </Extra>
            <Extra
              icon={<SongIcon />}
              title="A Song for the Two of You"
              text="Let a melody begin as they open your letter."
              on={music.on}
              onToggle={(on) => onExtras({ ...extras, music: { ...music, on } })}
            >
              <SongChoice value={music} onChange={(next) => onExtras({ ...extras, music: next })} />
            </Extra>
            <Extra
              icon={<CapsuleIcon />}
              title="Save This Moment for Later"
              text="Some surprises are worth waiting for."
              on={capsule.on}
              onToggle={(on) => {
                setSealing(false);
                onExtras({ ...extras, capsule: { ...capsule, on, zone: capsule.zone || hereZone() } });
              }}
            >
              <CapsuleSettings
                value={capsule}
                onChange={(next) => {
                  setSealing(false);
                  onExtras({ ...extras, capsule: next });
                }}
                maxDays={terms.maxDays}
                openDays={terms.openDays}
              />
            </Extra>
          </motion.div>
        ) : null}
      </motion.div>

      <div className="wrap-preview">
        <Envelope gift={gift} />
        {tune ? <OnTheLabel track={tune.track} note="Plays as your letter opens" /> : null}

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
              never at a public address.{" "}
              {capsule.on
                ? `It stays shut until the day you chose. For ${terms?.openDays} days after that, anyone holding the link can open it, as often as they like. Then it closes. You can take it back at any time.`
                : `For ${minutes} minutes after you make it, anyone holding the link can open it, as often as they like. Then it closes. You can take it back sooner.`}
            </p>

            {sent ? (
              <>
                <ShareCard
                  title={changed ? "The gift you made earlier" : sent.sealed ? "Your gift is sealed" : "Your gift is ready"}
                  note={
                    sent.sealed
                      ? `${changed ? "Without what you have changed since. " : ""}It opens on ${momentWords(sent.sealed.opens, sent.sealed.zone)}.`
                      : changed
                      ? `Without what you have changed since. Open until ${clockTime(sent.until)}.`
                      : `The picture, the letter and the envelope, on any phone. Open until ${clockTime(sent.until)}.`
                  }
                  link={() => `${window.location.origin}/gift/${sent.token}`}
                  shareTitle={shareTitle}
                />
                {sent.sealed ? null : <TimeLeft until={sent.until} />}
                {sent.sealed ? (
                  <p className="notice">
                    Copy the link now, and the key below it. This page cannot find them again
                    later. Nobody is sent a reminder, so give them the link yourself, today or
                    on the day.
                  </p>
                ) : null}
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

                {sealing && opening?.ok ? (
                  <Sealing words={momentWords(opening.ms, capsule.zone)} onSeal={send} onBack={() => setSealing(false)} />
                ) : (
                  <Button
                    variant="primary"
                    onClick={ask}
                    disabled={sending || !photo}
                    className="w-full"
                  >
                    {sending ? (gone > 0 && gone < 100 ? `Sending… ${gone}%` : "Sending…") : capsule.on ? "Seal it until its day" : "Send the picture and make a link"}
                  </Button>
                )}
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
          song={tune}
        />

        {minutes ? <div className="wrap-host">{wordsOnly}</div> : null}
      </div>
    </div>
  );
}

/** The last look at the date. It takes the place of the button that asked for it. */
function Sealing({ words, onSeal, onBack }: { words: string; onSeal: () => void; onBack: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div ref={box} className="sealing" role="group" aria-labelledby="sealing-ask" tabIndex={-1}>
      <p id="sealing-ask" className="share-title">Seal it until {words}?</p>
      <p className="share-note">
        The day cannot be changed afterwards. You can still take the gift back.
      </p>
      <div className="extra-acts">
        <Button variant="primary" className="btn-compact" onClick={onSeal}>Seal it</Button>
        <Button variant="soft" className="btn-compact" onClick={onBack}>Go back</Button>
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
      const deleted = await revokeHosted(parts.token, parts.manageKey);
      setKey("");
      setSaid(WITHDRAWN(deleted));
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
