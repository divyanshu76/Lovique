# LOVIQUE

Upload a photograph and watch it rewrite itself out of the words “I love you”, in
97 languages. Everything happens on the device: the photograph is decoded, re-exposed
and turned into a texture in the browser, and it is never sent anywhere.

Built as a close recreation of `https://giftiee.in/love-photo`. The inspection that
preceded it — what was observed, what was verified from the site's own public assets,
and what is hypothesis — is written up in [AUDIT.md](AUDIT.md).

```powershell
npm install; if ($?) { npm run dev }
```

Then open http://localhost:3000.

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

## The envelope

The gift arrives as a letter. There is a sealed envelope with the
recipient's name on it, a stamp, and wax over the flap; breaking the seal
folds the flap back, draws the letter out, opens it, and hands over to the
portrait.

**It is CSS 3D, not WebGL, and that is the considered choice.** An envelope
is four flat panels folded along three creases — there is no curvature in it
anywhere, so a renderer would buy nothing but a second GL context. CSS gives
real perspective, real depth sorting between the panels, and text that stays
text, which matters because the recipient's name is written on it. The
panels are layered on `translateZ` in paper order, the flap hinges on the
top crease, and the letter is lifted toward the viewer as it is drawn out —
which is both what happens and what keeps it clear of the folded flap.

**The seal is wax, not a disc.** It is lumpy at the rim because wax squeezes
out unevenly under a press; the emboss is a dark edge where the press pushed
down and a lit edge where the wax rose beside it; and there is one small
gloss rather than an even sheen. It breaks into five wedges that are each
the same shape clipped — so they fit back together exactly, and they fly
apart rather than fading out.

**The paper has fibre.** High-frequency turbulence, squashed on one axis,
rendered to a data URI — a few hundred bytes, and the difference between
paper and a flat fill. The three folded-in flaps show as creases across the
face, with the bottom one on top of the other two, because that is the order
they are folded in.

**One timeline runs all of it**, and all three stages are mounted from the
first frame and stacked on one grid cell. Mounting them as the sequence
reached them meant GSAP built tweens against elements that did not exist
yet — and the scene change re-ran the effect that owned the timeline and
tore it down halfway. It also wastes the best thing about an envelope: the
thirty seconds the recipient spends opening it are thirty seconds the
typography engine spends building its atlas, so the picture is already
drawing by the time it is uncovered.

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
same tab; a recipient opening the link sees the sample. Closing that gap is
a product decision about the privacy promise, not a missing afternoon of
work.

The same fact decides the share card. The preview image is server-generated
per request but identical for every gift, because the gift's words live in
the fragment and a crawler never receives the fragment. A per-gift card
would mean putting the gift somewhere a crawler can read it.

## Four things that were broken, and why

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

The **fragment link** is the one that has always been here. Everything the
sender wrote travels after the `#`, which browsers never put on the wire.
No server sees it and nothing is stored — so there is nothing to revoke,
and no photograph, because a photograph cannot be carried that way. Open
one on someone else's phone and you get the sample picture.

The **hosted link** keeps the photograph in a private R2 bucket so the gift
works on anyone's device. This is the part that changes the old promise,
and the editor says so in those words rather than burying it: the picture
leaves the device.

### What is stored, and what anyone can reach

| | where | who can fetch it |
| --- | --- | --- |
| the photograph | `p/<random>` in a private bucket | nobody directly; only through a route that re-checks the token, the expiry and the passcode on every request |
| the record | `g/<token>.json` | nobody directly; hashes only, never a passcode or a manage key |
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

### Setting it up

Copy `.env.example` to `.env.local` and fill in four values from a
Cloudflare R2 bucket. **Keep the bucket private**: do not attach an
`r2.dev` or custom domain, because nothing here needs one and attaching one
would put every stored photograph at a guessable public address.

With any of the four missing, the app runs exactly as it did before storage
existed — the hosting controls are not rendered, `POST /api/gift` answers
501, and the fragment link still works. A half-configured deployment
behaves like the old app, not like a broken new one.

Add a lifecycle rule on the bucket to delete objects after your longest
expiry. Nothing sweeps expired gifts: an expired link stops opening, but its
bytes sit there until the rule removes them.

### What this deliberately is not

