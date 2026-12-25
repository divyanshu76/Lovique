/**
 * The card a chat app shows when the link is pasted.
 *
 * Three things decide what this is allowed to be.
 *
 * A crawler is not a recipient. It arrives with no cookie, follows no
 * redirect it has to authenticate for, and runs no JavaScript — so this
 * route cannot ask it for a passcode, and anything it can fetch is
 * effectively public. That is why this is never the photograph. It is a
 * separate picture, generated here, carrying a name and a line of text.
 *
 * It is only made at all if the sender ticked the box. Without that the
 * card falls back to the generic one, and the link reveals nothing but
 * that it is a LOVIQUE gift.
 *
 * And it is the reason the editor warns that an enabled preview can be
 * seen by anyone the link reaches, including anyone it is forwarded to.
 * Revoking stops this route serving — a card already cached by a chat
 * service is beyond anyone's reach here, and the editor says that too.
 */
import { ImageResponse } from "next/og";
import { readGift } from "@/lib/gift/store";
import { giftState } from "@/lib/gift/record";
import { storageReady } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A letter is waiting for you";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const record = storageReady() ? await readGift(token) : null;
  const state = giftState(record);
  // A sealed one may say whose it is. That is what the sender agreed to, and
  // it is all that is said.
  const who = record && (state === "ok" || state === "locked") && record.social ? record.gift.recipient.trim() : "";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(140deg, #DAEBE3 0%, #FDE8D3 62%, #F3C3B2 100%)",
          color: "#657166",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 34, letterSpacing: 10, opacity: 0.72 }}>LOVIQUE</div>
        <div style={{ fontSize: who ? 72 : 64, marginTop: 26, textAlign: "center", padding: "0 90px" }}>
          {who ? `${who}, a letter is waiting for you` : "A letter is waiting for you"}
        </div>
        <div style={{ fontSize: 30, marginTop: 30, opacity: 0.8 }}>
          Every pixel holds a little love.
        </div>
      </div>
    ),
    size,
  );
}
