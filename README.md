# LOVIQUE

Upload a photograph and watch it rewrite itself out of the words “I love you”, in
97 languages. The making of it happens on the device: the photograph is decoded,
re-exposed and turned into a texture in the browser. It leaves the device in one case
only, which is a sender choosing to host it so that it opens on somebody else's phone —
see [Cloudflare R2](#sending-the-picture-cloudflare-r2).

Built as a close recreation of `https://giftiee.in/love-photo`, worked out from that
site's own public pages.

```powershell
npm install; if ($?) { npm run dev }
```

Then open http://localhost:3000. The checks are `npm run lint`, `npm run typecheck` and
`npm test`; the tests need nothing installed beyond Node 24.

Five more drive the built site in an installed Chrome, with a stand-in for the bucket and a
clock the test can turn: after `npm run build`, `npm run test:share` gives, opens, reopens
and outlives a gift, `npm run test:letter` has its photograph arrive late, `npm run test:extras` hides, records and seals things and then
finds, hears and waits for them, `npm run test:finish` tries the calendar, the clock, the growing
fields and the header at ten widths, `npm run test:music` chooses songs and hears them, and `npm run test:film` makes real films and compares them frame by
frame with the page (it needs `ffmpeg`, and takes a few minutes).

---

## How it works

### The portrait is text, all the way down

Nothing on the stage is an image. The photograph never appears on screen — it only ever
reaches the eye as the colour and weight of about **ten thousand words**, laid out in 250
rows across a 4:5 frame. Press and hold the picture and the words under your finger swell
up so you can read them, and a chip names the language.

### Why WebGL rather than Canvas 2D

The obvious implementation is a loop of `fillText` calls. It does not work here. Ten
thousand words, each individually coloured and weighted, each drifting slightly, at sixty
frames a second is roughly two orders of magnitude more drawing than a 2D context will do
in a 16 ms budget — and the opening camera move, the magnifier and the per-word reveal all
need the whole picture redrawn every frame, not just once.

So the words are rasterised **once** into a texture atlas, and from then on the GPU does
the work: one instanced draw call places and shades every word in a single pass. The CPU's
job each frame is to hand over about a dozen numbers.

The cost of that choice is that text shaping has to happen before the GPU sees anything.
Hence the central decision in [`atlas.ts`](src/lib/typography-engine/atlas.ts): the atlas
holds **whole words**, not glyphs. Each phrase is painted into the atlas by the browser's
own text engine, which does the ligatures, the reordering and the joining — so Devanagari,
Arabic, Tamil, Thai and the rest come out correct. A per-glyph atlas would have to
re-implement shaping, and would get it wrong.

Two atlases come out of that pass: a sharp alpha mask for the letterforms, and a
quarter-size blurred one for the halo that makes four-pixel text read as light rather than
as dirt.

The atlas is the same on every device, so it is **made ahead of time**: `node
tools/bake-atlas.mjs` runs that very code in headless Chrome and saves two greyscale
pictures and a list of where each word is. The browser's text engine still does the
shaping; it just does it once, for everybody, instead of on every visitor's phone. If the
pictures do not arrive the page builds the atlas itself, as it always used to. Run the
script again after changing a phrase or a font — `npm test` fails until you do.

### Why the photograph is re-exposed before anything is drawn

Text is a poor medium for a picture. It has almost no dynamic range, and whatever the
camera metered for is usually wrong once brightness is being spent on *stroke weight*
rather than on light. [`tone.ts`](src/lib/image-processing/tone.ts) therefore re-exposes
every photograph before it reaches the GPU:

- a percentile stretch, so a few bright specks don't define the white point;
- **auto-exposure**: the gamma is chosen so the average brightness lands on 0.4. This is
  the single most important parameter in the project. Without it, a dark photograph and a
  bright one produce portraits of visibly different weight and every picture needs
  hand-tuning;
- a gentle S-curve, a vignette centred slightly above the middle where a face usually is,
  and a fade at the frame's edge so the portrait dissolves into the surrounding words
  rather than ending on a cut line.

The result is one RGBA texture where the colour channels carry hue and **the alpha channel
carries the tone map**. The shader reads tone from alpha and never sees the original
exposure at all. That is also what makes the two colour variants share one contrast curve:
*Warm ivory* multiplies an ivory hue by tone, *Full colour* divides out the photograph's
brightest channel to keep only its hue and relights it by the same tone. They differ by one
uniform.

### Framing is a real change, not a crop

The portrait lives in a world one unit tall and `aspect` units wide. Choosing 4:5, 1:1 or
4:3 changes that width, which re-crops the source, re-runs the tone map and re-lays the
words — so 4:3 is genuinely a wider picture made of *more* words, not the same picture
letterboxed. See [`framing.ts`](src/lib/framing.ts).

Height is the fixed side on purpose: the 250 rows of text are what carry the detail, so
every framing gets the same vertical resolution and a wider one simply gets more words per
row — never fewer, and never smaller. Switching keeps the glyph atlas, which is by far the
expensive part, and rebuilds only the arrangement, so it costs a few milliseconds rather
than a reload.

The stage is given the chosen aspect ratio exactly. The renderer fills the stage's height
with the picture's height, so matching shapes is what guarantees the whole portrait is
always on screen — there is no crop at any size.

### The animation is one pure function

[`timeline.ts`](src/lib/typography-engine/timeline.ts) maps elapsed seconds to every
animated value — camera, reveal, captions, the spotlight tour. No tweens in flight, no
animation state to get out of step. Replaying is setting the clock back to zero.

Per-frame values are written to the DOM through refs rather than React state: at sixty
frames a second, sixty renders a second of a tree that cannot usefully change that often is
simply waste.

## The surface

The page is built out of one raised surface used at three weights — a card, a
panel, a button — and the whole of claymorphism is in how that surface is lit.
Three layers do it: a cool ambient shadow well below, a tighter key shadow just
under the edge, and a pale inset highlight along the top where the light lands.
Press it and those swap for an inset pair, so the thing sits down into its own
shadow rather than shrinking. Type into it and it starts inset: anything you
put something *into* is a well, anything you act *on* is raised, and that one
rule is what makes the controls legible without labels explaining them.

The light comes from above and slightly left, everywhere, without exception. A
page of clay surfaces lit from different directions is just a page of drop
shadows, and the eye notices long before it can say why.

One thing is deliberately not clay: the portrait's own panel is dark, and has
to be. The words are drawn as additive light — brightness added to blackness —
so a pale surface behind them would show almost nothing. It is framed in clay
and sits in the page like lacquer in a tray, but the dark inside the frame is
load-bearing, not a style choice.

## Keeping it smooth

Four things made a phone stutter, and none of them was the portrait itself.

**Too much going on at once.** The portrait, the petals and the butterflies each ran a loop
of their own. There is one now, in [`pulse.ts`](src/lib/render/pulse.ts): the portrait goes
first, and the scenery gives way while you scroll or when frames run long. Nothing is drawn
for a hidden tab or a portrait that is off the screen.

**Work in one breath.** Building the atlas, toning the photograph and shaping the butterfly
wings each held the page still for as long as they took. The atlas is baked, photographs are
decoded and toned in a [worker](src/lib/image-processing/prepare.worker.ts) (with a path
that yields on the main thread where there is none), shaders compile in the background, and
the wings no longer make thirty million comparisons to find their own edges.

**The address bar.** It changes the window's height all the way through a scroll, and every
canvas was resized to follow. They are sized for the tallest the screen gets, and left.

**A picture sharper than the device could draw.** [`governor.ts`](src/lib/render/governor.ts)
watches how long frames really take. It lowers the canvas resolution when they run long,
raises it again slowly, and settles at an even thirty when pixels turn out not to be the
problem.

Before and after, measured back to back on one machine: headless Chrome emulating a 390×844
phone at 3× density with the processor slowed four times, on Intel Iris Xe graphics. **This is
emulation, not a phone.** It says what got cheaper, not what any given handset will do.

| | before | after |
| --- | --- | --- |
| longest block while loading | 1127 ms | 248 ms |
| blocked in total while loading | 2228 ms | 597 ms |
| at rest | 48 fps | 60 fps |
| scrolling | 44 fps | 60 fps |
| address bar sliding, canvas resizes | 40 | 0 |
| large photo to cropper | 765 ms | 291 ms |
| dragging the crop | 42 fps | 60 fps |
| longest block on “Use this photo” | 465 ms | 76 ms |
| longest block on changing the framing | 594 ms | none |

## The envelope

The gift arrives as a letter: a sealed envelope with the recipient's name written on it. The
camera moves in, the wax cracks and falls away in pieces, the flap bends back on itself, a
folded letter rises out of the pocket, opens in three, and waits to be read.

**It is CSS 3D over baked paper.** The motion needs real perspective, real depth order and
text that stays text, which CSS has, and no second WebGL context, which a phone would feel.
What CSS cannot do is paper, so [`bake-envelope.mjs`](tools/bake-envelope.mjs) does that
ahead of time: a height field of fibre, folds, layered thickness and soft edges, lit from
the same upper left as everything else, for each of the three papers. One envelope is about
110 KB of pictures.

**The flap is six strips, not one board**, each hinged on the last, so that it curls as it
lifts. The back of it is the lining.

**The seal is pressed on the spot**, because it carries the sender's initial.
[`wax.ts`](src/lib/envelope/wax.ts) builds a height field — a pooled rim, a stamped well, the
emblem raised in it — and lights it. The six pieces it breaks into are cut from the same
pixels, so together they are exactly the seal.

**The letter waits.** It gives a reading time that grows with its length, stops the clock
altogether if it is touched, and always has a button to go on.

**One timeline runs all of it**, and every stage is mounted from the first frame, so nothing
is built halfway through. Under `prefers-reduced-motion` the envelope simply opens to the
letter, and the portrait is a finished still with a button that plays it.

## What the link carries, and what it cannot

The gift travels in the URL's **fragment** — the part after the `#`, which
browsers never put on the wire. Nothing is stored, nothing is received, and
there is nothing to revoke because there is nothing held. Links are clamped
on the way back in: every field is cut to the same limit the editor enforces
and anything unexpected falls back to a default, so a hand-edited link
cannot make the page render something the editor could not have produced.

**The photograph does not travel with it.** This is the one real limit, and
it is a direct consequence of the promise the rest of the product makes:
the photo is decoded into the tab that chose it and never leaves. Sending it
to a recipient would mean holding it somewhere a second device can fetch
it — private object storage, signed URLs, a row in a database — and at that
point "your photo never leaves this device" stops being true. So the sender
opening their own gift sees their own picture, because that happens in the
same tab; a recipient opening this link reads the letter and is told that
the picture was not sent. They are never shown the sample in its place. To
send the picture as well, there is the hosted link, below.

The same fact decides the share card. The preview image is server-generated
per request but identical for every gift, because the gift's words live in
the fragment and a crawler never receives the fragment. A per-gift card
would mean putting the gift somewhere a crawler can read it.

## Things that were broken, and why

**The portrait did not play after the letter.** The engine was tied to the canvas in the
editor, which left the page when the gift opened; the gift had a new canvas that nothing ever
drew on. The scene owns its canvas now ([`scene.ts`](src/lib/typography-engine/scene.ts)) and
carries it, context and all, to whichever stage is on screen.

**“I love you” was run over by the line below it.** Every word sways but that one, which has
to hold still to be typed, and the sway was most of a line high. The sway is now measured
from where that word is.

**The portrait arrived as a black rectangle.** The sequence restarted the
picture's film at zero when it handed over, and the film's first four and a
half seconds are a word being typed over black. So the envelope opened onto
nothing. It now picks the film up just past the instant the words begin
gathering, so the hand-off lands on a face assembling itself.

**The butterflies had no wings.** `ShapeGeometry` triangulates an outline
and puts every vertex *on* it, so the per-vertex distance to the edge — which
the shader uses to fade the wing in from its rim — was zero everywhere, and
the alpha with it. Nothing was ever drawn but the body and two antennae,
which is exactly what they looked like. The wing is now subdivided so there
are interior vertices for that distance to mean something.

**On a phone the portrait was laid out at nought by nought.** The picture
sizes itself as `min(100%, height x aspect)`; in a column that shrinks to fit
its contents that is circular, and the browser settles it at zero. Only the
wide layout said `stretch`, which is why it failed on small screens only.

**Replaying was unreliable.** The reset ran before GSAP's `revert`, which
then undid it. It runs inside the cleanup now, after the revert.


## Sending the picture: Cloudflare R2

Two kinds of link exist, and the difference between them is the privacy
model, not a feature tier.

The **fragment link** carries the letter on its own. Everything the
sender wrote travels after the `#`, which browsers never put on the wire.
No server sees it and nothing is stored — so there is nothing to revoke,
and no photograph, because a photograph cannot be carried that way. Open
one and the page says that the picture is not in it.

The **hosted link** keeps the photograph in a private R2 bucket so the gift
works on anyone's device. This is the part that changes the old promise,
and the editor says so in those words rather than burying it: the picture
leaves the device.

### How long it lasts

An hour from the moment it is made, and as many openings as anyone likes in that time
([`lifetime.ts`](src/lib/gift/lifetime.ts)). The sender sees how much of it is left. `createdAt`
and `expiresAt` are written once, by the server, and compared with the server's own clock
whenever the page, the passcode, the photograph or a sound is asked for. Opening a gift writes
nothing, so opening it cannot use it up or keep it alive.

After that the link answers **410 Gone** with a page that says so, and the photograph's
own address answers 410 with nothing. [`proxy.ts`](src/proxy.ts) does the first of those,
because a page cannot choose its own status. A gift whose record cannot say when it ends has
ended, which includes any made before gifts had to end.

### What can be tucked in with it

Four things, all of them only in the hosted link, because the other one has nobody behind it
to keep a secret, hold a recording or say what time it is.

**A hidden message**, over the portrait, found by scratching, by holding a blossom or by
moving a lens; there is always a plain button as well. The page is told that there is one and
how it is found. The words have an address of their own and are asked for once somebody
begins to look, behind the same checks as the photograph. That makes it a surprise and not a
second lock: whoever may open the gift may read it.

**A voice**, up to 90 seconds, recorded with the browser's own `MediaRecorder`. The microphone
is opened by a press and let go of as soon as the recording ends, however it ends. The server
decides what the file is by reading it, not by what it is called, takes its length from
inside it, and refuses anything with a picture track. It is 2.5 MB at most, and not more,
because Vercel refuses any request over 4.5 MB and the photograph is in the same one. It
never plays by itself.

**A song**, on a record player, that begins as the letter opens. That is a press, so most
browsers allow it; one that does not is asked once, and *Tap to Play* waits on the player instead. The
player has a place of its own in the page, beside the letter and the portrait or over them on a phone, and
stays there. Nothing is begun by scrolling, or by what is on the screen. A
voice stops the song, and the song does not come back by itself. If the gift is taken back or runs
out while it plays, it stops within ten seconds. More under
[The songs](#the-songs).

**A day to wait for.** The sender chooses a date, a time and a place; the server works out
which moment that is, daylight saving included, and stores it in UTC with the name of the
zone. A time that the clocks skip is refused, and one that happens twice is the first of the
two. Until then every address in the gift answers **423** and the page says when to come back.
The count on it is for company: when it ends it asks the server, and nothing a browser says
about the time is ever consulted. Nobody is sent a reminder; there is nothing here to send one
with. `CAPSULE_MAX_DAYS` is how far ahead it can be, `CAPSULE_OPEN_DAYS` how long it stays
open once it has come.

Where a gift is in its life is worked out on every request and never stored:

| | ordinary gift | sealed gift |
| --- | --- | --- |
| locked | never | until its moment |
| open | 60 minutes from being made | 30 days from its moment |
| expired | after that, 410 | after that, 410 |
| withdrawn | at any time, at once | at any time, at once |

### What is stored, and what anyone can reach

| | where | who can fetch it |
| --- | --- | --- |
| the photograph | `p/<random>` in a private bucket | nobody directly; only through a route that re-checks the token, the expiry and the passcode on every request |
| the voice | `p/voice/<random>` | the same |
| the part chosen of a song from the sender's device | `music/gift/<random>` | the same. The rest of the song, and what was written inside the file, are never sent |
| one of the eleven songs, played by Spotify | nowhere here. The record has its name and Spotify's number for it | Spotify plays it to whoever presses play or opens the letter |
| one of the eleven songs, once there is leave to play it from here | `songs/<id>/` in a second private bucket, which the site can only read | up to 60 seconds at a time, anyone in the countries it covers, while the agreement lasts. The whole of it and the agreement, nobody |
| the record | `g/<token>.json` | nobody directly; hashes only, never a passcode or a manage key. The letter and the hidden message are in it as they were written |
| photograph, voice and record, if it is sealed | `capsule/photo`, `capsule/voice`, `capsule/gift` | the same, and not before the day |
| what to look at, and when | `capsule/due/<day>/<token>.json` | nobody |
| wrong passcodes for a sealed gift, as a count | `capsule/tries/<token>/<day>/` | nobody. Twenty a day and 200 in all, whichever server is asked |
| the social card | generated per request | anyone with the link, and only if the sender ticked the box — never the photograph |

The photograph is **proxied**, not handed over as a signed URL. A signed URL
is a bearer token in the address bar: copy it out of the network tab inside
its lifetime and it works for anyone, with no further check. Proxying costs
bandwidth and buys two things worth more — revoking a gift stops the *next
byte* rather than the next hour's worth, and because it is same-origin the
picture can be drawn to a canvas without opening the bucket's CORS to the
web. `signedRead` exists for the cases where a short-lived direct URL is the
right tool; the recipient path is not one of them.

The browser re-encodes the picture before sending it, which drops EXIF —
and with it the camera, the timestamp and often the street it was taken on.

The page never prints a storage address, a gift's address or a key. The link and the
withdrawal key are buttons that copy; the key is shown to nobody and can be pasted back
later to take a gift down.

### Setting it up

Copy `.env.example` to `.env.local` and fill in four values from a
Cloudflare R2 bucket. **Keep the bucket private**: do not attach an
`r2.dev` or custom domain, because nothing here needs one and attaching one
would put every stored photograph at a guessable public address.

With any of the four missing, the app runs exactly as it did before storage
existed — the hosting controls are not rendered, `POST /api/gift` answers
501, and the fragment link still works. A half-configured deployment
behaves like the old app, not like a broken new one.

Add two lifecycle rules on the bucket, one for the prefix `p/` and one for `g/`, that delete
objects after one day: the shortest R2 has, and seventy times longer than an ordinary gift is
open. **Never make a rule for the whole bucket.** It would delete sealed gifts, under
`capsule/`, long before their day, and the songs that came with them, under `music/gift/`.

Sealed gifts, and the songs that came with any gift, are cleared by [`tidy.ts`](src/lib/gift/tidy.ts) instead, once a day, through
`/api/tidy` and the schedule in `vercel.json`. On another host, have something fetch that
address daily. It opens and closes nothing: if it never ran, every capsule would still open
and close on time, and only the bytes would stay. Everything it does can be done twice, and
what fails is found again the next day. Set `CRON_SECRET` and only the scheduler can start it.

A sealed gift needs the bucket's key to be working on its day. If the key you made has an end
date, renew it before then.

### The songs

There are eleven, in [`catalogue.ts`](src/lib/music/catalogue.ts), and one that the sender brings.

**Spotify plays the eleven**, on Spotify's own small card, which has no video. The recordings belong to their
labels, so the site has no copy of them: Spotify does, and pays whoever they belong to. The record, the needle and
the keys are LOVIQUE's, and do only what Spotify's player reports of itself
([`spotify.ts`](src/lib/music/spotify.ts)). What comes with that:

- Somebody who is not signed in to Spotify hears the preview that Spotify chose, up to half a minute. Somebody
  who is may hear the whole song. The volume is the device's.
- The sender chooses a part of what Spotify plays to them, up to 60 seconds and beginning at a whole second. Spotify
  plays its own recording from there and is told to stop at the end: nothing is copied or cut. The part is kept with
  how long the song was where it was chosen. Where there is another length to it, a preview and not the whole song or
  the other way about, the place means nothing, and it is played as if no part had been chosen. So a part of the whole
  song is heard by those who are signed in to Spotify, and for one that everybody hears the sender brings a copy.
- The card has to be in sight, as Spotify makes it, with nothing over it. That is a condition of
  [its terms](https://developer.spotify.com/personal/documentation/embeds/terms), so do not hide it, crop it or
  restyle it. The same terms do not allow it for commercial purposes: ask Spotify before charging for a gift.
- Nothing is loaded from Spotify before somebody presses play or opens a letter with such a song in it. The sealed
  envelope says so under the button. Spotify is not told the gift's address.
  What visitors have to be told is at `/privacy`.
- The keys work through [Spotify's script](https://developer.spotify.com/documentation/embeds/references/iframe-api),
  which runs in the page itself once the song is asked for. So from then on the page trusts Spotify as it trusts its own
  code. It cannot be shut in a sandboxed frame without losing sign-in, and there is no other published way.
- Its script marks the card's frame `loading="lazy"`, so off the screen it would not come until somebody scrolled to
  it, and the song would begin as they did. `spotify.ts` asks for it at once. The card is also never moved in the
  page, since a frame that is moved begins again.
- `npm run songs:check` asks whether Spotify still has each of them.

YouTube was tried as well. It plays the whole song, but only with its video on the screen, and its rules do not
allow the sound without the picture.

The covers were drawn for the site, in code ([`production/music/covers`](production/music/covers)), and copy
nobody's artwork.

**From the site's own library.** If you are given leave to use a recording, it is offered first, and Spotify
second. Of such a song, as of one from the device, the sender chooses a part, up to 60 seconds from anywhere in it
and 30 to begin with, on a picture of the whole song. Where it begins and how long it is are kept with the gift, and
that part is all that is ever sent to anybody. To put one there:

1. `npm run song -- import <id> <file>` makes the copy that is played, from the label's WAV. The WAV is only read.
2. Write what was agreed in `licensed/<id>/song.json`, which git ignores.
3. `npm run song -- check <id>` says what is missing.
4. `npm run song -- upload <id>` sends it to the bucket of songs. That is a private bucket of its own, apart from
   the gifts, which the site may only read: [`STORAGE.md`](production/music/STORAGE.md). `npm run song -- try` tries
   that bucket and its keys.

It can be chosen within half a minute, and nothing needs deploying. What has to be written there is in
[`licence.ts`](src/lib/music/licence.ts): leave for the recording, and separately for the words and tune, to
host it, stream it and do so commercially; which countries, by Vercel's word for where a visitor is; the
first and last day; who read the agreements; and the size and fingerprint of the file. With any of it
missing, or another file in its place, the song does not play. When its last day has come it stops, in
gifts already sent too. It is offered for the video only if every one of them allows that, and for the
whole world. The site cannot tell whether what you write there is so.

Whom to ask for each song, and for what, is in [`LICENSING.md`](production/music/LICENSING.md).

**Choose from device**: WAV, MP3, M4A, AAC or Ogg, up to 12 minutes and 150 MB. The file is opened,
played and cut on the device, and never leaves it. Only the part that was chosen is sent, made anew, so nothing
that was written in the file, such as a buyer's name or a picture, goes with it. It goes only with the gift, once
the sender has said that it is theirs to share. That is their word and not a licence, so it is never put in the video.

**Three pieces of the site's own**, in `public/music`, were on the shelf before the eleven and cannot be chosen
any more. The files are still there because gifts sealed for a day to come may have one in them. Where they
come from is in [`production/music/README.md`](production/music/README.md).

### Taking a release back

1. In Vercel, open the project's deployments, choose the last good one and press **Instant
   Rollback**. It takes seconds and rebuilds nothing. On the Hobby plan that can only be the one
   before the current one, so do it before releasing anything else. Vercel then stops putting new pushes live by
   itself until a deployment is promoted again.
2. Then undo it in the code, so that the next push does not bring it back: `git revert <commit>`,
   and push that. Never force a push.
3. The bucket and the settings need no change either way.

Going back to before there were songs: gifts made since still open, with their photograph, voice,
letter and day, and without music. The older daily clearing out does not know about `music/gift/`,
so songs whose gifts close in the meantime stay there, private, with nothing pointing at them. If
you stay on the older version, delete what is left under `music/gift/` once the last gift made with
a song has closed. The bucket of songs has nothing to do with this.

### What this deliberately is not

There is **no database**. A gift is only ever fetched by its own token,
which is a key lookup, so a JSON object beside the photograph answers it
and the feature adds one service instead of two. What that gives up is
real and worth knowing: no point-in-time restore unless bucket versioning
is on, no way to ask "which gifts are open now" without walking every
key, and no transactions — a crash between storing a photo and writing its
record leaves an orphan, for the lifecycle rule or the daily clearing out to find.

Rate limiting counts in **one process's memory**. On a single instance it
stops the obvious abuse, including walking a four-digit passcode. Across
several instances each gets its own allowance, and a serverless deployment
may hand out a fresh one per cold start. Put a real limiter at the edge
before this faces the public internet.

Three ceilings hold whatever a caller claims to be. A request is cut off once it has *sent*
too much, not when it admits to it. One process stores at most `GIFT_MAX_PER_HOUR` gifts an
hour from everyone together (200 if unset), counted only when a real photograph is about to
be stored. And the list of callers has a maximum size, which the shared limits are never
pushed out of. The cost of the second is that somebody determined can use the hour up and
make everyone wait; the alternative was a storage bill with no upper limit.

The manage key is given out **once** and stored only as a hash. Lose it and the
gift can no longer be withdrawn. That is the price of having no accounts.

A social card already cached by a chat service is beyond reach. Revoking
stops this app serving it; it cannot pull back a copy someone else is
holding. The editor says that where the sender makes the choice.


## The air

Behind all of it: cherry petals drifting down, a few motes of light, two to
four butterflies, and small flowering branches tucked into the corners. It is
meant to be noticed second.

**Each effect uses the cheapest thing that can do it.** The petals and motes are
a 2D canvas — three dozen bezier shapes a frame, with soft edges and per-petal
alpha for free. A petal is given a depth once, and that single number sets its
size, its speed, how far the wind pushes it and how far the haze washes it out;
that is the whole reason a field of them reads as falling blossom and not as
confetti. They are seeded towards the margins, because the reading column runs
down the middle and a petal crossing a line of text is a petal in the way.

**The butterflies are the one thing that genuinely wants 3D.** A butterfly
reads as alive because of how its wings catch the light as they beat — each
wing turning through its own plane, flaring as it comes flat to the sky and
going dark as it closes. In 2D that is a sprite sheet; in 3D it is two shaped
quads hinged on the body, and it is right from every angle. They fly a
lissajous loop that closes but takes a long time to visibly repeat, bank into
their own turns, and beat faster climbing than gliding — all from one path
derivative rather than a state machine. The scene holds nothing else: no
ground, no lights, a transparent clear colour.

**The branches are grown, not photographed.** [`branch-growth.ts`](tools/branch-growth.ts)
grows them and `tools/bake-branches.mjs` saves each as a picture. Drawn live, as thousands
of vector shapes swaying for ever, they were the most expensive thing on the page at rest. A
phone now gets an occasional gust instead, and none while it is scrolling.

**None of it blocks the picture.** Three.js is a dynamic import, so it is not in
the bundle that has to get a photograph on screen, and the whole layer only
mounts once the portrait reports ready — the two contexts are never racing for a
first frame. If anything fails there is no fallback to write: the page keeps the
wash it was already wearing. Under `prefers-reduced-motion` both layers are
drawn exactly once and then left perfectly still, and every interface animation
resolves to its finished state instead of travelling to it.

## The look

Sky blue, mint mist, warm cream, sakura pink, soft sage and deep sage — tokens
in [`globals.css`](src/app/globals.css), which is also where every component
class lives.

Two colours in that file are not in the supplied palette, and both are the same
hue carried darker because the palette could not do the job alone. Deep Sage on
Mint Mist is 3.8:1, under the 4.5:1 body text needs, so `--ink` and `--ink-2`
are Deep Sage taken down far enough to read. And the portrait's panel is a deep
sage-ink for a structural reason: the words are drawn by *adding* light to
darkness, so a pale panel would not show them at all.

Two rules hold the design together. The portrait is the subject and everything else is the
room it hangs in, so surfaces stay dark, low-contrast and slightly translucent and the
brightest thing on screen is always the picture. And the canvas is opaque: nothing can be
layered *under* the portrait and show through it, so the ambient violet light around it is
drawn outside its edges and allowed to bleed — which is also why it costs the renderer
nothing.

Motion is split three ways, and nothing is animated twice. Framer Motion owns
the interface: the header, the portrait's frame, the panel and every control
inside it arrive on springs, in reading order. CSS owns hover and focus, where a
library buys nothing the platform does not already do. GSAP owns the one thing
that is genuinely choreography — the air arriving, where the petals have to
begin drifting before the butterflies enter and the two have to overlap. The
portrait's own film is none of the three; it stays the pure function of time it
always was. Everything collapses under `prefers-reduced-motion`.

## Languages

97 languages, with real translations in their own scripts — not random Unicode. Each
script has its own self-hosted Noto subset, built character-exactly from the phrases that
actually appear (25 scripts in about 1.3 MB total), so the app never contacts a font CDN.

While the atlas is being made, every language is tested: its first non-Latin character is
rendered and compared against an unmappable codepoint. If the two are the same picture, the
font has nothing and **that language is dropped** rather than shipped as tofu. The baking
script refuses to finish if any is, so all 97 are in the atlas everybody gets.

The fonts are loaded before the atlas is rasterised, not alongside it. That is a
correctness requirement, not an optimisation: the atlas is built once from whatever is
loaded at that instant, and a face still in flight would be measured and drawn wrong
permanently. See [`font-support.ts`](src/lib/language-library/font-support.ts).

## Privacy

The photograph is decoded with `createImageBitmap`, drawn into a canvas, tone-mapped, and
uploaded to a WebGL texture. None of that touches a network, and there are no analytics.
`ImageBitmap.close()` releases the pixels when you choose another photo or leave.

If the sender hosts the gift, a re-encoded copy of the photograph without its EXIF goes to
private storage. That is the only way it ever leaves, and the editor says so beside the
button.

What visitors are told of all this is at [`/privacy`](src/app/privacy/page.tsx), which every page links to.
Keep it true when something changes.

## Keeping it as a video

A **Download video** button in the gift editor writes an MP4 of the portrait as it plays on
the page: the first word typed, the words gathering, the photograph coming up through them,
the camera going in among the letters with its magnifier and out again, and the finished
portrait held. Then the LOVIQUE card. Thirty-six seconds.

The page and the film ask the same [`playback.ts`](src/lib/typography-engine/playback.ts)
for each moment, and the same WebGL engine draws what it says, so there is one camera and
one set of words and not two that have to be kept alike. [`cut.ts`](src/lib/video/cut.ts)
only says where the film comes in, how long it holds at the end, and when the card arrives.

It is not a screen recording. `src/lib/video/film.ts` draws each frame onto a canvas that is
never in the document, at the film's own size. The two captions are set there to match the
page's; no button or hint can appear, because none is ever drawn. All of it is a pure
function of time, so the same inputs give the same film, and a slow machine drops frames
rather than producing a shorter one.

`src/lib/video/record.ts` turns that into a file. WebCodecs was the other candidate and
would have allowed faster-than-real-time rendering, but it hands back raw chunks and needs
a container written by hand; a subtly wrong MP4 plays in the one player you tested and
nowhere else. MediaRecorder writes a container the platform vouches for. The canvas is
captured with `captureStream(0)`, so every frame in the file is one this code asked for,
pushed at a fixed thirty a second — once per animation frame produced duplicate
timestamps on a fast display, which some players will not accept. The encoder and the GPU are
run through a rehearsal first, because both stall on their first frames.

MP4/H.264 is tried first and WebM/VP9 is the fallback; whichever is used is named in the
interface before you start, and in the file's extension. The shorter side is 1080 — 1080 by
1350 for 4:5, 1080 square, 1440 by 1080 for 4:3 — dropping to 720 on a machine with four
cores or fewer, or one that is timed beforehand and found too slow. A file is around 40 MB:
thousands of small letters in motion are close to the hardest thing there is to compress.

## Deliberately not here

No image export, no PDF, no checkout, no cart, no login, no subscription, and no external
image generation. The reference gates *sharing* behind a payment; creation and preview
here are simply free, and there is nothing to pay for. The one export that does exist is
the video above, which was asked for explicitly and is the whole keepsake rather than a
still lifted out of it.

## Known limitations

- **Out of the box the landing sample is drawn in code**, not photographed — see
  "The landing sample" below for how to replace it. The drawing reads as two people, but it
  is plainly an illustration, and until a photograph is dropped in that is the one place the
  recreation visibly differs from the reference.
- **Speed was measured in emulation**, on one laptop. It has not been run on a physical phone,
  and Safari has not been tried at all.
- **The opening has one or two long frames** of about a tenth of a second, where the letter
  comes free of the pocket. The rest of it keeps to 58 frames a second or better.
- **WebGL 2 is required.** There is no Canvas 2D fallback; a browser without WebGL 2 is
  told so plainly instead of being shown a worse portrait. WebGL 2 is available in every
  current browser, Safari included.
- The reference's share link, its pricing and its backend were not examined and are not
  reproduced.
- **Video export renders in real time.** Thirty-six seconds of waiting, because the frames
  are pushed to a live encoder. Faster would mean WebCodecs and a hand-written muxer.
- **Firefox cannot currently export MP4** and will fall back to WebM; very old browsers
  without MediaRecorder are told plainly that they cannot export at all, rather than being
  given a button that fails.
- **The passcode has two limiters, and only one of them counts for much.**
  Thirty wrong answers an hour per gift, which depends on nothing the client
  sends, plus ten per apparent caller. The second is advisory: a caller is
  identified from `cf-connecting-ip`, or failing that the last hop of
  `X-Forwarded-For`, and neither is trustworthy unless a proxy in front of
  this rewrites them — set `TRUST_PROXY=cloudflare`, or `TRUST_PROXY=<n>` for
  the nth `X-Forwarded-For` entry from the right, to say which one to believe.
  Deployed bare, treat the per-gift ceiling as the only real one. It can also be used to lock a gift for an hour by guessing at it;
  the sender can withdraw and reissue. A sealed gift can be guessed at for months, so its
  wrong answers are also counted in the bucket: twenty a day, 200 in all.
- **Rate limiting counts in one process's memory.** On a single instance it stops the
  obvious abuse, including walking a short passcode. Across several instances each gets
  its own allowance, and a serverless deployment may hand out a fresh one per cold start.
  `allow()` in `src/lib/gift/guard.ts` is the single place to swap for a shared counter —
  Redis, Cloudflare's rate limiting binding, or a limiter at the edge — before this faces
  the public internet. It is a speed bump, not a wall, and nothing here pretends otherwise.

## The landing sample

Drop a photograph at **`public/sample.jpg`** (`.webp` and `.png` also work) and it becomes
the picture the landing page is built from. No code change, no rebuild step —
[`sample-photo.ts`](src/lib/image-processing/sample-photo.ts) finds it at runtime. Delete
it and the drawn stand-in comes back, so the project always runs.

The file goes through the *same* `decodePhoto` as a visitor's upload — EXIF orientation,
the size cap, the downscale — so the sample cannot quietly behave differently from a real
photo.

What makes a good one, given what the renderer does with it:

- **4:5, or close.** Anything else is centre-cropped to 4:5 by the same cover fit the
  cropper uses. 960×1200 or larger is plenty; beyond 2400px on the long edge is discarded.
- **Faces in the upper middle.** The vignette is centred slightly above the frame's middle
  and the edges fade out, so a subject near a corner loses weight.
- **One clear light direction**, and real separation between subject and background. The
  renderer spends brightness on stroke weight, so what survives at four pixels a line is
  form, not detail. A face lit flat against a busy background comes out as texture.
- Exposure does not matter much — the auto-exposure re-lights everything to the same
  average. Contrast and separation do.

Whoever is in it should be happy to be: the file is served publicly with the site.

## Layout

A single breakpoint at 860px. Below it the stage sits above the panel and is
`min(125vw, 52dvh)` tall, so the controls are always within a thumb's reach without
scrolling. Above it the stage is 16:9 on the left and a 25rem panel sits on the right. The
portrait's height always fills the stage; on a wide screen the extra width is filled with
more rows of words running off the picture.

## Project layout

```
src/
  app/                        page shell, metadata, stylesheet
  components/
    love-photo/               the whole screen; the stage is mounted once and never remounted
    live-preview/             the canvas and the captions over it
    photo-upload/             file input dressed as a button
    photo-cropper/            4:5 frame, drag and pinch
    style-selector/           Warm ivory / Full colour
    custom-title/             the closing words
    envelope/                 envelope, wax seal, letter
    gift/                     the editor, the opening, the hosted page
    extras/                   the hidden message, the voice, the day; both sides of each
    music/                    the record player, the shelf, the part that is chosen, the song in a gift
  hooks/usePortrait.ts        gives a component the scene
  lib/
    render/                   the one frame loop, the governor, yielding
    typography-engine/
      scene.ts                owns the canvas, the clock and the pointer
      atlas.ts                whole-word glyph atlas, fetched or built
      atlas-words.json        where each word is in the baked atlas
      layout.ts              where every word sits, in world coordinates
      shaders.ts              the two shaders
      portrait-gl.ts          the instanced renderer
      timeline.ts             the choreography, as one pure function
    image-processing/
      decode.ts               local decode, EXIF orientation, size limits
      prepare.worker.ts       the same, off the main thread
      tone.ts                 re-exposure, vignette, tour spots
      sampler.ts              crop geometry, shared by cropper and renderer
      demo-artwork.ts         the drawn sample
    language-library/         97 languages, font manifest, font preloading
    envelope/wax.ts           presses a seal
    gift/                     links, records, limits, upload, access, capsules, clearing out
    reveal/                   the clay that is scratched away
    audio/                    one thing heard at a time
    voice/                    recorder and player
    music/                    catalogue, licences, the part, files from a device, the arm's geometry
    video/                    cut, film, recorder, the song under it
scripts/fetch-fonts.mjs       builds the self-hosted subsets in public/fonts
production/music/             what is known of each song, how its cover is drawn, and whom to ask
tools/bake-*.mjs              makes public/atlas, public/envelope, public/branch
tests/                        npm test; browser/ has test:share, test:letter, test:extras, test:finish, test:music and test:film
```
