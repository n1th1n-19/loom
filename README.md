# Loom

A full-screen woven cloth you can play like an instrument. It weaves itself, parts around your hand, sounds when you pluck it, and keeps the dye you leave behind.

**Play it at [loom.daystack.space](https://loom.daystack.space).**

![Loom: a low sun over water, woven in red, indigo and linen](preview.png)

## Run it

You need Node 22 or newer, pnpm, and a browser with WebGL 2.

```sh
pnpm install
pnpm dev      # work on it, with live reload
pnpm build    # type-check, then build into dist/
pnpm preview  # serve the build
```

To host it, upload everything in `dist/` to any static host. It works from any folder, but it must be served: opening `dist/index.html` straight from disk won't load the script.

### Search and sharing

The canonical link, share image, structured data and `sitemap.xml` need the site's full address. On Vercel the build uses the project's production domain. Anywhere else, copy `.env.example` to `.env.production` and set `SITE_URL`. Without an address, those are left out and the build says so.

Search engines read `robots.txt` only at the root of a domain. If the site lives in a subfolder, submit the sitemap in Google Search Console instead.

## Play it

- **Drag** across the threads to pluck them. Each one keeps some dye.
- **Click the yellow thread** for its own chord, or to dye with yellow.
- **Arrow keys** pluck threads when the cloth has focus.
- **Strung as** picks the instrument: harp, people, kalimba, glockenspiel, flute, cello, drums or the whole band. Every one is a real recording. Play the cello or flute quickly and its notes turn short.
- **Mood** changes the scale: calm, bright, sad or mysterious.
- **Scissors** cut a thread. It falls silent and leaves a hole. The **needle** sews it up again with gold.
- **Dip it in** a dye of your choice, or let each touch be a surprise.
- **Wind** crosses the cloth and plays it softly when nobody has touched it for 20 seconds. It keeps still if your device asks for less motion.
- **Listen** lets the cloth play itself. It reads the picture from left to right, and a thread sounds wherever its colour changes, so new dye changes the tune. It can read slowly or fast.
- **Weave it** turns a name or a few words into the cloth. **Weave a photo** does the same with a picture, or drop one on the page. The photo is read in your browser and never leaves it.
- **Today's cloth** is the same for everyone, and changes at midnight UTC.
- **Play together** gives you a link for one other person. You both play the same cloth, hear each other and see each other's hand. Between distant places, expect a slight delay.
- **New cloth** weaves another of the 12 pictures, in one of five sets of dyes.

On a first visit, a short tour shows you around once the cloth is woven. **Show me around** repeats it.

The cross on the label folds the controls away to a menu icon. Click the icon to bring them back.

## Record it

- **Record** captures up to three minutes of notes, dye, cuts, mending and new cloths.
- **Play back** repeats the performance and repaints the picture, then returns you to the cloth you had.
- **Add layer** plays your take while you record more on top.
- **Loop** repeats it. **Save sound** exports a WAV file.
- **Save video** films the take with its sound, tall or square, as an MP4. A browser that cannot make MP4 saves WebM instead, and says so.
- **Save picture** draws the cloth at up to 4096 pixels, for a wall or a print.
- **Keep this cloth** hangs it in the wardrobe with its take. Open, rename or delete it there.

- **Share a link** uploads the cloth, with its dye, holes and take, and copies a link that opens it on any screen. For a photo it asks first, and sends only the woven version, never the photo. **Take link down** is in the wardrobe.

Your latest take stays in this browser, and recording a new one replaces it. So keep the ones you like in the wardrobe, which is also in this browser only.

## The sharing server

`worker/` is a small [Cloudflare Worker](https://developers.cloudflare.com/workers/) that keeps shared cloths, and connects two people who play together. Each pair has a room of its own, a Durable Object, which is deleted a day after both have left. The server has no accounts and logs nothing. Everything else in Loom works without it.

The site at loom.daystack.space counts visits with [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/), which uses no cookies and is not told the codes in shared links. Your own copy of Loom does not include it.

```sh
cd worker
pnpm install
pnpm dev                # run it here, for a site on localhost
pnpm wrangler deploy    # put it online
```

To host your own, change the two addresses in `worker/wrangler.jsonc` and the one in `src/share.ts`. To remove someone's cloth from yours, run `pnpm wrangler kv key delete <id> --binding CLOTHS --remote`.

## How it works

TypeScript in strict mode, Tailwind CSS 4 and Vite. Two libraries load only when they are needed: [Mediabunny](https://github.com/Vanilagy/mediabunny) writes the videos, and [driver.js](https://github.com/kamranahmedse/driver.js) shows newcomers around.

| File in `src/` | What it does |
|---|---|
| `main.ts` | Connects the pointer, keyboard and label to everything else |
| `stage.ts` | Owns the canvas, and redraws only while something moves |
| `cloth.ts` | The threads: their colours, weave, trembling and dye |
| `pictures.ts` | The 12 pictures, each a function from a point to a dye |
| `dyes.ts` | The five sets of dyes |
| `renderer.ts`, `cloth.frag.glsl` | Draw every thread in a WebGL 2 shader |
| `player.ts` | Turns touches, and the picture itself, into notes |
| `design.ts` | What makes a cloth itself: its picture, dyes and seed, in a form that can be saved |
| `custom.ts` | Weaves words and photos |
| `wardrobe.ts`, `shelf.ts` | Keep cloths in the browser, and show them |
| `model.ts`, `pack.ts` | The data of a cloth and a take, and the checked format they are shared in |
| `share.ts` | Talks to the sharing server |
| `duet.ts`, `room.ts` | Play together: keeping two screens the same, and the messages between them |
| `portrait.ts`, `film.ts` | Save large pictures and videos |
| `tour.ts`, `tour.css` | Show a newcomer around, once |
| `wind.ts` | Plays the cloth when nobody else does |
| `instruments.ts` | Picks the recording for each note, and shifts it to the right pitch |
| `recordings.ts` | Fetches each instrument when it is first needed |
| `sound.ts` | Plays the notes, and writes WAV files |
| `tape.ts` | Records, layers, loops and plays back |
| `recordings/` | The recordings, one folder for each instrument |

To add a picture, write its function in `pictures.ts` and add it to the end of `PICTURES`. Saved cloths remember a picture by its place in the list, so never reorder it.

## Test it

`pnpm build && pnpm test` checks the built site in a real browser: recording and playback, old recordings, cutting and mending, the wind, the wardrobe, saved pictures and videos, sharing, playing together, their server, the tour, and the pitch and loudness of every instrument. It takes about a minute. Run `pnpm install` in `worker/` first. It needs [agent-browser](https://www.npmjs.com/package/agent-browser).

## Credits

- **Singing:** made from [VocalSet](https://zenodo.org/records/1442513) by Julia Wilkins, Prem Seetharaman, Alison Wahl and Bryan Pardo (ISMIR 2018), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: trimmed, retuned and layered. The recordings came by way of [vocalset-vowel-voicebanks](https://github.com/mblackman/vocalset-vowel-voicebanks).
- **Harp, kalimba, glockenspiel and drums:** [VCSL](https://github.com/sgossner/VCSL) by Versilian Studios, CC0.
- **Flute and cello:** [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) by Versilian Studios, CC0.
- **Claps, snaps, stomps, chest and cheek sounds:** [body_percussion](https://github.com/sfzinstruments/body_percussion), CC0.
- **Humming:** [Woman humming a nondescript tune](https://commons.wikimedia.org/wiki/File:Woman_humming_a_nondescript_tune.wav) by PSsoundproject, CC0.
- **Videos:** [Mediabunny](https://github.com/Vanilagy/mediabunny), MPL 2.0, and its AAC encoder, which contains FFmpeg, LGPL 2.1. See [third-party.txt](public/third-party.txt).
- **Fonts:** Jacquard 24 and Alegreya Sans, from Google Fonts.

## Contributing

New pictures, instruments and fixes are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code is open source under the [MIT licence](LICENSE). The recordings keep their own licences, listed in [src/recordings/LICENSE.md](src/recordings/LICENSE.md). If you reuse the singing, you must credit VocalSet.
