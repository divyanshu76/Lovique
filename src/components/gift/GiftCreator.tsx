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

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Envelope } from "@/components/envelope/Envelope";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { RISE, STAGGER, useStill } from "@/components/ui/motion";
import { giftLink } from "@/lib/gift/share";
import { VideoExport } from "@/components/gift/VideoExport";
import {
  hostGift,
  hostingAvailable,
  revokeHosted,
  type HostedGiftResult,
} from "@/lib/gift/upload";
import type { DecodedPhoto } from "@/lib/image-processing/decode";
import type { CropTransform } from "@/lib/image-processing/sampler";
import type { FramingId } from "@/lib/framing";
import type { StyleMode } from "@/lib/typography-engine/types";
import {
  GIFT_DEFAULT,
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

export function GiftCreator({
  initial,
  onPreview,
  photo,
  crop,
  framing,
  colour,
}: {
  initial?: Partial<GiftConfig>;
  /** Opens the finished gift in the full experience. */
  onPreview: (gift: GiftConfig) => void;
  /** The picture, when there is one to send. */
  photo?: DecodedPhoto | null;
  crop?: CropTransform;
  framing?: FramingId;
  colour?: StyleMode;
}) {
  const [gift, setGift] = useState<GiftConfig>({ ...GIFT_DEFAULT, ...initial });
  const [copied, setCopied] = useState(false);
  const still = useStill();

  /*
    Two kinds of link, and the difference is the whole privacy question.

    The fragment link carries words only and never reaches a server, so the
    photograph cannot travel with it — open it on another phone and you get
    the sample. The hosted link works anywhere, because the picture is kept
    in private storage. The second one is only offered where the deployment
    actually has storage configured, so nobody is shown a button that
    cannot work.
  */
  const [hosting, setHosting] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<HostedGiftResult | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [expiresDays, setExpiresDays] = useState<number | null>(null);
  const [passcode, setPasscode] = useState("");
  const [social, setSocial] = useState(false);

  useEffect(() => {
    let gone = false;
    void hostingAvailable().then((ok) => {
      if (!gone) setHosting(ok);
    });
    return () => {
      gone = true;
    };
  }, []);

  const send = async () => {
    if (!photo) return;
    setSending(true);
    setTrouble(null);
    try {
      setSent(
        await hostGift({
          photo,
          gift,
          crop: crop ?? { zoom: 1, offsetX: 0, offsetY: 0 },
          framing: framing ?? "portrait",
          colour: colour ?? "warm",
          expiresDays,
          passcode,
          social,
        }),
      );
    } catch (err) {
      setTrouble(err instanceof Error ? err.message : "The gift could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const withdraw = async () => {
    if (!sent) return;
    setSending(true);
    try {
      await revokeHosted(sent.token, sent.manageKey);
      setSent(null);
      setTrouble("That gift has been withdrawn. The photograph is deleted.");
    } catch (err) {
      setTrouble(err instanceof Error ? err.message : "It could not be withdrawn.");
    } finally {
      setSending(false);
    }
  };

  const hostedLink =
    sent && typeof window !== "undefined"
      ? `${window.location.origin}/gift/${sent.token}`
      : null;

  const set = <K extends keyof GiftConfig>(key: K, value: GiftConfig[K]) => {
    setGift((g) => ({ ...g, [key]: value }));
    setCopied(false);
  };

  const link = useMemo(() => giftLink(gift), [gift]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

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
                options={(Object.keys(WAX_TONES) as WaxTone[]).map((k) => ({ id: k, label: WAX_TONES[k].label, hint: `${WAX_TONES[k].label} sealing wax` }))}
              />
            </div>
          </div>
        </motion.div>
        <motion.div variants={RISE} className="contents">
          <div>
            <span className="label">Stamp</span>
            <div className="mt-2">
              <SegmentedControl
                label="Stamp"
                value={gift.stamp}
                onChange={(v) => set("stamp", v)}
                options={[
                  { id: "blossom" as StampArt, label: "Blossom", hint: "A cherry blossom stamp" },
                  { id: "heart" as StampArt, label: "Heart", hint: "A heart stamp" },
                  { id: "monogram" as StampArt, label: "Monogram", hint: "The LOVIQUE monogram" },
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
                options={(Object.keys(PAPER_TONES) as PaperTone[]).map((k) => ({ id: k, label: PAPER_TONES[k].label, hint: `${PAPER_TONES[k].label} envelope paper` }))}
              />
            </div>
          </div>
        </motion.div>
      </motion.div>

      <div className="wrap-preview">
        <Envelope gift={gift} />

        <div className="flex w-full flex-wrap gap-3">
          <Button variant="primary" onClick={() => onPreview(gift)} className="flex-1">
            Open it yourself
          </Button>
          <Button variant="soft" onClick={copy} className="btn-compact flex-1">
            {copied ? "Link copied" : "Copy the link"}
          </Button>
        </div>

        <p className="wrap-link">{link}</p>
        <p className="wrap-note">
          This link carries your words and nothing else. They are written after
          the <code> # </code>, which browsers never send to a server — so no
          one, this site included, receives what you wrote. The photograph
          stays on this device, which also means it will not be there when
          someone else opens the link: they will see the sample picture.
        </p>

        <VideoExport
          photo={photo ?? null}
          crop={crop ?? { zoom: 1, offsetX: 0, offsetY: 0 }}
          framing={framing ?? "portrait"}
          colour={colour ?? "warm"}
          title={gift.portraitTitle}
          signature={gift.sender}
        />

        {hosting ? (
          <div className="wrap-host">
            <h3 className="label">Or send the picture too</h3>
            <p className="wrap-note">
              This puts your photograph in private storage so the gift works on
              anyone&rsquo;s phone. Be clear about what that means: the picture
              leaves this device. It is kept where only this site can read it,
              never at a public address, and anyone holding the link can open
              it. You can take it back at any time.
            </p>

            {sent && hostedLink ? (
              <>
                <p className="wrap-link">{hostedLink}</p>
                <p className="wrap-note">
                  Keep this key somewhere safe. It is the only way to withdraw
                  the gift, and it is shown once — we store nothing that could
                  reproduce it.
                </p>
                <p className="wrap-link">{sent.manageKey}</p>
                <div className="flex w-full flex-wrap gap-3">
                  <Button
                    variant="soft"
                    className="btn-compact flex-1"
                    onClick={() => void navigator.clipboard.writeText(hostedLink)}
                  >
                    Copy this link
                  </Button>
                  <Button
                    variant="quiet"
                    className="btn-compact flex-1"
                    onClick={withdraw}
                    disabled={sending}
                  >
                    Withdraw the gift
                  </Button>
                </div>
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

                <span className="label">It stops working after</span>
                <SegmentedControl
                  label="Expiry"
                  value={String(expiresDays ?? 0)}
                  onChange={(v) => setExpiresDays(Number(v) || null)}
                  options={[
                    { id: "0", label: "Never", hint: "The link keeps working" },
                    { id: "7", label: "A week", hint: "Stops working in seven days" },
                    { id: "30", label: "A month", hint: "Stops working in thirty days" },
                  ]}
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

                {trouble ? <p className="wrap-note">{trouble}</p> : null}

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
              </>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
