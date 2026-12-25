# Leave to play the eleven songs

Where things stood on 26 December 2026: **nobody has given leave for any of the eleven, and none of
them plays.** This is who to ask, what to ask for, and what to do with the answer. It was put
together from public listings and the labels' own pages. It is not legal advice, and a lawyer who
works with music in India should read each agreement before it is signed.

## Three kinds of version

LOVIQUE's owner says that the eleven are their own edits and remixes. That is written down for each, as
`version` in `song.json`. **Working on a song does not make it one's own.** The kinds need different things:

| `version.kind` | What it is | What it needs before it plays |
| --- | --- | --- |
| `original` | Written, played and recorded by you, with nothing of anybody else's in it | Nobody's leave. `recording` and `composition` are `"own"`, and there may be no ISRC |
| `remix` | Made from somebody else's recording: their singing, their music, a sample or a stem of it | Leave from whoever has **each recording in it** (`version.sources`) and from whoever has **the words and tune**, to play it **and to change it** (`adapt`). Only what you added is yours |
| `published` | The recording as it came out | Leave for the recording, and for the words and tune |

All eleven are written down as `remix`, and nobody has given leave for any of the recordings in them. None is an
`original`: each has the title, words, tune and singers of a song that somebody else has published.
Taking the singing out does not change that, because the tune and the playing are theirs as well. Singing one again
yourself takes away the need for the recording, and not for the words and tune.

Six of the files are within a second of the length of the published song. Without the silence and closing cards at
their ends, ten of the eleven are within five seconds of it. For KALYANI no published length was found. That does not show that nothing was changed in them. It does mean that a label will
want to hear exactly what was. **If your edits are other files than these, import those.**

This repository is public. **Keep offers, prices, agreements and recordings out of it.** Copy this
page into `licensed/`, which git ignores, and tick things off there.

## The files there are now are not enough

The eleven WAVs in `songs/` look like the sound of videos and not like a label's masters. Their names are
the titles of videos ("Official Video", "Lyrical", "Lyrics"), some have a video's silence or closing card
at the end, and they have next to nothing above 16.5 kHz, which is what is left when a file has once been
compressed for the web. A WAV made from that is no better than what it was made from.

They are good for hearing how the site will be: `npm run listen` opens the whole site on this computer with all
eleven in the record player, and answers nobody else. **Do not upload them.** When a label gives leave, ask it for
the recording as well, and import that.

## What leave has to cover

A song is two properties: the **recording**, which the label or the singer has, and the **words and tune**,
which may be with the label, a publisher, or the writers' society, IPRS. Leave for one is no leave
for the other. Both have to allow each of these:

| Use | In plain words | In `song.json` |
| --- | --- | --- |
| Hosting | keep a copy on our private storage | `host` |
| Streaming | send part of it, when they ask, to someone choosing it or opening a gift | `stream` |
| Commercial website | do that on a site that is a business, not a personal page | `commercial` |
| Changing it | play an edit or a remix of it, and not the recording as it came out | `adapt` |
| Video | set moving pictures to it, and let the sender keep and share the MP4 | `sync` |

The first three make a published recording playable, and a remix needs the fourth as well. The last is
separate, usually costs more, and may be refused: the song then plays in the gift and is never offered for the video.

**The artwork needs nobody's leave.** All eleven covers were drawn for LOVIQUE, in code, and copy no album
cover, photograph or logo: [`covers/`](covers).

Get these in the agreement as well:

- [ ] the song, singers and **ISRC**, so that it is about the right recording
- [ ] **which countries.** Gifts are opened anywhere. Leave for India only is workable, and then the
      song plays only for people in India and is never in the video
- [ ] the first and last day, and that gifts already sent may play until the last day
- [ ] leave for **the sender to choose which part, up to 60 seconds,** is played, from anywhere in the song. Some
      labels allow only a part that they have chosen themselves
