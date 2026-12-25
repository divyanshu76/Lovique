# Where the eleven songs live

As of 25 December 2026 the private bucket `lovique-music` **exists**, and sound has been sent to it and
fetched back unchanged. It holds the cover and the record of each of the eleven songs, every record saying
"not licensed", and no recording. The site shows the covers from its own files. Its key
has been tried on the bucket with `npm run song -- try`: it reads, and can do nothing else. The site
plays none of the eleven from here: Spotify plays them, on its own card. Who has to give leave, and for what, is in
[`LICENSING.md`](LICENSING.md).

## Two buckets, with nothing in common

| | the gifts | the songs |
| --- | --- | --- |
| Bucket | `lovique-gifts` | `lovique-music`: Asia-Pacific, Standard, no public address, no domain, no CORS rule |
| Holds | photographs, voices, letters, and songs senders bring themselves | only recordings somebody has licensed to LOVIQUE |
| Who puts things there | the site, when a gift is made | you, with `npm run song -- upload` |
| What the site may do | read, write, delete | **read, and nothing else** |
| Cleared out | yes, by its lifecycle rules and once a day by the site | never. **Give it no rule that deletes.** The one it was made with only drops uploads left half done |
| Settings | `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | `R2_MUSIC_BUCKET`, `R2_MUSIC_ACCESS_KEY_ID`, `R2_MUSIC_SECRET_ACCESS_KEY` |

What a sender chooses from their device never comes near the second one. The part they chose is kept with
their gift under `music/gift/` in the first, goes when the gift goes, and is never in the library or in a
video. If both settings name the same bucket, the library stays shut.

## A folder for each song

```
songs/
  khat/
    song.json     what it is, and everything that was agreed
    audio.mp3     the whole song, made small enough to play
    cover.webp    the picture drawn for it here
  barsaat/
    ...
```

The folder is named as the song is in [`catalogue.ts`](../../src/lib/music/catalogue.ts), which has the eleven.
A folder that is wrong stops that one song and no other. `npm run song` writes all three files.

**The WAV masters do not go there.** Nothing plays from them, and each copy is one more to answer for. They
stay in `songs/` on your computer, which git ignores, and nothing here ever writes to them. Keep a second
copy somewhere of your own.

An upload goes straight to R2, so the 4.5 MB that Vercel allows a request has nothing to do with it. A song
may be 16 MB. The site reads it and sends on only the part that is asked for, at most 60 seconds.

## What has to hold before one plays

Asked when the page opens, when a gift is made, and again each time the sound is sent:

- leave to host, stream and do so commercially, for the **recording**
- the same, separately, for the **words and tune**, from everyone who has a part of them
- today is within the dates, and the visitor is in a country it covers
- somebody is named as having read the agreements, and it says that it has been uploaded
- the file has the size and the fingerprint of the one that was agreed on

The song is offered for the MP4 only if `synchronization` is `licensed` as well, every one of those
agreements has `sync`, and they cover the whole world.

What the browser is told is the length, the shape of the sound, the countries and whether a video may have
it. The agreements themselves are never sent.

## The keys, once

Two keys, for two jobs. Make both yourself, and paste neither into a chat, an issue or a file in here.

1. **For the site, to read.** In Cloudflare, under R2, **Manage API tokens**: a token with **Object Read
   only**, applied to **`lovique-music` only**. Do not reuse the key the gifts have. If you give it a last
   day, the songs stop that day.
2. In Vercel, add these to the project, for **Production only**, marked as sensitive:

   | Name | Value |
   | --- | --- |
   | `R2_MUSIC_BUCKET` | `lovique-music` |
   | `R2_MUSIC_ACCESS_KEY_ID` | the token's access key ID |
   | `R2_MUSIC_SECRET_ACCESS_KEY` | the token's secret |

   The account is the one the site has, in `R2_ACCOUNT_ID`. Change none of the settings that are there.
3. Deploy once, so that the site reads them. After that no song needs a deployment.
4. **For you, to upload.** A second token with **Object Read & Write**, applied to **`lovique-music` only**. It
   goes in `.env.local` on your computer, which git ignores, and never in Vercel:

   ```
   R2_ACCOUNT_ID=
   R2_MUSIC_BUCKET=lovique-music
   R2_MUSIC_ACCESS_KEY_ID=              the reading key, the one that Vercel has
   R2_MUSIC_SECRET_ACCESS_KEY=
   R2_MUSIC_UPLOAD_ACCESS_KEY_ID=       the writing key, which Vercel must not have
   R2_MUSIC_UPLOAD_SECRET_ACCESS_KEY=
   ```

5. Try the real thing:

   ```
   npm run song -- try
   ```

   It sends a tone that nobody owns with the writing key, fetches it with the reading key through the site's
   own code, cuts a part out of it, and then tries what must not work: writing or deleting with the site's key,
   fetching it with no key, and opening the gifts with either. It takes the tone away again. Of the gifts
   it reads nothing.

## Putting a song in, changing it, taking it out

- **Everything there is:** `npm run song -- upload` sends every cover and record. A recording goes with them
  only if `check` finds nothing missing, and there is no way to tell it otherwise. Each file is fetched back
  and compared, and what is there already is not sent again.
- **One song in:** `npm run song -- upload <id>`. It can be chosen within half a minute.
- **What is there:** `npm run song -- bucket`.
- **By hand instead:** `npm run song -- check <id>` lays out `licensed/ready/songs/<id>/`. Upload what is in it to
  `songs/<id>/` in Cloudflare, `song.json` last.
- **Changed:** upload it again. While the files do not match each other the song does not play. A gift keeps where its part begins and how long it is, so a copy that begins somewhere
  else gives gifts already sent another part.
- **Out:** `npm run song -- remove <id>`, or delete its `song.json` by hand. It stops within half a minute, in
  gifts already sent too. Those still open, and are silent.

If one that says it is uploaded does not play, Vercel's log says which and why, in a line that begins `music:`.
