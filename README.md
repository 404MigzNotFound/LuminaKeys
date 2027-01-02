<h1 align="center"><img src="public/piano.svg" width="34" alt=""> Lumina Keys</h1>

<p align="center">
  <strong>Turn a recording into a playable, editable piano lesson, entirely in your browser.</strong><br>
  The machine learning runs on your device, so your audio is never uploaded.
</p>

<p align="center">
  <strong><a href="https://404migznotfound.github.io/LuminaKeys/">▶ Live demo: 404migznotfound.github.io/LuminaKeys</a></strong><br>
  <a href="docs/player-guide.md">Player guide</a> ·
  <a href="docs/development.md">Developer guide</a> ·
  <a href="AUDIO_AUDIT.md">Audio audit</a> ·
  <a href="https://github.com/404MigzNotFound/LuminaKeys/issues/new">Report a bug</a>
</p>

<p align="center">
  <a href="https://404migznotfound.github.io/LuminaKeys/">
    <picture>
      <source type="image/webp" srcset="docs/media/demo-walkthrough.webp">
      <img src="docs/media/demo-walkthrough.gif" width="900" alt="Lumina Keys plays Moonlight Sonata. The walkthrough selects Minimal note density, switches to Cinematic Piano and slows practice to half speed.">
    </picture>
  </a>
</p>

## Features

| Feature | What it does |
| --- | --- |
| **Client-side ML transcription** | MP3 and WAV become piano notes with Basic Pitch and CREPE Tiny, running in Web Workers |
| **Solo Piano / Full Mix** | Solo piano skips separation. Band and vocal tracks go through a two-stem Spleeter separator first |
| **Interactive note editor** | Delete, transpose or merge notes directly on the falling bars, with undo. Changes are saved on your device |
| **Clean / Glow themes** | Flat bars, or lit keys and bar bloom. The choice carries into exported video |
| **Yamaha C5 engine** | 84 pitched samples (21 keys × 4 velocity layers), plus string resonance, release and pedal sounds |
| **Web MIDI** | Play along on a MIDI keyboard, with sustain pedal, in browsers that support Web MIDI |
| **Offline PWA** | Save the piano and models once, then practice without a connection |
| **Browser MP3 / video export** | Records the arrangement to MP3, MP4 or WebM (video format depends on the browser), with progress and time remaining |

**Stack:** React 19, TypeScript, Vite, Web Audio, Canvas in an OffscreenCanvas worker, TensorFlow.js, ONNX Runtime Web, IndexedDB.

## Pick a song

Try a built-in score, [import an MP3, WAV or MIDI file](docs/player-guide.md#learn-and-correct-music), or play into the microphone. No account needed.

<p align="center">
  <img width="390" src="docs/media/song-library.webp" alt="The song library offers Moonlight Sonata, Ode to Joy and Twinkle, Twinkle, Little Star.">
  <img width="390" src="docs/media/import-audio.webp" alt="Upload audio with Full Mix / Vocals selected and Solo Piano as the other choice.">
</p>

## Play your first five notes

Tap **Play my first note** to start at middle C. [Wait mode](docs/player-guide.md#practice-and-progress) pauses the lesson until you play the right key. Tap a wrong key and a hint shows you which way to move.

<p align="center">
  <img width="258" src="docs/media/first-note.webp" alt="On a phone, Play my first note opens the guided lesson.">
  <img width="258" src="docs/media/first-lesson.gif" alt="After a D4 tap, the lesson suggests moving one white key left to C4. Playing C4 advances the lesson.">
  <img width="258" src="docs/media/lesson-results.webp" alt="The completed lesson shows nine hits, 90% accuracy and options to retry, play in time or continue.">
</p>

## Practice one hand at a time

Choose **Left** or **Right** in [Practice](docs/player-guide.md#choose-an-arrangement), then bring both hands together. In the [Audio mixer](docs/player-guide.md#yamaha-c5-acoustic-piano), try the same passage on Soft Piano and Cinematic Piano.

<p align="center">
  <img width="390" src="docs/media/practice-hands.gif" alt="Switching from both hands to the left and right parts changes the number of practice notes.">
  <img width="390" src="docs/media/piano-presets.gif" alt="Switching Yamaha C5 presets changes touch sensitivity and room reverb.">
</p>

## Make the keyboard yours

[Play with your computer keyboard](docs/player-guide.md#start-playing), tap the screen or connect a MIDI keyboard. Switch between **Clean** and **Glow** in the toolbar on larger screens, or in **Visuals** on any screen, where you can also pick a color for each hand.

<p align="center">
  <img width="390" src="docs/media/keyboard-controls.webp" alt="Computer keyboard mappings for two octaves and the Connect MIDI keyboard button.">
  <img width="390" src="docs/media/hand-colors.webp" alt="Visuals with reactive lighting on, pink for the left hand and mint for the right.">
</p>

<p align="center">
  <img width="900" src="docs/media/studio.webp" alt="Desktop studio playing Moonlight Sonata with pink and mint bars reaching the matching keys on a zoomed keyboard.">
</p>

<p align="center"><strong><a href="https://404migznotfound.github.io/LuminaKeys/">Start playing ↗</a></strong></p>

---

<a name="verification"></a>

## Development and verification

<details>
<summary><strong>Run locally</strong></summary>

Use Node.js 22.18 or later. The build also needs the model files described in the [developer guide](docs/development.md#build-and-deploy).

```sh
git clone https://github.com/404MigzNotFound/LuminaKeys.git
cd LuminaKeys
npm ci
npm run dev
```

</details>

<details>
<summary><strong>Tests and benchmarks</strong></summary>

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run benchmark:frames
npm run benchmark
LONG=1 npm run benchmark
```

[What each check covers](docs/development.md#verification).

</details>

<details>
<summary><strong>Measured transcription accuracy</strong></summary>

Pooled same-pitch F1 within 90 ms, comparing v41 and v40 with commit `7c5a7d9` on generated recordings with verified MIDI. Real recordings can score differently.

| Study | Full score, before → after |
| --- | ---: |
| Historical, 356 notes | 95.24% → 95.89% |
| Extended, 839 notes | 93.52% → 94.39% |
| Separate recital, 108 notes | 94.64% → 94.64% |
| Separate sessions, 390 notes | 91.04% → 91.39% |

Method, limits and the slower runs are in the [audio audit](AUDIO_AUDIT.md).

</details>

[Salamander Grand Piano](public/credits.txt) by Alexander Holm · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
