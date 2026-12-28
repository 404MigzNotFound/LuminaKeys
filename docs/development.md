# Developing Lumina Keys

[Back to the gallery](../README.md) · [Build and deploy](#build-and-deploy) · [Verification](#verification) · [Audio audit](../AUDIO_AUDIT.md)

## Run locally

Use Node.js 22.18 or later and npm. The first run needs internet access to prepare the audio assets.

```sh
git clone https://github.com/404MigzNotFound/LuminaKeys.git
cd LuminaKeys
npm ci
npm run dev
```

## Build and deploy

The setup script copies the bundled Basic Pitch model and prepares the piano bank. With FFmpeg and libmp3lame installed, it converts a pinned revision of the FLAC recordings. Without FFmpeg, local builds reuse the compressed bank from the deployed site. Local builds reuse a checksum-verified copy of the voice weights. To build the weights from the original archive, install Python with `h5py` and run `python scripts/voice.py` before building. Set `CREPE_ARCHIVE` to a local copy of the pinned archive to pack it offline.

| Location | Purpose |
| --- | --- |
| `src/App.tsx`, `src/StudioPanels.tsx`, `src/styles.css`, `src/studio.css` | React studio, controls and responsive layout |
| `src/piano.ts`, `src/timing.ts`, `src/Calibration.tsx`, `src/scheduler.ts`, `src/transport.ts`, `src/inputs.ts` | Sampled instrument, playback clock and keyboard controllers |
| `src/recording.ts`, `src/audioTranscriber.ts`, `src/pitch.worker.ts`, `src/decoder.ts`, `src/window.ts`, `src/transcription.ts`, `src/analysis.ts`, `src/attacks.ts`, `src/resonance.ts`, `src/backing.ts`, `src/sustain.ts`, `src/versions.ts`, `src/listener.ts` | File and microphone analysis |
| `src/review.ts`, `src/review.worker.ts`, `src/evidence.ts`, `src/partials.ts`, `src/rhythm.ts`, `src/harmony.ts` | Saved-score review, transient evidence, pulse and chord tracking |
| `src/lead.ts`, `src/lead.worker.ts`, `src/vocalCheck.ts`, `src/vocalModel.ts`, `scripts/voice.py` | Sung pitch tracking and piano melody recovery |
| `src/comparison.ts`, `src/capture.js`, `src/trim.ts` | Local A/B playback and sample alignment |
| `src/stems.ts`, `src/stems.worker.ts`, `scripts/separator.py` | Stereo vocal separation and model conversion |
| `src/music.ts`, `src/arrange.ts`, `src/natural.ts`, `src/expression.ts`, `src/voicing.ts`, `src/midi.ts`, `src/practice.ts` | Demos, arrangements, file interchange and scoring |
| `src/PianoCanvas.tsx`, `src/roll.ts`, `src/rollScene.ts`, `src/roll.worker.ts`, `src/lanes.ts` | Touch controls, cached keyboard and animation |
| `src/library.ts`, `scripts/`, `public/` | Local data, sample packaging, attribution and offline caching |

The [audio audit](../AUDIO_AUDIT.md) compares v41 and v40 with `7c5a7d9`. These are pooled same-pitch F1 scores within 90 ms on generated recordings with verified MIDI. The 356 notes are included in the extended set.

| Study | Full score before → after | Natural Piano before → after | Full extras / misses after |
| --- | ---: | ---: | ---: |
| Historical, 356 notes | 95.24% → 95.89% | 93.92% → 94.32% | 24 / 6 |
| Extended, 839 notes | 93.52% → 94.39% | 92.52% → 93.29% | 74 / 23 |
| Separate recital, 108 notes | 94.64% → 94.64% | 94.12% → 94.12% | 10 / 2 |
| Separate sessions, 390 notes | 91.04% → 91.39% | 91.39% → 91.74% | 45 / 24 |

At 50 ms, Full score F1 rose from 91.92% to 93.23% across the 839 notes and from 92.86% to 94.64% on recital. Broader harmonic suppression lost genuine notes in a diagnostic trial. Quiet inner voices, backing vocals and extra bass strikes remain difficult. There is no verified 99% result.

In the earlier v39 and v38 dense MIDI test at 6× CPU throttling, the roll ran at 59.94–60.00 FPS across six whole performances, with three missed refreshes. The main window stalled for up to 116.7 ms. With the queue prepared on load and less work per voice, measured main-thread task time went from 18.23 to 17.50 seconds. Neither build passed the strict frame gate. The audit includes the slower runs, memory checks and independent audio timing measurements.

In the V2 audit on a 92-second generated study, both earlier versions matched 414 attacks with zero extras. Mean absolute duration error fell from 58.13 to 13.95 ms. On the hosted syncopated stream, extra attacks fell from 16 to 6 while both versions matched 33 of 34 notes. Long chords, weak bass, percussion and dense mixes remain difficult. Review **Original detections** and solo the bass and chord parts before exporting.

GitHub Actions runs unit tests, browser tests and the generated audio benchmark, publishes the tested `dist` directory from `main` to GitHub Pages, checks the deployed HTML against the build and runs browser checks again on the public URL. Browser checks use real sampled voices, a generated stereo WAV with known pitches and onsets, a speech and instrumental mixture with a measured bass and voice level, both inference models, and simulated microphone and MIDI inputs. Physical devices and room acoustics can vary.

### Verification

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run benchmark:frames
npm run benchmark
LONG=1 npm run benchmark
SET=development npm run benchmark:extended
SET=held npm run benchmark:extended
SET=transfer npm run benchmark:extended
CPU=1 SET=historical npm run benchmark:extended
CPU=1 SET=validation npm run benchmark:extended
CPU=1 SET=independent npm run benchmark:extended
CPU=1 SET=reserve npm run benchmark:extended
CPU=1 SET=spacing npm run benchmark:extended
CPU=1 TRACE_GENERATED=1 SET=all npm run benchmark:extended
CPU=1 TRACE_GENERATED=1 SET=recital npm run benchmark:extended
CPU=1 TRACE_GENERATED=1 SET=sessions npm run benchmark:extended
# With the same harness run on a separate baseline checkout
node tests/paired.mjs ../baseline/test-results
SET=recital node tests/paired.mjs ../baseline/test-results
SET=sessions node tests/paired.mjs ../baseline/test-results
COMPLETE=1 npm run benchmark:frames
COMPLETE=1 CLOCK_PROBE=1 npm run benchmark:frames
CPU=1 LONG=1 CONTACT_SWEEP=1 npm run benchmark
for seconds in 30 180 300 600
do
  CPU=1 PLAY_THROUGH=1 SECONDS_TO_TEST=$seconds npm run benchmark:endurance
done
```

The `sessions` set adds five MIDI-verified performances, including two that cross analysis windows. The `recital` set adds four independent performances outside `SET=all`. The `spacing` set combines rising note density, half-time percussion, rests, quiet keys, tempo changes and a vocal double. The optional trace command writes only the generated study events to the ignored `test-results` directory. The paired check flags a lost matching reference or an increase in false positives for any file at either tolerance.

Run `npm run benchmark:frames` after a production build to measure the roll and the main window separately under Chromium’s 6× CPU throttle. The probe imports a generated MIDI study and reports frame intervals, motion jitter and late sample starts. Set `PROBE_SECONDS` for a longer run. Supply a local file with `PROBE_MIDI` or use `PROBE_AUDIO` for an MP3. The MP3 path waits for local transcription before throttling playback of Natural Piano on both viewports. Leave at least three extra seconds in the recording for startup and shutdown. Results depend on the host. See [the audio audit](../AUDIO_AUDIT.md) for the measurement limits.

For complete playback use `COMPLETE=1 npm run benchmark:frames`. To transcribe a private track in a fresh local profile per viewport, run `COMPLETE=1 PROBE_AUDIO="/path/to/track.mp3" npm run benchmark:frames`. Each profile plays to the end once and then twice more with warm caches. For private inputs the test prints a temporary directory outside the project for per-pass results and anomaly times. Keep that directory private. Generated tests write to ignored `test-results/`. Use `COMPLETE=1 LOCAL_ROLL=1 npm run benchmark:frames` to exercise the main-window canvas fallback. The complete probe fails after all six passes if the playback targets are missed. Run `COMPLETE=1 CLOCK_PROBE=1 npm run benchmark:frames` separately to pair worker paints with the scheduler presentation clock and measure signed lead, absolute error and change over the run. The clock observer adds work, so keep its results separate from the main timing comparison. Main-window rates measure callback opportunities. Worker rates count paints with a changed position. Neither measures physical display refresh.

`SET=historical` combines development, previously published held studies and transfer exercises. `SET=validation` and `SET=independent` repeat separate published cases. `SET=reserve` runs the five additional generated studies first evaluated after the v35 changes. Use a new partition for future blind tests. The JSON files include per-study results and summaries by instrument family at 90 and 50 ms. `CPU=1` disables WebGL for the audio studies. `CONTACT_SWEEP=1` repeats all 21 speeds under 6× throttling when used with `LONG=1`.

For a half-hour endurance check, run `CPU=1 PLAY_THROUGH=1 SECONDS_TO_TEST=1800 npm run benchmark:endurance`. Substitute 30, 180, 300 or 600 for shorter checks. This adds real-time piano playback with a memory checkpoint every 30 seconds to the processing test. Set `REPLAY=1` for a second continuous play of the same analysis and `HEAP_MIB=384` to request a V8 old-space limit in MiB. The test logs the reported heap limit. The simulated device memory hint and V8 setting cannot cap native audio buffers or total browser memory. Allow enough time for analysis and both passes.

To regenerate the 18-second walkthrough at the top of the README, install Playwright Chromium and FFmpeg with animated WebP support, then run `node tests/capture.js` after the build. It uses a fresh profile, a generated audio study for the controls and the built-in Moonlight Sonata score for the piano roll. Both formats of the walkthrough use 60 frames per second. GIF stores delays in hundredths of a second, so the GIF alternates 10 and 20 ms delays. The README prefers animated WebP for browsers that extend short GIF delays.

Run `npm run benchmark` with FFmpeg on the path for the four generated audio cases. The test verifies the MIDI reference, runs the real models in Chromium and writes local analysis to ignored `test-results/`. Set `AUDITION=1` for paired WAV comparisons or `LONG=1` for the extended study. Use **Actions → Extended audio regression → Run workflow** or include `[audio-lab]` in the tip commit to run all eight jobs. The transfer job also checks out the previous engine and compares it against the same five MIDI-verified exercises on the same runner. The long study measures actual rendered piano against highlight timing across all 21 speeds. The endurance studies use 30, 180, 300 and 600 seconds of generated audio with an emulated mobile viewport and memory hint. They test cancellation and recovery before transcription. Keep personal recordings and listening exports outside version control.
