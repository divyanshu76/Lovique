import type { Metadata } from "next";
import { GiftPage } from "@/components/gift/GiftPage";

/*
  Server-rendered share metadata.

  It is deliberately generic. The gift's own words live in the URL fragment,
  which no crawler ever receives — the same property that keeps them off this
  site's servers keeps them out of a WhatsApp preview. A per-gift preview
  card would mean holding the gift somewhere a crawler can fetch it, which is
  a different product with a different privacy promise. See README.
*/
export const metadata: Metadata = {
  title: "LOVIQUE — a little surprise for you",
  description:
    "Someone has written you a letter. Open it to find their photograph, rewritten in thousands of words.",
  openGraph: {
    type: "website",
    siteName: "LOVIQUE",
    title: "LOVIQUE — a little surprise for you ❤",
    description:
      "Someone has written you a letter. Open it to find their photograph, rewritten in thousands of words.",
  },
  twitter: {
    card: "summary_large_image",
    title: "LOVIQUE — a little surprise for you ❤",
    description: "Someone has written you a letter.",
  },
};

export default function Page() {
  return <GiftPage />;
}