There is **no database**. A gift is only ever fetched by its own token,
which is a key lookup, so a JSON object beside the photograph answers it
and the feature adds one service instead of two. What that gives up is
real and worth knowing: no point-in-time restore unless bucket versioning
is on, no way to ask "which gifts expire this week" without walking every
key, and no transactions — a crash between storing a photo and writing its
record leaves an orphan that only the lifecycle rule will clear.

Rate limiting counts in **one process's memory**. On a single instance it
stops the obvious abuse, including walking a four-digit passcode. Across
several instances each gets its own allowance, and a serverless deployment
may hand out a fresh one per cold start. Put a real limiter at the edge
before this faces the public internet.

The manage key is shown **once** and stored only as a hash. Lose it and the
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

**The branches are drawn, not photographed.** A cutout has one resolution, one
light direction and a rectangle around it, and all three show. These are a path
and a handful of five-petal blossoms, so they stay sharp at any size and take
their colours from the same tokens as everything else.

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

Before the atlas is built, every language is tested: its first non-Latin character is
rendered and compared against an unmappable codepoint. If the two are the same picture, the
font has nothing and **that language is dropped** rather than shipped as tofu. The panel
reports how many survived on your device. On Windows 11 with the bundled subsets that is
all 97.

The fonts are loaded before the atlas is rasterised, not alongside it. That is a
correctness requirement, not an optimisation: the atlas is built once from whatever is
loaded at that instant, and a face still in flight would be measured and drawn wrong
permanently. See [`font-support.ts`](src/lib/language-library/font-support.ts).

## Privacy

The photograph is decoded with `createImageBitmap`, drawn into a canvas, tone-mapped, and
uploaded to a WebGL texture. It never touches a network. There is no backend, no storage
and no analytics. `ImageBitmap.close()` releases the pixels when you choose another photo
or leave.

## Keeping it as a video

A **Download video** button in the gift editor writes an eighteen-second MP4 of the
portrait assembling itself.

It is not a screen recording. `src/lib/video/film.ts` composes each frame from scratch
onto a canvas that is never in the document: the sakura background, the portrait drawn by
the same WebGL engine the page uses, petals, the title and the closing card. No part of
the interface can appear in it because no part of the interface is ever drawn into it.

The film is a pure function of time. `frameAt(t)` already was, the petals run off a seeded
PRNG, and the portrait's own thirty-one-second sequence is mapped into eighteen by a
monotone, eased curve — so the same inputs give the same film, and a slow machine drops
frames rather than producing a shorter one.

`src/lib/video/record.ts` turns that into a file. WebCodecs was the other candidate and
would have allowed faster-than-real-time rendering, but it hands back raw chunks and needs
a container written by hand; a subtly wrong MP4 plays in the one player you tested and
nowhere else. MediaRecorder writes a container the platform vouches for. The canvas is
captured with `captureStream(0)`, so every frame in the file is one this code asked for,
pushed at a fixed thirty a second — once per animation frame produced duplicate
timestamps on a fast display, which some players will not accept.

MP4/H.264 is tried first and WebM/VP9 is the fallback; whichever is used is named in the
interface before you start, and in the file's extension. Export height is 1080, dropping
to 720 on a narrow viewport or a machine with four cores or fewer, and the frame takes the
framing you chose — 4:5, 1:1 or 4:3.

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
- **WebGL 2 is required.** There is no Canvas 2D fallback; a browser without WebGL 2 is
  told so plainly instead of being shown a worse portrait. WebGL 2 is available in every
  current browser, Safari included.
- The reference's share link, its pricing and its backend were not examined and are not
  reproduced.
- **Video export renders in real time.** Eighteen seconds of waiting, because the frames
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
  the sender can withdraw and reissue.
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
  hooks/usePortrait.ts        the render loop, the clock and the pointer
  lib/
    typography-engine/
      atlas.ts                whole-word glyph atlas + tofu detection
      layout.ts              where every word sits, in world coordinates
      shaders.ts              the two shaders
      portrait-gl.ts          the instanced renderer
      timeline.ts             the choreography, as one pure function
    image-processing/
      decode.ts               local decode, EXIF orientation, size limits
      tone.ts                 re-exposure, vignette, tour spots
      sampler.ts              crop geometry, shared by cropper and renderer
      demo-artwork.ts         the drawn sample
    language-library/         97 languages, font manifest, font preloading
scripts/fetch-fonts.mjs       builds the self-hosted subsets in public/fonts
```
