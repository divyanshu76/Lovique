/**
 * The answer to a gift link that has run out.
 *
 * A page cannot choose its own status code here: by the time it knows a gift
 * has expired it is already a 200. So this looks first, and where the time is
 * up it answers 410 itself, with a page that needs nothing else from the
 * server. Everything else goes on to the page, which checks again; this is an
 * answer given properly, not the lock on the door.
 */
import { NextResponse, type NextRequest } from "next/server";
import { CLOSED, MAKE_ONE } from "@/lib/gift/closed";
import { giftState } from "@/lib/gift/record";
import { readGift } from "@/lib/gift/store";
import { storageReady } from "@/lib/storage/r2";

export const config = { matcher: "/gift/:token" };

export async function proxy(req: NextRequest) {
  if (!storageReady()) return NextResponse.next();
  const token = req.nextUrl.pathname.split("/")[2] ?? "";
  // If storage does not answer, the page is the one with something to say.
  const record = await readGift(token).catch(() => null);
  if (giftState(record) !== "expired") return NextResponse.next();
  return new NextResponse(PAGE, {
    status: 410,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

const { title, body, quiet } = CLOSED.expired;

/** `GiftClosed`, by hand, in the colours and the clay of globals.css. */
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#daebe3">
<title>${title.replace(/\.$/, "")} · LOVIQUE</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/fonts/fonts.css">
<style>
*{box-sizing:border-box;margin:0;scrollbar-width:none}*::-webkit-scrollbar{display:none}
body{min-height:100svh;display:grid;place-items:center;padding:1.5rem;color:#39413a;
font-family:"Nunito",ui-sans-serif,system-ui,sans-serif;
background:radial-gradient(90% 60% at 88% 100%,rgb(243 195 178/.55),transparent),linear-gradient(160deg,#cfe6e6,#daebe3 45%,#fde8d3)}
main{display:grid;gap:1rem;justify-items:center;text-align:center;width:min(100%,27rem);padding:clamp(2rem,7vw,2.9rem) clamp(1.5rem,6vw,2.4rem);
border-radius:32px;background:#fde8d3;box-shadow:inset 2px 2.5px 3px rgb(255 255 255/.78),inset -3px -5px 9px rgb(196 138 104/.17),
1px 2px 3px rgb(101 113 102/.1),4px 11px 20px -8px rgb(101 113 102/.26),8px 22px 36px -20px rgb(101 113 102/.28)}
svg{width:74px;height:74px;filter:drop-shadow(2px 5px 6px rgb(143 90 72/.28))}
h1{font:600 clamp(1.5rem,5.6vw,1.95rem)/1.28 "Shippori Mincho","Noto Serif",Georgia,serif}
p{font-size:1rem;line-height:1.62;color:#5a655b;text-wrap:pretty}
a{margin-top:.5rem;display:inline-flex;align-items:center;min-height:3.1rem;padding:0 1.7rem;border-radius:999px;color:#39413a;font-weight:800;text-decoration:none;
background:linear-gradient(152deg,#f9d6c8,#f0b8a5);box-shadow:inset 2px 2.5px 3px rgb(255 255 255/.7),inset -3px -5px 9px rgb(176 98 78/.24),4px 11px 20px -8px rgb(101 113 102/.34)}
a:focus-visible{outline:3px solid #657166;outline-offset:3px}
small{margin-top:.4rem;font-size:.8rem;font-weight:800;letter-spacing:.22em;color:#657166}
</style>
</head>
<body>
<main>
<svg viewBox="-50 -50 100 100" aria-hidden="true"><g fill="#f3c3b2" stroke="#e0a08d" stroke-width="1.4">${[0, 72, 144, 216, 288]
  .map((a) => `<path transform="rotate(${a})" d="M0-5C-21-14-21-37-6-45L0-39 6-45C21-37 21-14 0-5Z"/>`)
  .join("")}</g><circle r="6.5" fill="#fff3ec" stroke="#e0a08d" stroke-width="1.4"/></svg>
<h1>${title}</h1>
<p>${body}</p>
<p>${quiet}</p>
<a href="/">${MAKE_ONE}</a>
<small>LOVIQUE</small>
</main>
</body>
</html>`;
