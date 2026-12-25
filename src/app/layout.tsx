import type { Metadata, Viewport } from "next";
import "./globals.css";
import atlas from "@/lib/typography-engine/atlas-words.json";
import "./envelope.css";
import "./extras.css";
import "./music.css";

export const metadata: Metadata = {
  title: "LOVIQUE — every pixel holds a little love",
  description:
    "Their photo, rewritten in thousands of words. A live typography portrait built from “I love you” in 60+ languages, drawn entirely on your device, inside a Japanese spring garden.",
  applicationName: "LOVIQUE",
};

export const viewport: Viewport = {
  // Mint Mist: the colour the page settles to behind the garden.
  themeColor: "#daebe3",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        {/*
          The font subsets are static files, not modules: pulling them in with a
          plain link keeps the bundler out of the way and lets the browser cache
          each script's face on its own. Next would rather this were imported;
          it cannot be, because the file names the faces the portrait atlas
          needs and those are served from /public, not from the bundle.
        */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/fonts/fonts.css" />
        {/* The letters the portrait is made of. Wanted by every page here, and
            otherwise not asked for until all of the script has run. */}
        <link rel="preload" as="fetch" crossOrigin="anonymous" href={`/atlas/sharp.webp?v=${atlas.v}`} />
      </head>
      <body>{children}</body>
    </html>
  );
}
