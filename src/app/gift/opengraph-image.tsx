import { ImageResponse } from "next/og";

/**
 * The card a chat app shows when the link is pasted.
 *
 * Rendered on the server, at request time, from this file alone — no asset
 * to ship and nothing to keep in sync. It is the same card for every gift,
 * and that is the honest design rather than a limitation worked around: the
 * sender's words live in the URL fragment, which a crawler never receives,
 * and the photograph never leaves the sender's device at all. There is
 * nothing here that could be made personal without first making it public.
 */

export const runtime = "edge";
export const alt = "LOVIQUE — a little surprise for you";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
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
          background: "linear-gradient(150deg, #e4f0e9 0%, #daebe3 36%, #fde8d3 100%)",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* A few petals, so the card is not a plain gradient. */}
        {[
          [120, 90, 34],
          [980, 140, 26],
          [210, 470, 22],
          [1040, 460, 30],
          [640, 70, 18],
        ].map(([x, y, r], i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: r,
              height: r,
              borderRadius: "50% 0 50% 50%",
              background: i % 2 ? "#f3c3b2" : "#eeb6ba",
              opacity: 0.55,
              transform: `rotate(${i * 37}deg)`,
            }}
          />
        ))}

        <div
          style={{
            display: "flex",
            fontSize: 92,
            fontWeight: 800,
            letterSpacing: -2,
            color: "#657166",
          }}
        >
          LOVIQUE
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 18,
            fontSize: 34,
            fontStyle: "italic",
            color: "#7d8a7f",
          }}
        >
          Every pixel holds a little love.
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 54,
            padding: "22px 46px",
            borderRadius: 999,
            background: "#f3c3b2",
            color: "#5d4b41",
            fontSize: 32,
            fontWeight: 600,
          }}
        >
          A letter is waiting for you
        </div>
      </div>
    ),
    size,
  );
}