- [ ] that the label answers for the singers' and writers' shares, or a list of who else to pay
- [ ] the recording itself, from them: a WAV, 44.1 kHz or more, in stereo
- [ ] a signature from someone who may sign. In India a licence has to be
      [in writing](https://copyright.gov.in/Copyright_Act_1957/chapter_vi.html), so an email saying
      "fine" from someone in the office is not one

What is **not** enough: buying the song, a Spotify or YouTube subscription, credit in the caption, a
YouTube or Instagram licence, or a PPL or IPRS licence for a shop or an event. There is also no
automatic licence to fall back on. The Bombay High Court has held that the statutory one, section
31D, [does not reach on-demand streaming](https://www.scconline.com/blog/post/2023/10/05/statutory-licenses-section-31d-restricted-to-traditional-radio-television-broadcasting-bombay-hc/).

## Whom to ask

The name in the second column is the one credited with the recording in Apple's listing for India, read on
25 December 2026. **A credit is not leave**, and it does not say who has the words and tune. Ask each of them
that too.

| Song | Credited with the recording | Recording | Words and tune | Video | Countries and dates | File from them | Read by a lawyer |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Dilruba Dilnasheen (`dilruba-dilnasheen`) | Play DMF | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Barsaat (`barsaat`) | Sony Music Entertainment India | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Alfaaz (`alfaaz`) | Hamza Malik | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Arz Kiya Hai (`arz-kiya-hai`) | Universal Music India | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Bairan (`bairan`) | Sony Music Entertainment India | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Gehra Hua (`gehra-hua`) | Saregama India | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Khat (`khat`) | Navjot Ahuja, under exclusive licence to Warner Music India | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Jo Tum Mere Ho (`jo-tum-mere-ho`) | Anuv Jain | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Guzarish (`guzarish`) | T-Series (Super Cassettes Industries) | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| Tu Mil Jaaye (`tu-mil-jaaye`) | T-Series (Super Cassettes Industries) | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |
| KALYANI (with Shreya Ghoshal) (`kalyani`) | MVR, under exclusive licence to Universal Music India | ☐ | ☐ | ☐ | ☐ | ☐ | ☐ |

Where to write:

- **T-Series** (Guzarish, Tu Mil Jaaye): the [contact page](https://www.tseries.com/contact-us) has a desk for
  "Mobile & Digital Platforms" licences and one for "International Publishing & Sync (Digital platform)".
  Write to both in one message. The retail licence on their site is for shops and does not cover this.
- **Saregama** (Gehra Hua): licensingforbrands@rpsg.in, which their
  [business page](https://business.saregama.com/faq) gives for every platform but Instagram. The licence sold on
  that page is for one Instagram post and does not cover this.
- **Sony Music India** (Barsaat, Bairan): no public licensing address was found. Ask through their site for the
  sync and licensing team in Mumbai.
- **Universal Music India** (Arz Kiya Hai, KALYANI), **Warner Music India** (Khat), **Play DMF** (Dilruba
  Dilnasheen), **Anuv Jain** (Jo Tum Mere Ho) and **Hamza Malik** (Alfaaz): no address has been looked for yet.
  Arz Kiya Hai is a Coke Studio Bharat recording, so ask Universal whether Coca-Cola has a say in it as well.

## The right recordings

The label's own word replaces any of this. No ISRC has been found for any of them, so each label has to give
one. `npm run song` works from the same facts, in [`songs/`](songs).

| Song | Artist | As it is listed | Published length | The file here | Is it the right one? |
| --- | --- | --- | --- | --- | --- |
| Dilruba Dilnasheen | Rito Riba | Rito Riba & Siddhant Kaushal, Dilfek - EP, 2026-10-16 | 2:53 | 2:57 | **Not known.** The file's name has no singer in it, others have recorded this song, and what sounds in it is 168.4 s where the published recording is 173.1 s. Somebody has to listen to it. |
| Barsaat | Banjaare | Banjaare & Roni, Barsaat - Single, 2026-07-09 | 3:05 | 3:05 | Likely. Named for the song and the singer, and as long as the published recording. |
| Alfaaz | Hamza Malik, Zain Zohaib | Hamza Malik & Zain Zohaib. The label is read from the listing of the Relight, 2026-11-12 | 3:04 | 3:03 | Likely. Named for the song and both singers, and within a second of the published length. It is not the vocals, the acoustic version or the Relight, which are other lengths. |
| Arz Kiya Hai | Anuv Jain | Anuv Jain, Arz Kiya Hai - Coke Studio Bharat, 2025-08-20 | 4:54 | 4:51 | Likely. Named for the song and the singer. It is 3.9 s shorter than the published recording and has not quite faded when it stops, so the very end may be missing. |
| Bairan | Banjaare | Banjaare, Bairan - Single, 2026-01-23 | 2:31 | 2:30 | Likely. Named for the song and the singer, and as long as the published recording. The duet is that long as well, so listen that it is not the duet. |
| Gehra Hua | Arijit Singh | Shashwat Sachdev, Arijit Singh, Irshad Kamil & Armaan Khan, from the film Dhurandhar, 2025-11-27 | 6:02 | 6:03 | Likely. Named for the song, the film and the singer, and as long as the published recording. |
| Khat | Navjot Ahuja | Navjot Ahuja, Khat - Single, 2025-12-03 | 4:56 | 4:56 | Likely. Named for the song and the singer, and as long as the published recording. |
| Jo Tum Mere Ho | Anuv Jain | Anuv Jain, Jo Tum Mere Ho - Single | 4:12 | 4:18 | Likely. Named for the song and the singer. It comes from the video, with eight seconds of silence at the end that the published recording does not have. Those are left out of the copy that is played. |
| Guzarish | Satinder Sartaaj | Satinder Sartaaj, Guzarish - Single, 2026-09-17 | 4:48 | 4:52 | Likely. Named for the song, the singer and the label. The song has faded out by 4:47, and then there are five loud seconds of something else, most likely the label's card at the end of the video. Those are left out of the copy that is played. |
| Tu Mil Jaaye | Arijit Singh, Sachin-Jigar | Sachin-Jigar, Arijit Singh, Ed Sheeran, Madhubanti Bagchi & Kumaar, from the film KING, 2026-12-21 | 5:15 | 5:15 | Likely. Named for the song, the film and the singers, and as long as the published recording. |
| KALYANI (with Shreya Ghoshal) | ARJN | ARJN, KDS, FIFTY4 & RONN, KALYANI - Single, 2025-11-11, which is the version without Shreya Ghoshal and is 234.5 s | not found | 4:08 | **Not known.** Named for the song and all its singers, but no published recording of this version was found to measure it against. It breaks off and begins again near the end, as a video might. Somebody has to listen to it. |

"Likely" rests on the file's name and its length. **Nobody has listened to them for this list.** Listen to all
eleven, and to Dilruba Dilnasheen and KALYANI first: `npm run song -- check` refuses those two until somebody has.

## A letter to send

> Subject: Licence request for [songs], for a website
>
> We run LOVIQUE, a website where a person makes a private digital gift for someone they love: a
> portrait, a letter, and part of one song. We would like to license the recordings below, and the words and
> music in them.
>
> [song, artist, ISRC]
>
> **Use:** we would keep one copy of each on private storage. The sender chooses up to 60 seconds from
> anywhere in the song, and our website streams that part to them and to the person who opens the gift. The
> whole song is never sent, and there is no way to download it from the page. An ordinary gift is open for 60
> minutes, and one sealed for a date for 30 days. The website is commercial.
> **Our version:** [the recording as published / an edit or remix of it made by us, attached, in which we changed: ...].
> **Countries:** [worldwide / India]. **Term:** [one year] from [date].
> **Expected plays:** [number] a month.
>
> Please quote separately for (1) hosting and streaming as above, and (2) synchronisation, so that a
> sender can also save and share an MP4 of about 37 seconds with that part of the song in it.
>
> For each song, please tell us whether you control both the recording and the underlying words and
> music, for those countries. If not, please tell us whom else to ask. Please also send the recording as a WAV.

## When a song is licensed

The site has to have been given its key first, once: see [`STORAGE.md`](STORAGE.md). After that nothing is
deployed and no code is changed.

1. Listen to the label's file, and make the copy that is played from it:

   ```
   npm run song -- import khat "D:/from the label/khat.wav"
   ```

2. Fill in `licensed/khat/song.json` from the **signed** agreements. Leave `master`, `audio`, `artwork` and
   `upload` as they are. This one is made up:

   ```json
   {
     "isrc": "INXXX2700001",
     "version": { "kind": "published" },
     "recording": { "status": "licensed", "holder": "Example Records", "reference": "EX-1, signed 2027-01-05", "allows": ["host", "stream", "commercial"] },
     "composition": [{ "status": "licensed", "holder": "Example Publishing", "reference": "EX-2, signed 2027-01-05", "allows": ["host", "stream", "commercial"] }],
     "synchronization": { "status": "not licensed" },
     "territory": ["IN"],
     "from": "2027-02-01",
     "until": "2028-02-01",
     "verification": { "status": "verified", "by": "who read the agreements", "on": "2027-01-10" }
   }
   ```

   For a remix, `version` is `{ "kind": "remix", "sources": [...] }`, with an entry like `recording` for every
   recording in it, and `"adapt"` in `allows` there and in `composition`. `recording` is then what you made, and may
   be `"own"`. For a song that is all yours, `kind` is `"original"` and both are `"own"`, with your name as `holder`
   and how it was made as `reference`. `composition` has one entry for everyone who has a part of the words and tune. `territory` is `"world"` or a
   list such as `["IN", "NP"]`. `until` is the first day it may no longer play. For the video, set
   `synchronization` to `licensed` and add `"sync"` to `allows`, only where it was agreed. It opens only if the
   recording and **every** entry in `composition` have it, and `territory` is `"world"`.

3. Check it. It says everything that is missing, or where the song would play, until when, and whether
   it could be in the video:

   ```
   npm run song -- check khat
   ```

4. Send it. It goes straight to the music bucket, and is fetched back and compared:

   ```
   npm run song -- upload khat
   ```

Within half a minute the song moves to "Ready to play". It stops by itself on its last day, in gifts
already sent too. To stop one sooner: `npm run song -- remove khat`. `npm run song` by itself
says how far each of the eleven is.

The site refuses what is not written down, and checks that each file is the one agreed on. It cannot
know whether what you wrote is true. That is what `verification` is for.
