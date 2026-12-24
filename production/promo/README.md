# The LOVIQUE film

A promo for Instagram Stories, 1080×1920, 88 seconds, and the same film
composed again for 1920×1080. Everything on the phone in it is the real site,
filmed while it was being used.

| Folder | What is in it | In git |
| --- | --- | --- |
| `capture/` | Drives and films the site, cuts the takes, renders | yes |
| `compositions/` | The film, in Remotion | yes |
| `audio/` | The music and every sound, as code | yes |
| `recordings/` | Raw takes, straight from the browser | no |
| `assets/` | Takes cut to length, sound, and the site's fonts and branches | no |
| `renders/` | The finished films | no |

## Making it again

From the project root, once: `npm run build`. Then, in this folder:

```
npm install
bash capture/serve.sh          # the production build on :3300
node capture/record.mjs        # every take, or name the ones you want
node capture/keepsake.mjs      # the site's own 18-second video
node capture/select.mjs        # cut them to length
python audio/score.py          # needs numpy and scipy
node capture/render.mjs        # or: render.mjs story / landscape
```

`npm run studio` opens it for editing. It needs ffmpeg and Chrome.

## How it is filmed

A screen recording is only as smooth as the machine it was made on. Here the
page is given a clock that is wound by hand (`capture/clock.js`): one step, one
photograph of the screen, another step. The site's code is untouched and does
all of its own drawing. It just gets as long as it needs for every frame.

The portrait and the envelope play at the site's own timing, except that the
portrait's opening runs at twice the pace. The 18-second keepsake is the file
the site's own Download button produced.

`capture/storage.mjs` stands in for the private bucket so that sharing can be
filmed. No real storage, credentials or gifts are involved; the people, Mira
and Dev, are made up; the photograph is the sample already on the site. The
take of the share cards stops with an error if a link or a key is ever on
screen, and the withdrawal key's card is framed out.

## How it is timed

72 beats a minute at 30 frames a second makes a bar exactly 100 frames, so
scenes start on bars and half bars. `compositions/timeline.json` is the one
list of when things happen: the film and the sound are both made from it.

`compositions/Film.tsx` holds where everything stands, once for the tall film
(`TALL`) and once for the wide one (`WIDE`).

## Rights

The music was written for this and is synthesised in `audio/score.py`, with no
samples. The fonts are the site's (see `public/fonts/NOTICE.md`). Remotion is
free for individuals and small companies and needs a paid licence above that:
see https://remotion.dev/license.
