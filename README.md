# Lumina Keys

[Open Lumina Keys](https://404migznotfound.github.io/LuminaKeys/)

## Project file structure

| File | Purpose |
| --- | --- |
| `package.json`, `package-lock.json` | Commands and reproducible dependencies |
| `src/App.tsx` | React studio, waveform, controls, dialogs and session library |
| `src/audioTranscriber.ts`, `src/pitch.worker.ts` | Local decoding, mono resampling and Basic Pitch inference |
| `src/PianoCanvas.tsx`, `src/roll.ts` | Pointer input, frame loop, falling notes and 61-key renderer |
| `src/music.ts`, `src/transport.ts` | Demo arrangements, MIDI events, clock, practice gates and playback |
| `src/piano.ts`, `src/inputs.ts`, `src/listener.ts` | Tone.js piano, computer keyboard, Web MIDI and microphone detection |
| `src/styles.css`, `src/mark.svg`, `src/moon.svg` | Tailwind, responsive layout, logo and cover art |
| `index.html`, `vite.config.ts`, `tsconfig.json` | Entry point, static assets and TypeScript configuration |
| `tests/`, `.github/workflows/check.yml` | Node tests and production browser checks |

## Practice

Press Play to hear the opening study, or select the song title to switch to Ode to Joy or Twinkle, Twinkle, Little Star. The three demos use simplified arrangements. The Moonlight Sonata study is transposed to A minor. No audio download or AI inference is needed to play them.

Purple notes are for your left hand. Cyan notes start at middle C (C4). Press a key where its bar meets the keyboard, then hold it for the length of the bar. Use a mouse, a touchscreen, a computer keyboard or a MIDI controller. Zoom and the arrow buttons let you reach individual keys on narrow screens.

| Control | Behavior |
| --- | --- |
| Space, restart, repeat | Play or pause, return to the beginning, or loop the song |
| Waveform | Drag to seek or use the left and right arrows to move by a second |
| Speed | Choose 0.25× through 1.25×. Select the numeric value to return to 1.00× |
| Wait mode | Stops for each chord and accepts the required notes in any order. Manual playing takes priority over Auto-play |
| Auto-play | Sounds the tutorial notes when Wait mode is off. Manual keys always work |
| Labels | Toggles note names on both the keys and the bars |
| Audio mixer | Adjust the piano and original file independently. Demos and live sessions contain only note events |
| Keyboard controls | View the current key map, change octaves, or connect a MIDI input |

The lower row `Z S X D C V G B H N J M` starts at C3. The upper row `Q 2 W 3 E R 5 T 6 Y 7 U` starts at C4. Each row advances by semitones. Use `[` and `]` to shift both rows by one octave. You can shift between notes of a waiting chord. The full piano spans C2 through C7.

## Bring your own music

Drop a WAV or MP3 anywhere in the studio, or choose Upload audio. The browser decodes it at 22,050 Hz, mixes it to mono and transfers the samples to a dedicated worker. [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts) and TensorFlow.js produce pitch, onset, duration and velocity estimates. The app keeps the original MIDI pitches in memory and folds out-of-range notes by octaves for the 61-key performance. The original track follows the media clock with pitch preservation enabled. Clear solo instruments give the most reliable results. Dense mixes, drums and room noise can introduce extra notes.

Live mic uses Web Audio spectral peaks, harmonic rejection and temporal smoothing. Play or hum, then press Stop to practice the detected notes. It can miss close pitches and octave doublings. The microphone stream is disconnected when you stop or hide the page. The app keeps up to five recent user lessons in memory. Reloading clears them. Audio stays in the browser.

## Development and deployment

GitHub Actions tests pushes and pull requests. Successful builds on `main` publish the tested `dist` folder to GitHub Pages. A separate job verifies the deployed HTML and runs the browser tests on the public site.

Use Node.js 22.18 or later and npm. Microphone and MIDI access require localhost or HTTPS and a browser that supports the relevant device API. The piano uses two layers of Tone.js PolySynth voices. The renderer uses requestAnimationFrame and a cached canvas background. Frame rate depends on the device.

Vite copies the model graph and its weight shards from the installed Basic Pitch package into the production output. Serve the entire `dist` directory together, including `model.json`, the weights and worker assets. Relative asset URLs support a repository subdirectory. No backend, API key or separate model server is required.

The automated browser checks use a generated stereo WAV with the real model. Simulated input streams exercise device handling. Test with your own hardware to check room acoustics and device latency.

### Verify the production build

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run preview
```

### Install and run locally

```sh
git clone https://github.com/404MigzNotFound/LuminaKeys.git
cd LuminaKeys
npm ci
npm run dev
```
