# Loom

A full-screen woven cloth you can play like an instrument. It weaves itself, parts around your hand, sounds when you pluck it, and keeps the dye you leave behind.

![Loom: a low sun over water, woven in red, indigo and linen](preview.png)

## Open it

Open `index.html` in a browser with WebGL 2. There is nothing to install or build. To host it, put `index.html` and `voices.js` in the same folder on any static host.

## Play it

- **Drag** across the threads to pluck them. Each one keeps some dye.
- **Click the yellow thread** for its own chord, or to dye with yellow.
- **Arrow keys** pluck threads when the cloth has focus.
- **Strung as** picks the instrument: harp, people, kalimba, music box, flute, cello, drums or the whole band.
- **Listen** lets the cloth play itself. It reads the picture from left to right, and a thread sounds wherever its colour changes, so new dye changes the tune.
- **New cloth** weaves another of the 12 pictures, in one of five sets of dyes.

## Record it

- **Record** captures up to three minutes of notes, dye and new cloths.
- **Play back** repeats the performance and repaints the picture, then returns you to the cloth you had.
- **Add layer** plays your take while you record more on top.
- **Loop** repeats it. **Save sound** exports a WAV file.

Your latest take stays in this browser. Recording a new one replaces it.

## How it works

| File | What it holds |
|---|---|
| `index.html` | Everything except the recordings: a WebGL 2 shader draws the threads, and Web Audio makes the instruments |
| `voices.js` | 27 short recordings of people, as base64 MP3, loaded on the first touch |

## Credits

- **Singing:** made from [VocalSet](https://zenodo.org/records/1442513) by Julia Wilkins, Prem Seetharaman, Alison Wahl and Bryan Pardo (ISMIR 2018), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: trimmed, retuned and layered. The recordings came by way of [vocalset-vowel-voicebanks](https://github.com/mblackman/vocalset-vowel-voicebanks).
- **Claps, snaps, stomps, chest and cheek sounds:** [body_percussion](https://github.com/sfzinstruments/body_percussion), CC0.
- **Humming:** [Woman humming a nondescript tune](https://commons.wikimedia.org/wiki/File:Woman_humming_a_nondescript_tune.wav) by PSsoundproject, CC0.
- **Fonts:** Jacquard 24 and Alegreya Sans, from Google Fonts.
