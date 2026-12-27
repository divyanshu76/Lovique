/** What is kept of anybody, for how long, and who else is asked. Kept to what the code does. */
import type { Metadata } from "next";
import { LIFETIME_MINUTES } from "@/lib/gift/lifetime";

export const metadata: Metadata = {
  title: "Privacy and terms — LOVIQUE",
  description: "What LOVIQUE keeps, for how long, and what Spotify is told when a song plays.",
};

const out = { target: "_blank", rel: "noopener" } as const;

export default function Page() {
  return (
    <div className="page gift-closed privacy">
      <main className="gift-closed-card">
        <h1>Privacy and terms</h1>

        <h2>Making a portrait</h2>
        <p>Your photograph is opened and drawn on your own device. It is not sent anywhere while you do that. There are no accounts, no analytics and no advertising of ours.</p>

        <h2>Making a link</h2>
        <p>
          When you create a gift link, we store what is in the gift: a copy of the cropped photograph without its hidden details such as
          place and camera, your letter and names, and, if you added them, the hidden message, the recording of your voice, and the song.
          For a song from our list we store which song it is and who plays it. For one from your device we store only the part you chose.
        </p>
        <p>
          It is kept in private storage at Cloudflare, and the site runs on Vercel. Anybody who has the link can open the gift, and needs the passcode if you set one.
          A link works for {LIFETIME_MINUTES} minutes, or for a Time Capsule until the day it closes, and you can withdraw it sooner. The files are deleted soon after.
          Opening a gift with a passcode puts one cookie on that device, so that it is not asked for again. To stop misuse, the server counts requests by internet address for a while.
        </p>

        <h2>Songs played by Spotify</h2>
        <p>
          The songs in our list are played by Spotify, on Spotify&rsquo;s own card. Nothing is loaded from Spotify until somebody presses play on one, or opens a letter that says it opens with one.
          From then on Spotify receives what a browser always sends, such as the internet address and the kind of device, and that the card is on this site.
          Spotify, and others it works with, may place and read cookies and similar things on the device to learn how it is used. You can block or delete cookies in your browser&rsquo;s settings, and the rest of the gift works without the song.
          We do not send Spotify the gift, its link or anybody&rsquo;s name, and we are not told who listened.
        </p>
        <p>
          Playing one is subject to <a href="https://www.spotify.com/legal/end-user-agreement/" {...out}>Spotify&rsquo;s terms</a> and <a href="https://www.spotify.com/legal/privacy-policy/" {...out}>Spotify&rsquo;s privacy policy</a>.
          The songs belong to their owners. LOVIQUE is not connected with them or with Spotify.
        </p>

        <h2>What you put in a gift</h2>
        <p>Only share photographs, words, recordings and songs that you made or have permission to share.</p>

        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn btn-compact">Back to LOVIQUE</a>
      </main>
    </div>
  );
}
