# Lumina Keys audio audit

## Scope and reproduction

The starting point was [6d3e7ce](https://github.com/404MigzNotFound/LuminaKeys/commit/6d3e7cec03669602d6ca6d5b0bec4a0e0b0fc40d). Its locally built entry page matched the public site before development. Run the following with Node 22.18 or later, Chromium, and FFmpeg with MP3 encoding. The benchmark runs separately from the release checks.

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run benchmark
```

[Reference generation](tests/reference.mjs) creates three short studies, checks MIDI pitch, channel, onset and end times after export and reimport, then synthesizes the same score with pitched partials, attacks, decays, scoops and vibrato. The references contain a tune, independent bass strokes and held triads. The [browser benchmark](tests/benchmark.mjs) uses real decoding and inference. The fourth case repeats the ballad through the mixed-recording path including vocal separation. The isolated vocal control tests the tracker without instruments.

| Study | Input | Reference events | Tempo |
| --- | --- | ---: | ---: |
| Ballad | 44.1 kHz stereo WAV | 27 | 120 BPM |
| Swing, up two semitones | 48 kHz reversed-polarity stereo WAV | 33 | 100 BPM |
| Runs, down two semitones | 32 kHz mono encoded as 48 kb/s MP3 | 33 | 144 BPM |
| Mixed ballad | 44.1 kHz stereo WAV through both models | 27 | 120 BPM |

Use `AUDITION=1 npm run benchmark` to save the first study's local source/piano comparisons for full score, melody, bass and chords. `QUICK=1` stops after the first case. `LONG=1` adds a 46-bar stress case. Set `CHROMIUM_PATH` for a custom executable. The four short cases fail the command if melody recall drops below 100%, melody or full-score F1 drops below 0.90, bass recall drops below 100%, bass F1 drops below 0.70, repeated-attack flags appear, any reference chord snapshot fails, beat error reaches 60 ms or tempo error reaches 2 BPM. These are regression thresholds for fixed fixtures only. Files under `test-results/` are ignored. Uploads, listening exports and derived private scores must stay out of Git.

## Results on controlled audio

Each arrow compares the starting build with the revised analysis. A match requires the same MIDI pitch within 90 ms, with each reference and detection used at most once. Melody is the one-line practice arrangement. For these references the bass occupies the register below MIDI 48. Changes in precision and recall measure agreement with the score, independent of whether the output got shorter.

| Study | Melody precision | Melody recall | Melody F1 | Melody misses | Bass F1 | Full F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ballad | .522 → 1 | 1 → 1 | .686 → 1 | 0 → 0 | .632 → 1 | .524 → .982 |
| Swing | .632 → .900 | .667 → 1 | .649 → .947 | 6 → 0 | .800 → .923 | .600 → .917 |
| Runs | 1 → 1 | .667 → 1 | .800 → 1 | 6 → 0 | .571 → .750 | .835 → .943 |
| Mixed ballad | 1 → 1 | .917 → 1 | .957 → 1 | 1 → 0 | .800 → 1 | .825 → 1 |

| Full score | Missing / wrong / extra | Fragments | Repeats | Onset error, ms | Duration error, ms | Beat error, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ballad | 0/0/49 → 0/0/1 | 42 → 1 | 14 → 0 | 13.53 → 8.56 | 455.13 → 102.82 | 160 → 6.92 |
| Swing | 0/0/44 → 0/0/6 | 31 → 5 | 14 → 0 | 10.27 → 8.12 | 373.77 → 163.55 | 160 → 10.20 |
| Runs | 0/0/13 → 0/0/4 | 10 → 4 | 3 → 0 | 40.53 → 40.59 | 226.51 → 134.83 | 208.33 → 31.20 |
| Mixed ballad | 1/1/9 → 0/0/0 | 6 → 0 | 0 → 0 | 21.77 → 21.90 | 247.86 → 81.00 | 160 → 25.47 |

Wrong pitches are unmatched detections paired with a missed onset. Extras are the remaining detections. Fragment, repeat and short semitone ornament flags can overlap. Matched-note errors are mean absolute errors, so the matched population matters. Both runs had zero flagged octave substitutions and short semitone intrusions on these four cases. The evaluator has deliberate negative controls for each. The isolated sung-line controls improved from 46/48 to 48/48 reference onsets.

Bass recall was 6/6 in each final case. Swing retained one extra low note and the MP3 four. A development pass incorrectly merged two real low attacks under a decaying chord. Checking the bass partial separately restored those attacks. [Regression tests](tests/harmony.test.mjs) cover both decaying and deliberately restruck material.

Exact lower-register pitch sets were already correct on all 12 chord snapshots, taken 170 ms into each bar. The new labeler matched root and quality on all 12. The baseline had no corresponding label output. These snapshots contain only simple major triads, including the repeated ballad. Separate unit cases exercise minor, altered, suspended, inverted and extended shapes. They do not establish recognition rates for those shapes on recordings.

Beat error is mean distance to the nearest estimated tick. The baseline had a period only, so its ticks start at zero. The new grid tracks phase and local tempo. The runs case lost a 72 BPM half-tempo error. All four final tempo estimates matched their reference tempos. The small increases in onset error for runs and the mixed case remain visible above. No claim of sample-perfect transcription follows from MIDI scheduling.

## Runtime and audio checks

| Study | Processing seconds | Peak sampled JS heap, MiB |
| --- | ---: | ---: |
| Ballad | 39.76 → 55.88 | 126.2 → 124.0 |
| Swing | 35.14 → 37.40 | 125.7 → 125.5 |
| Runs | 27.84 → 27.90 | 116.6 → 115.4 |
| Mixed ballad | 40.34 → 40.50 | 121.9 → 120.4 |

A second run of the final analysis reproduced all four sets of note, chord and beat metrics. Time and heap measurements varied. The swing run, for example, took 41.77 s and reached 153.3 MiB in that repeat. All 100 unit tests passed, as did the production build and local desktop, offline and mobile browser suite.

These runs used headless Chromium and software rendering. CPU load varied and the later run overlapped other checks, particularly at startup. The table includes decode and inference. Sampling the page's JS heap every 40 ms misses some peaks and excludes separate workers, native audio buffers and GPU allocations. No device-wide memory or speed improvement is inferred.

After actual canvas draws, the largest observed difference between transport time and elapsed audio-clock time in short playback probes was 9.34 ms at 0.25×, 20.32 ms at 1× and 14.51 ms at 1.25×. The corresponding baseline observations were 4.26, 37.73 and 14.51 ms. These brief checks include polling jitter and exclude physical speaker, display and controller latency.

The browser suite checks a cold sample retry, stereo C5 playback, A/B switching, MIDI, mic fixtures, Wait mode, note editing, offline fallback and CPU-throttled mobile layout. It matched 8/8 pitch-onset pairs on a stereo fixture and 12/12 under speech. The speech projection fell 39.76 dB and the bass projection changed by −0.015 dB. Both measurements were already strong at baseline. Projection on one known voice cannot certify removal of every singer. Mobile emulation does not cover real handset thermals, Bluetooth or browser-specific memory limits.

## How the analysis works

- The local [Spleeter](https://github.com/deezer/spleeter) two-stem model runs at 44.1 kHz. Basic Pitch analyzes the backing at 22.05 kHz. The vocal residual is subtracted channel by channel with polarity checks and low-pass filtering before decimation. The tracker follows one likely lead. Bass, harmonic activity and percussive transients are separate evidence streams. Noise cues inform timing without adding percussion notes.
- Spleeter also offers four and five stems. [Demucs](https://github.com/facebookresearch/demucs) describes limitations of its experimental six-source piano output. A larger browser deployment would need a converted model, a memory budget and matched tests. [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/large-models.html) documents the relevant model-size constraints. No replacement was validated here. Backing singers, piano, guitar, brass and strings can still overlap. There is no independent stem export for each.
- The melody tracker combines pitch stability, harmonic support, dips between syllables, recurring phrases and local accompaniment. Natural, Faithful and Simplified reinterpret the same measurements. Chromatic notes remain eligible. Unsupported rests stay empty. Weak consonants, overlapping voices and high partials can still confuse the tracker.
- Pitch windows overlap across 30-second boundaries. Phase, amplitude and onset checks protect repeats and ringing chords. Chord names require supported templates. The grid follows local accents and may report uncertain meter. Timing corrections are limited to 9 ms for weak isolated instrument onsets corroborated by both a transient and a beat. Real arpeggios and expressive timing survive without a fixed quantization grid.
- The two-hand arranger checks held keys, motion, crossings and inner-voice octave choices. Advanced allows up to five keys and 12 semitones per hand. Intermediate chord voicings target three keys and nine semitones per hand. The original view keeps difficult material. Suggested fingers do not guarantee a comfortable transition for every player.
- Separation, vocal analysis, stored accompaniment review and Basic Pitch run in workers. The browser still decodes complete recordings. Transfers, sequential model lifetimes and bounded sample caches reduce pressure, but very long stereo tracks can still exhaust memory. The Yamaha engine shares decoded layers, reserves the lead, fades stolen voices, applies pedal and release sounds and uses a soft ceiling after compression. A cold cache can require a neighboring sample or temporary synth.

## Private listening check

The saved 164.98-second recording was accessible through the studio's comparison control. I listened to the baseline and reference in consecutive matching windows, then to the full revised arrangement, melody, bass and chords. I also checked the opening, verse, chorus, transitions, instrumental passages and final sustain separately. The local analysis used the source halves of the captured comparisons. These were 16 kHz mono excerpts with individual normalization and boundary fades. Their stereo placement, relative level between windows and some fine high-frequency detail differ from the uploaded file. Neither a verified performance MIDI nor separate ground-truth stems were available. This is a listening check only.

- The recurring tune was recognizable. Isolated low notes interrupted the melody during vocal breaks. Practice now checks for concurrent bass evidence before reassigning an outlier. The complete score stays intact.
- The held ending used to sound like multiple hammer strikes. The revised score holds the supported pitches through the decay. Some chorus accompaniment still sounds sparse, and exposed high notes and short bass attacks deserve review. The grid estimated 105 BPM but could not establish the meter confidently.
- Sharp ticks in the captured piano also occurred when recording a continuous oscillator. Consecutive audio blocks arrived with duplicate frame timestamps followed by jumps. Indexing the recording by those timestamps overwrote real samples. The recorder now aligns once to the scheduled audio time and counts input frames. A deterministic test checks every sample across the repeated timestamp. The same clicks were absent when listening through the new renders. In the full 16 kHz piano take, abrupt transitions from a level above 0.02 in magnitude to more than 40 zero samples fell from 106 to zero. All three revised solo takes had zero such gaps. Pre-normalization mono peaks were 0.540 for the full score, 0.412 for melody, 0.354 for bass and 0.361 for chords. The full take used 27 fallback lookups while loading samples. The solo takes required none. These measurements cover this test setup only.

For another check, open **Practice**, choose the arrangement, adjust **From** and **To**, then choose **Capture piano**. Use **Hear original** and **Hear piano** to switch at the same offset. The clip covers up to eight seconds at 1×. The two halves have separate peak normalization with a half-second gap. To judge clipping, measure the original output before normalization. Apply **Original detections** on a new audio score to inspect uncertain pitches before editing or exporting. Spot-check the same passage in each solo. The raw detections are unavailable for legacy scores that never stored those candidates.

No reference audio, personal audio, derived private MIDI or personal score data are included here.

## Historical findings before 6d3e7ce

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

### Earlier separation check

The first browser run passed its existing acceptance checks but returned 17 events for 12 synthesized notes under speech. It contained two additional octave partials, two split sustains and an early bass fragment. The revised check requires every known onset within 90 ms and exactly 12 events. Chord cleanup tests for continuity across a brief model dropout, removes a weak pre-echo only before a much clearer same-pitch attack and checks phase and relative decay before discarding a bass harmonic. Two splits survived the first cleanup because the separator changed the level of a continuous tone. When memory permits, a stereo difference check now corroborates sustained instruments through these dips. The extra check is skipped for mono input and for tracks longer than 30 seconds on low-memory devices. The original recording stays private. This fixture measures onset detection, not release-time accuracy.
