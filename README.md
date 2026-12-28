<h1 align="center"><img src="public/piano.svg" width="34" alt=""> Lumina Keys</h1>

<p align="center">
  Turn a song into a piano lesson in your browser. Your recordings stay on your device.<br>
  <strong><a href="https://404migznotfound.github.io/LuminaKeys/">Open the piano studio ↗</a></strong> ·
  <a href="docs/player-guide.md">Player guide</a> ·
  <a href="docs/player-guide.md#local-storage-and-offline-use">Play offline</a>
</p>

> [!WARNING]
> **Lumina Keys is in active development.** Expect bugs, including extra or missing notes and sudden tempo changes. [Report a bug](https://github.com/404MigzNotFound/LuminaKeys/issues/new)

<p align="center">
  <a href="https://404migznotfound.github.io/LuminaKeys/">
    <picture>
      <source type="image/webp" srcset="docs/media/demo-walkthrough.webp">
      <img src="docs/media/demo-walkthrough.gif" width="900" alt="Lumina Keys plays Moonlight Sonata. The walkthrough selects Minimal note density, switches to Cinematic Piano and slows practice to half speed.">
    </picture>
  </a>
</p>

## Pick a song

Try a built-in score, [import an MP3, WAV or MIDI file](docs/player-guide.md#learn-and-correct-music), or play into the microphone. No account needed.

<p align="center">
  <img width="390" src="docs/media/song-library.webp" alt="The song library offers Moonlight Sonata, Ode to Joy and Twinkle, Twinkle, Little Star.">
  <img width="390" src="docs/media/import-audio.webp" alt="Upload audio with Mixed recording selected and Remove vocals on. Solo piano is also available.">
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

[Play with your computer keyboard](docs/player-guide.md#start-playing), tap the screen or connect a MIDI keyboard. Open **Visuals** to pick a color for each hand.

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

[Balanced playback test](AUDIO_AUDIT.md) · 66 → 52 extra attacks with the same 779 matches across 839 generated notes at 90 ms. [Refresh a saved recording](docs/player-guide.md#refresh-a-saved-recording).

[Run locally](docs/development.md#run-locally) · [Build and test](docs/development.md#verification) · [Audio audit](AUDIO_AUDIT.md) · [Version 1.0.0](package.json) · [Mixed recordings v41 and direct recordings v40](docs/player-guide.md)

[Salamander Grand Piano](public/credits.txt) by Alexander Holm · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
