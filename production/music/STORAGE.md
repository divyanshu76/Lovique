# Where the licensed songs live

As of 25 December 2026 this is built and tested against a stand-in, and **the bucket has not been
made**. Until it is, the twenty film songs stay as they are: listed, and not playable. Who has to
give leave, and for what, is in [`LICENSING.md`](LICENSING.md).

## Two buckets, with nothing in common

| | the gifts | the songs |
| --- | --- | --- |
| Bucket | `lovique-gifts`, which exists | a new private one, such as `lovique-music` |
| Holds | photographs, voices, letters, and songs senders bring themselves | only recordings somebody has licensed to LOVIQUE |
| Who puts things there | the site, when a gift is made | you, by hand |
| What the site may do | read, write, delete | **read, and nothing else** |
| Cleared out | yes, by its lifecycle rules and once a day by the site | never. **Give it no lifecycle rule** |
| Settings | `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | `R2_MUSIC_BUCKET`, `R2_MUSIC_ACCESS_KEY_ID`, `R2_MUSIC_SECRET_ACCESS_KEY` |

A song a sender brings is kept with their gift under `music/gift/` in the first bucket, goes when the
gift goes, and is never in the library or in a video. If both settings name the same bucket, the
library stays shut.

## A folder for each song

```
songs/
  kesariya/
    song.json    title, film, singers, ISRC, and everything that was agreed
    audio        the recording
    cover        its artwork, only if there is leave for that too
  tum-hi-ho/
    ...
```

The folder is named as the song is in [`catalogue.ts`](../../src/lib/music/catalogue.ts), which has the
twenty. A folder that is wrong stops that one song and no other. `npm run song` writes all three files,
so none of it has to be put together by hand.

## What has to hold before one plays

Asked when the page opens, when a gift is made, and again each time the sound is sent:

- leave to host, stream and do so commercially, for the **recording**
- the same, separately, for the **words and tune**, from everyone who has a part of them
- today is within the dates, and the visitor is in a country it covers
- somebody is named as having read the agreements
- the file has the size and the fingerprint of the one that was agreed on

The artwork needs its own leave to host, show and do so commercially, and ends with the song.
Without it the song still plays, with the picture drawn for it here. The song is offered for the MP4
only if every one of those agreements also has `sync` and covers the whole world.

What the browser is told is the title, film, singers, length, countries and whether a video may have
it. The agreements themselves are never sent.

## Making the bucket, once

1. In Cloudflare, under R2, **create a bucket** called `lovique-music`. Leave public access off, connect
   no domain, and add no lifecycle rule. Do not touch `lovique-gifts`.
2. Under **Manage API tokens**, create a token with **Object Read only**, applied to **that bucket
   only**. Do not reuse the key the gifts have. Note its last day, if you give it one: the songs stop
   that day.
3. In Vercel, add the three `R2_MUSIC_…` settings above, for Production only. Paste the keys there
   yourself, and nowhere else.
4. Deploy once, so that the site reads the new settings.

After that no song needs a deployment. The account and the address of R2 are the ones the site has.

## Putting a song in, changing it, taking it out

- **In:** `npm run song -- check <id>` lays out `licensed/ready/songs/<id>/`. Make the folder
  `songs/<id>/` in the bucket and upload what is in it, `song.json` last. It can be chosen within half
  a minute.
- **Changed:** check it again and upload all of it again. While the files do not match each other the
  song does not play.
- **Out:** delete its `song.json`. It stops within half a minute, in gifts already sent too. Those
  still open, and are silent.

If one does not play, Vercel's log says which and why, in a line that begins `music:`.
