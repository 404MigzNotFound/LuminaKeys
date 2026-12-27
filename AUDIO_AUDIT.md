# Lumina Keys audio audit

## Findings by severity

The baseline was [d693445](https://github.com/404MigzNotFound/LuminaKeys/commit/d693445e843a8f51acfdddc25a77a44e5a7e0c28) on [GitHub Pages](https://404migznotfound.github.io/LuminaKeys/). No critical failure was reproduced. The table distinguishes observations on the saved recording from controlled tests and risks found by inspection. Each source link opens a complete file.

| Severity | Evidence and effect | Change and verification |
| --- | --- | --- |
| High | Live studio. Turning off Auto-play, entering Instruments and choosing Both left piano playback off. A rejected play request could also reset a newer mix. | [App.tsx](src/App.tsx) and [transport.ts](src/transport.ts) restore automatic piano on an explicit piano route outside Wait mode, reject stale playback errors and recover from unavailable backing audio. Switch Instruments to Both during playback and listen for the piano without a backing restart. |
| High | Live score. A♯3 at 38.64 s and 38.73 s came from separate parts. A fixed 65 ms cutoff missed overlapping unisons. Merging could also consume another legitimate attack. | [lead.ts](src/lead.ts) pairs the nearest compatible accompaniment attack once. Only overlapping notes qualify beyond 65 ms. A weak, short adjacent trace must be embedded in a strong sung onset to be dropped. A genuine sustained semitone remains. Toggle Sung melody on piano off to hear the independent backing score. |
| High | Controlled audio. A sustained D♭3, F3 and A♭3 chord split into nine events. A short broadband burst survived the high-onset bypass. | [transcription.ts](src/transcription.ts) tests the fundamental and octave, then uses local phase, level and a midpoint check to join continuous chord fragments. Three held notes remain three. The same nine detections with fresh decaying attacks remain nine. [pitch.worker.ts](src/pitch.worker.ts) joins weak continuations just across a 30 s boundary. |
| High | Worker tests and inspection. Starting another job could strand a pending promise. Opening the upload dialog started a second model before separation. | [audioTranscriber.ts](src/audioTranscriber.ts) cancels replaced jobs, catches message errors and runs the models in sequence. [stems.worker.ts](src/stems.worker.ts) releases inference tensors and the session before returning the WAV. [stems.ts](src/stems.ts) rejects nonfinite masks and bounds gains. Check cancellation during loading and immediately start another upload. |
| Medium | Controlled audio. A four-sample box average folded treble into the lead pitch range. The existing 44,100 Hz separator and 22,050 Hz pitch decoder already used the correct rates. | [lead.worker.ts](src/lead.worker.ts) runs a centered low-pass filter on the aligned residual before decimation. A tone at 5,512.5 Hz minus D♭4 now measures under 0.1% of the reference D♭4 amplitude after filtering. |
| Medium | Timing test. Elapsed wall time could advance the canvas and grader while Web Audio was suspended. | [scheduler.ts](src/scheduler.ts) exposes its actual audio position including start latency. Transport uses it for scheduled piano and keeps the media clock in backing modes. [PianoCanvas.tsx](src/PianoCanvas.tsx) already ticks before drawing. No independent animation timer was needed. |
| Medium | Inspection. A seek could free a panner while a queued source was fading. Cancelling on an attack ramp could remove the ramp. A dense chord could steal the lead. | [piano.ts](src/piano.ts) keeps sources pinned through their actual end, prioritizes upcoming samples and held melody notes, and applies releases through a separate gain. Test quick pause, seek and repeat with the Yamaha C5 bank and a manually held key. Hardware-specific clicks and memory exhaustion cannot be excluded. |
| Medium | Live score and fixtures. Bass + lead admitted chord fragments during sung phrases. A second strike after two folded registers could disappear from Wait mode. Full-range bars could obscure one another. | [arrange.ts](src/arrange.ts) keeps the sung line and walking bass, limits overlapping practice notes and preserves the full arrangement. [practice.ts](src/practice.ts) tracks both sources of a folded key. [roll.ts](src/roll.ts) separates full-range lanes while retaining independent MIDI targets. |
| Low | Live display. C♯ major was enharmonically correct. The notation was harder to read for this piece. | [arrange.ts](src/arrange.ts) uses D♭ major and retains C♯ minor. The original beat estimator returned 105 BPM for the recording, swung eighths and uniform triplets. No grid quantization or song-specific timing was added. |

## Additional separation check

The first browser run passed its existing acceptance checks but returned 17 events for 12 synthesized notes under speech. It contained two additional octave partials, two split sustains and an early bass fragment. The revised check requires every known onset within 90 ms and exactly 12 events. Chord cleanup tests for continuity across a brief model dropout, removes a weak pre-echo only before a much clearer same-pitch attack and checks phase and relative decay before discarding a bass harmonic. Two splits survived the first cleanup because the separator changed the level of a continuous tone. When memory permits, a stereo difference check now corroborates sustained instruments through these dips. The extra check is skipped for mono input and for tracks longer than 30 seconds on low-memory devices. The original recording stays private. This fixture measures onset detection, not release-time accuracy.

## Listening check

Open the saved mixed recording in Library. In Practice choose Full score, Both hands and Sung melody on piano. Use Compare by ear at 0–8 s and 36–44 s. The first excerpt contains the source including vocals. The second is a capture of the studio piano output. Check the bass motion and chord releases first, then compare the solo line in Melody and the two hands in Bass + lead. Use 0.5× in the studio to inspect quick attacks. A new mixed upload runs both models. Reopening an older saved mixed score reviews the existing local backing and recovers the lead without rewriting the saved score or any edits.

The latest listening pass compared the saved 164.98 s mixed recording with the actual studio piano capture at 0, 7, 14, 36, 50 and 83 seconds, then checked corresponding sections of the second chorus. The recording stayed in the browser. At baseline [2648559](https://github.com/404MigzNotFound/LuminaKeys/commit/2648559d314fc8f9db4e0f4c926241ce5fef4269), the full score editor showed 404 lead attacks. Of these, 88 followed the preceding lead attack by less than 145 ms. A first pass reduced this to 20 and kept the estimate at D♭ major and 105 BPM. These counts describe density. A fast note may be intentional.

Listening to the isolated melody exposed a missing doubling around 39.6 s and a short octave flip near 51 s. [Piano line processing](src/pianoLine.ts) checks the pitches before and after a register change. It can reuse a local instrumental attack when a repeated sung phrase independently confirms the key and timing. All decisions use the performance itself. The melody follows the recorded timing, including swing. Unsupported ornament suppression may still miss a soft note or merge a genuine quick run. There is no annotated reference MIDI for this mix. No private recording, reference melody or generated audio is included in this repository.

[Musicality tests](tests/musicality.test.mjs) check separation of real repeats from bends, detached chromatic notes, register continuity, repeated phrases, quiet bass, and release timing. The controls use synthesized notes across keys.

## Automated checks

[Audio regressions](tests/audio-audit.test.mjs) cover rates, alias rejection, block edges, invalid masks, worker replacement, unisons, noise, repeats, swing, clock suspension, mixer recovery and practice reductions. [Browser checks](tests/browser.mjs) use a 48 kHz stereo pitch fixture, a 44.1 kHz speech mix, measured attenuation, stereo samples, actual piano capture, offline reload and simulated mobile conditions. The workflow compares the public HTML with the build before repeating browser checks on Pages.

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run dev
```
