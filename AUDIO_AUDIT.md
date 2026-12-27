# Lumina Keys audio audit

## Current engine and release checks

The comparison starts at [f425a10](https://github.com/404MigzNotFound/LuminaKeys/commit/f425a106cb27857c871cbf4aec00f99835d8b482). [Baseline measurements](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52129483839) added logging and a bank scan before changing the engine. [The revised run](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52137678190) used the same four studies, matching rules and acceptance thresholds. GitHub Actions builds the app, runs the browser suite and the benchmark, publishes the tested directory, compares the live HTML digest and runs the browser suite against Pages. Failed pre-deployment checks block publication. The public test runs after deployment.

### What changed

| Priority | Finding | Correction |
| --- | --- | --- |
| High | Opening an older upload could preserve split attacks in its stored detections. | Practice distinguishes a fast review from a new analysis. Fresh runs decode the original and start new local model workers. Compare the draft before saving. A section refresh has four seconds of context on each side and retains the old full-length backing. |
| High | A sustained chord could split when another instrument attacked or the separator lost a quiet partial. | A second pass measures energy, pitch, onset and phase on the instrumental signal. It checks against a compact copy of the original mix, including slow decay when the transient detector misses the last stroke. A rest or independent rise breaks a merge. |
| High | The vocal tracker could anticipate an onset because its analysis frame extended into the next vowel. | Short energy windows locate actual closures. The phrase tracker and harmony checks retain independent syllables, while Natural reduces unstable neighboring pitches. Simplified additionally removes connected turns. Faithful retains supported detail. |
| High | Bright upper doublings and stacked low notes could distract from a sung line. | Natural Piano selects from the interpreted keys, follows moving bass, prioritizes thirds and sevenths, balances dynamics and releases low notes before the next step. Density changes run without model inference. Full score and raw detections remain accessible. |
| Medium | Key events inherited scheduling lookahead. The playhead could precede audible output. | Manual strikes, pedal and releases use the current render clock. The scheduler advances queued layers for measured attack and compressor delay. Presentation time and input timestamps drive grading. Signed calibration is stored locally. Small media clock errors are filtered before scheduling. |
| Medium | Capturing a long phrase could evict its first layer. | Reserve just the sample prefixes required by the clip in a separate pool capped at 85% of the normal sample budget. Warm upcoming layers during capture. Report substitutions. Reject captures that required an oscillator. One weak reference permits reuse of the previous comparison decode. |

The timestamp fit compares reliable onsets across thirds of a recording and estimates offset separately from slope. A fit needs at least nine consistent pairs. A correction also needs supporting local energy and a matching transient. Ambiguity leaves the note in place. The score never receives a blanket MP3 shift or scale correction. The instrument verification panel counts candidate decisions. Counts include merges and can differ from the number of keys. Confidence is a heuristic. It does not estimate a calibrated probability.

### Controlled results

Onsets below are absolute errors in milliseconds unless marked signed. Positive signed values mean late detections. F1 and errors use the unrestricted interpreted score before density reduction. Extra notes include fragments. Each study retained all expected onsets within the original 90 ms tolerance. All 12 lower-register chord snapshots and chord labels matched, with no wrong-pitch pairs, octave substitutions or repeat flags in these short studies.

| Study | Full F1 before → after | Extra before → after | Median before → after | p95 | Mean absolute | Mean signed, first / middle / last third | Mean duration error |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ballad | .982 → 1 | 1 → 0 | 7.53 → 7.53 | 25.76 | 8.56 | +7.74 / +8.61 / +2.34 | 65.84 |
| Swing | .917 → .957 | 6 → 3 | 6.17 → 6.17 | 36.46 | 8.12 | +3.50 / +5.67 / +2.54 | 64.20 |
| Runs | .943 → .971 | 4 → 2 | 41.59 → 41.59 | 72.20 | 40.23 | +45.31 / +37.11 / +38.28 | 98.13 |
| Mixed | 1 → 1 | 0 → 0 | 20.89 → 7.53 | 48.98 | 12.15 | +10.67 / +9.77 / +0.02 | 74.54 |

Melody recall was 1 throughout. Swing melody precision was .900 and F1 was .947. The other short studies had melody precision and F1 of 1. Bass recall was 1 throughout. Bass precision and F1 were 1 for both ballads, .857 and .923 for swing, and .750 and .857 for runs. The runs baseline bass F1 was .750. Mixed melody median error fell from 24.07 to 1.90 ms and p95 fell from 31.78 to 3.85 ms. Full-score fragment counts were 0, 2, 2 and 0. A separate spoken-voice fixture measured −39.76 dB projected speech and −0.015 dB projected bass with 12/12 attacks. The two-stem model remains in place. The extra signal checks reuse the original and the instrumental track, without running a third neural model.

The MP3 misses both the 15 ms median and 45 ms p95 goals. FFmpeg decoded its first audible sample 34.625 ms after the reference onset in the non-seekable 48 kb/s test stream. The test retains that offset. Subtracting it from every file would shift correctly trimmed uploads. The mixed score still exceeds the p95 goal. Short-study slopes are sensitive to a few endpoint errors. Use the long study for drift.

### Extended study

The [long run before the dropout fix](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52135976142) used 46 bars at 22.05 kHz. The full score found 414/414 attacks in about 92 seconds, with 56 extras, including 42 fragments and 19 repeat flags. Precision was .881 and F1 was .937. The practice melody had 169/184 hits, 19 extras and .909 F1. Bass had 92/92 hits and 14 extras. All chord pitch sets matched. Label accuracy was 93.48%. Median and p95 onset error were 5.99 and 12.06 ms. Mean absolute error was 6.95 ms. The signed means were +5.36, +5.12 and +4.97 ms by third, with a slope of −0.07 ms/min. Processing took 169.67 seconds and the sampled page heap reached 136.3 MiB.

A short detector gap split moving notes. The single-line selector could choose the longer fragment and drop the first attack. In direct audio, a 32 ms sliding window now checks phase and level across the gap. An independent pulse or discontinuity preserves a repeated attack. Weak bass detections preceding a stronger strike need evidence of a fundamental or harmonic somewhere in the pickup. When the second harmonic of a new bass stroke reinforces a ringing key, the detector checks phase through the transition and the upper key’s own harmonics. These checks use the direct signal. The separated path uses independent mix evidence because a mask can smooth over a genuine release.

The [rerun from audio](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52137678190) retained all 414 attacks with one extra inner-voice fragment and zero repeat flags. Full precision reached .998 and F1 reached .999. Melody had 184/184 hits and bass had 92/92, both without extras. All 46 chord snapshots and labels matched. Mean beat error was 3.97 ms. Median, p95 and mean absolute onset error were 5.90, 12.06 and 6.44 ms. Signed means by third were +5.94, +5.71 and +5.57 ms, with a fitted slope of −0.20 ms/min. Mean duration error fell from 132.89 to 60.16 ms. Processing took 124.47 seconds with a sampled page heap of 136.4 MiB. Runner speed varies. This study repeats a small harmonic vocabulary, so these numbers do not predict accuracy on a mixed recording.

The long benchmark now also requires complete melody and bass recall, full F1 of at least .98, no repeat flags, p95 below 45 ms and absolute drift below 10 ms/min. The original short-study thresholds remain in force.

### Playback measurements

All 84 sustained Yamaha samples decoded. Attack thresholds across the stereo bank ranged from 26.38 to 36.40 ms before trimming. The retained lead measured 2.00 to 7.67 ms with the bank probe. The engine measures each decoded entry independently, retains a small ramp and divides its lead by playback rate. Compressor delay was 5.99 ms. Median fetch plus decode in the local test server was 34 ms, p95 was 49 ms. This does not predict cold internet load times.

The [tuning check](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52138705061) searched a 540 ms sustain window around each root. Two F♯3 layers appeared 38 and 41 cents flat at the weak fundamental. The second and third partials had over 100 times its power and both indicated −4 cents. Retuning the samples to that weak peak would have made the stronger partials sharp. The check uses the mean of those two estimates only when the second has at least four times the fundamental power, the third has at least as much power as the fundamental and the estimates differ by less than eight cents. The median absolute deviation was 5 cents, p95 was 15 and the largest was 23 at the top of the bank. The notes retain the sampled piano’s stretch tuning. The benchmark flags deviations of 35 cents or more.

A 61-key simultaneous strike through the sampler with its normal voice limit and protection recorded a 0.9354 peak, zero samples at or beyond full scale and zero sample substitutions. This is the mono sum after the ceiling and before normalization. It checks this specific load. It cannot exclude peaks on individual channels, device distortion or clicks on every device.

Across 21 speeds from 0.25× to 1.25×, the roll and estimated presentation clock agreed at the sampled ticks in the revised run. The largest after-draw raw-clock difference was 16.84 ms. The 0.7-second probes produced 42–43 frames each. These compare software clocks, without a photodiode or microphone loopback. Keyboard dispatch to a stereo sample start call took 0.5–4.3 ms, simulated MIDI took 0.9 ms and pointer input took 5.6 ms. All five events had zero added future scheduling time. In a [separate run](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52138111437) the largest raw-clock difference reached 27.01 ms, above the 20 ms target, while the tick-level presentation error remained zero. Physical MIDI, display, speaker and Bluetooth delays remain device-specific.

Processing took 11.31, 10.83, 10.03 and 13.12 seconds with sampled page heaps of 149.4, 115.8, 115.8 and 121.0 MiB. Worker heaps, native audio and GPU memory are outside this measurement. The mobile test emulates four cores, a 2 GB device hint and 4× CPU throttling. It cannot establish a frame rate or memory ceiling on physical phones. The app retains full decoded buffers during some stages. Very long files may still exceed available memory.

## Scope and reproduction

Use Node 22.18 or later, Chromium and FFmpeg with MP3 encoding. The commands below run the same test groups as the release workflow. Start the workflow manually to include the 46-bar study.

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

## Historical results from 6d3e7ce through f425a10

These tables preserve the measurements from the previous audit, starting at [6d3e7ce](https://github.com/404MigzNotFound/LuminaKeys/commit/6d3e7cec03669602d6ca6d5b0bec4a0e0b0fc40d). Each arrow compares builds from that earlier study. The current measurements appear above.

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

## Historical runtime and audio checks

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
- Spleeter also offers four and five stems. [Demucs](https://github.com/facebookresearch/demucs) describes limitations of its experimental six-source piano output. A larger browser deployment would need a converted model, a memory budget and matched tests. [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/large-models.html) documents the relevant model-size constraints. No replacement was validated here. Backing singers, piano, guitar, brass and strings can still overlap. The app cannot export a separate stem for each.
- The melody tracker combines pitch stability, harmonic support, dips between syllables, recurring phrases and local accompaniment. Natural, Faithful and Simplified reinterpret the same measurements. Chromatic notes remain eligible. Unsupported rests stay empty. Weak consonants, overlapping voices and high partials can still confuse the tracker.
- Pitch windows overlap across 30-second boundaries. Phase, amplitude and onset checks protect repeats and ringing chords. Chord names require supported templates. The grid follows local accents and may report uncertain meter. After audio verification, grid refinement can move weak isolated instrument onsets by up to 9 ms with support from both a transient and a beat. Real arpeggios and expressive timing survive without a fixed quantization grid.
- The two-hand arranger checks held keys, motion, crossings and inner-voice octave choices. Advanced allows up to five keys and 12 semitones per hand. Intermediate chord voicings target three keys and nine semitones per hand. The original view keeps difficult material. Suggested fingers do not guarantee a comfortable transition for every player.
- Separation, vocal analysis, stored accompaniment review and Basic Pitch run in workers. The browser still decodes complete recordings. Transfers, sequential model lifetimes and bounded sample caches reduce pressure, but very long stereo tracks can still exhaust memory. The Yamaha engine shares decoded layers, reserves the lead, fades stolen voices, applies pedal and release sounds and uses a soft ceiling after compression. A cold cache can require a neighboring sample or temporary synth.

## Private listening protocol and observations

I listened to matching source and piano windows across a complete saved mix, then repeated the comparison across a new analysis of the same original. I kept the older score, reviewed changes in the editor and checked the isolated melody, bass and chord parts, the unrestricted piano and all three melody interpretations on selected passages. The ending originally produced a sequence of strikes over a single decay. On the revised version it rang out cleanly. The tune was easier to follow in busy passages with fewer bright upper doublings. The unrestricted arrangement remained busier. Some inner voices sounded sparse, some exposed bass strokes sounded short and quick articulations were still difficult to judge. I heard no obvious dropout or increasing offset across the revised windows. Isolated windows cannot establish sample accuracy during uninterrupted playback.

The comparison uses the browser's original decode and a capture from the actual piano bus. Each side is mono at 16 kHz with its own peak normalization and boundary fades. There is a half-second gap. Use the unnormalized signal for peak measurements. A previous recorder could overwrite samples when the browser repeated an audio timestamp. The recorder now aligns once and counts input frames. During development I also encountered nearby-layer substitution on dense clips. After reserving the required sample prefixes I heard the revised passages again without a substitution warning. Capture can still use a nearby acoustic sample if the device runs short of memory or an asset fails to load. A missing acoustic bank prevents an audition from being accepted.

To reproduce, open **Practice**, set **From** and **To** and choose **Capture piano**. Compare up to eight seconds at 1×. **Hear original** and **Hear piano** preserve the offset. Enable **Loop comparison** to repeat a passage. Recapture at the same time after each change. For stored scores use **Reanalyze from Original**, select **Saved** or **Revised**, and listen before saving a separate version. Compare **Original detections** to inspect uncertain keys where those detections are available.

There was no independent performance MIDI or isolated reference stem for the private mix. Only the controlled studies have numerical ground truth. Private sources, listening captures, timestamps and derived scores stay outside this report.

## Historical findings before 6d3e7ce

The baseline was [d693445](https://github.com/404MigzNotFound/LuminaKeys/commit/d693445e843a8f51acfdddc25a77a44e5a7e0c28) on [GitHub Pages](https://404migznotfound.github.io/LuminaKeys/). No critical failure was reproduced. The table distinguishes listening observations from controlled tests and risks found by inspection. Each source link opens a complete file.

| Severity | Evidence and effect | Change and verification |
| --- | --- | --- |
| High | Live studio. Turning off Auto-play, entering Instruments and choosing Both left piano playback off. A rejected play request could also reset a newer mix. | [App.tsx](src/App.tsx) and [transport.ts](src/transport.ts) restore automatic piano on an explicit piano route outside Wait mode, reject stale playback errors and recover from unavailable backing audio. Switch Instruments to Both during playback and listen for the piano without a backing restart. |
| High | Nearby notes from separate parts could duplicate one attack. A fixed 65 ms cutoff missed overlapping unisons. Merging could also consume another legitimate attack. | [lead.ts](src/lead.ts) pairs the nearest compatible accompaniment attack once. Only overlapping notes qualify beyond 65 ms. A weak, short adjacent trace must be embedded in a strong sung onset to be dropped. A genuine sustained semitone remains. Toggle Sung melody on piano off to hear the independent backing score. |
| High | Controlled audio. A sustained D♭3, F3 and A♭3 chord split into nine events. A short broadband burst survived the high-onset bypass. | [transcription.ts](src/transcription.ts) tests the fundamental and octave, then uses local phase, level and a midpoint check to join continuous chord fragments. Three held notes remain three. The same nine detections with fresh decaying attacks remain nine. [pitch.worker.ts](src/pitch.worker.ts) joins weak continuations just across a 30 s boundary. |
| High | Worker tests and inspection. Starting another job could strand a pending promise. Opening the upload dialog started a second model before separation. | [audioTranscriber.ts](src/audioTranscriber.ts) cancels replaced jobs, catches message errors and runs the models in sequence. [stems.worker.ts](src/stems.worker.ts) releases inference tensors and the session before returning the WAV. [stems.ts](src/stems.ts) rejects nonfinite masks and bounds gains. Check cancellation during loading and immediately start another upload. |
| Medium | Controlled audio. A four-sample box average folded treble into the lead pitch range. The existing 44,100 Hz separator and 22,050 Hz pitch decoder already used the correct rates. | [lead.worker.ts](src/lead.worker.ts) runs a centered low-pass filter on the aligned residual before decimation. A tone at 5,512.5 Hz minus D♭4 now measures under 0.1% of the reference D♭4 amplitude after filtering. |
| Medium | Timing test. Elapsed wall time could advance the canvas and grader while Web Audio was suspended. | [scheduler.ts](src/scheduler.ts) exposes its actual audio position including start latency. Transport uses it for scheduled piano and keeps the media clock in backing modes. [PianoCanvas.tsx](src/PianoCanvas.tsx) already ticks before drawing. No independent animation timer was needed. |
| Medium | Inspection. A seek could free a panner while a queued source was fading. Cancelling on an attack ramp could remove the ramp. A dense chord could steal the lead. | [piano.ts](src/piano.ts) keeps sources pinned through their actual end, prioritizes upcoming samples and held melody notes, and applies releases through a separate gain. Test quick pause, seek and repeat with the Yamaha C5 bank and a manually held key. Hardware-specific clicks and memory exhaustion cannot be excluded. |
| Medium | Live score and fixtures. Bass + lead admitted chord fragments during sung phrases. A second strike after two folded registers could disappear from Wait mode. Full-range bars could obscure one another. | [arrange.ts](src/arrange.ts) keeps the sung line and walking bass, limits overlapping practice notes and preserves the full arrangement. [practice.ts](src/practice.ts) tracks both sources of a folded key. [roll.ts](src/roll.ts) separates full-range lanes while retaining independent MIDI targets. |
| Low | Live display. Enharmonic key labels could be difficult to read. | [arrange.ts](src/arrange.ts) favors conventional major and minor spellings. Controlled swing and triplet studies check tempo without imposing a straight grid. |

### Earlier separation check

The first browser run passed its existing acceptance checks but returned 17 events for 12 synthesized notes under speech. It contained two additional octave partials, two split sustains and an early bass fragment. The revised check requires every known onset within 90 ms and exactly 12 events. Chord cleanup tests for continuity across a brief model dropout, removes a weak pre-echo only before a much clearer same-pitch attack and checks phase and relative decay before discarding a bass harmonic. Two splits survived the first cleanup because the separator changed the level of a continuous tone. When memory permits, a stereo difference check now corroborates sustained instruments through these dips. The extra check is skipped for mono input and for tracks longer than 30 seconds on low-memory devices. The original recording stays private. This fixture measures onset detection, not release-time accuracy.
