# Lumina Keys audio audit

## Playback and attack checks · mixed v29 and direct v28

These 13 generated studies have known pitches and start times. The previous build was [02a2912](https://github.com/404MigzNotFound/LuminaKeys/commit/02a2912132f87390dfedf59a0003ee13a40e2fb2). Both runs used Chromium with WebGL disabled. Each detection could match one note of the same pitch within 90 ms. Counts are pooled across the development, held and transfer sets. These are regression results on known material. They cannot establish accuracy on arbitrary recordings. Missed inner voices and extra harmonics remain audible in some mixtures.

| Score | Matches | Extra | Missed | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Full, previous | 334 | 93 | 22 | 78.22% | 93.82% | 85.31% |
| Full, updated | 341 | 48 | 15 | 87.66% | 95.79% | 91.54% |
| Natural Piano, previous | 317 | 77 | 39 | 80.46% | 89.04% | 84.53% |
| Natural Piano, updated | 321 | 31 | 35 | 91.19% | 90.17% | 90.68% |
| Melody, previous | 164 | 1 | 11 | 99.39% | 93.71% | 96.47% |
| Melody, updated | 164 | 1 | 11 | 99.39% | 93.71% | 96.47% |
| Bass, previous | 66 | 39 | 4 | 62.86% | 94.29% | 75.43% |
| Bass, updated | 68 | 13 | 2 | 83.95% | 97.14% | 90.07% |

The bass check uses phase and upper partials to separate pitched attacks from percussion. A recovered octave must keep sounding with its own harmonic through a bass release. A short vocal octave change must agree with the phrase or have a separate attack. Natural Piano keeps a rolled octave from cutting its first bass note short. To apply the new detector to an older saved score, refresh the analysis from the original recording. The previous score and its edits remain available.

### Throttled playback

After building, run `PROBE_SECONDS=12 npm run benchmark:frames`. The test imports a dense generated MIDI study and samples the roll worker and main window separately after one second of startup. Chromium’s 6× CPU emulation is a page setting. Actual hardware, worker scheduling, audio drivers and display refresh vary.

| Viewport | Roll FPS | Roll frame interval, p95 | Roll motion error, p95 | Main window FPS | Late sample starts |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1280 × 800, DPR 1 | 59.92 | 16.7 ms | 0.83 ms | 59.59 | 0 |
| 390 × 844, DPR 2 | 60.00 | 16.7 ms | 0.77 ms | 59.92 | 0 |

Motion error compares movement in the score with elapsed frame time at normal speed. No step differed by over 8 ms in this run. The desktop roll had one 33.4 ms frame interval. A steady 60 FPS on every frame remains unverified. The probe counts animation callbacks that draw the roll. It cannot measure physical display scanout or speaker latency.

### Long playback check

A separate desktop run used a locally transcribed MP3 with Natural Piano at normal speed and 6× CPU throttling during playback. The initial 162-second measurement caught 17 steps with more than 8 ms of motion error. A repeat on the same build showed zero, so the problem was intermittent. The regression suite now also reproduces the clock pattern with a synthetic 183 ms stall and two uneven audio polls.

The updated clock takes one render-time reading per sample and smooths long polls while audio advances. The piano keeps the next phrase first and looks up to 96 notes farther ahead when deciding which decoded samples to evict. The final 162-second check saw 93 sample decodes during playback compared with 119 in the preceding instrumented run. The roll averaged 59.97 FPS with five intervals over 25 ms, a maximum interval of 50 ms and 0.82 ms of motion error at the 95th percentile. The main window averaged 59.56 FPS. No motion error exceeded 3 ms and no measured piano sample started late. The original recording and its score stay out of the repository. There is no verified reference score for this recording.

To repeat the playback check with your own material, set `PROBE_AUDIO` to a local MP3 file and `PROBE_SECONDS` to a duration at least three seconds shorter than the piece, then run `npm run benchmark:frames`. Transcription runs before the throttle starts. Each viewport uses a fresh profile.

## V3 playback update · mixed v23 and direct v22

The roll now uses a fixed lane for each sounding note. Actual overlap determines shared space, so a neighbor entering or leaving the window cannot resize a bar in flight. The lower edge marks the attack and the upper edge follows the release, with a small gap for same-key repeats. The displayed notes come from the selected arrangement. No reference-video notes are embedded.

On supported browsers the roll runs in a dedicated worker and interpolates between updates from the playback clock. Pause, seek and practice gates stop interpolation. Devices without worker canvas support use the same drawing code locally. CPU throttling is an emulation. Display load and hardware can still affect frame timing.

In the existing generated 20-note study, the tracker alone matched 10 vocal midpoints. The checked path matched 20, up from 15 on the initial V3 release. The updated checks look for sustained harmonic support and distinguish an older ringing octave from a fresh pickup. This study was used during development. Its result is limited to that mixture and does not measure the accuracy of a recording without a verified reference score.

## Initial Musical Intelligence V3 · mixed v21 and direct v22

V3 compares with [V2 on main](https://github.com/404MigzNotFound/LuminaKeys/commit/a8b9e6448e375b9251ec151993e25d1b99ae218c). The same 13 generated studies ran in Chromium with WebGL disabled. They are development and regression material, including the previously published transfer set. They do not establish accuracy on an unseen commercial mix.

| Check | V2 | V3 |
| --- | ---: | ---: |
| Matched attacks across the 13 studies | 324 | 324 |
| Extra attacks | 140 | 128 |
| Correct chord labels at the reference times | 17/31 | 24/31 |
| Correct midpoints in a new 20-note vocal mixture, tracker alone vs checked | 9 | 15 |

The voice test uses a generated melody plus an interfering lower part, with identical audio through both paths. The local CREPE Tiny pass checks pitch only. A proposed change needs agreement across frames and supporting pitch, confidence or neighboring-note evidence. It cannot add new syllables. The older tracker remains available without the second model. Real overlaps, missing fundamentals and vocal doubles can still cause octave errors.

The instrument pass checks repeated attacks against energy, phase and local tuning, including the original mix when available. It retains separated attacks and checks quiet pickups before removing a weak early detection. Natural Piano can combine a linked decay with its original key. Detailed retains those boundaries. A moving upper line over a sustained voicing gets less influence on chord labels. A separately held extension still counts.

Natural Piano keeps pedal bass through quiet pickups, balances the interior against the melody and shapes partial-pedal releases by register and hold time. Scheduling reserves extra time through clustered stalls and resets on seek. The roll reuses active-key sets, and the analyzer bounds its cache of window coefficients.

Run the verification commands in the README. The long job adds three 6× CPU playback probes to the 21-speed contact sweep. Browser tests verify the voice model checksum after an offline reload. The cloud checks measure waveforms, timing and recognition against generated references. They cannot establish listening quality or perfect transcription. Private audio, derived scores and captures are excluded from the repository.

## Musical Intelligence V2 · mixed v19 and direct v20

The baseline is [9fae6d3](https://github.com/404MigzNotFound/LuminaKeys/commit/9fae6d33704a42ef2b3093372937cbaca8a88b9a). Results below use its [hosted studies](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52146276695) and the V2 [reference and paired studies](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52158012273) at [77256f8](https://github.com/404MigzNotFound/LuminaKeys/commit/77256f81721edd655503f18066423182b4e20e38). The subsequent [scheduler change](https://github.com/404MigzNotFound/LuminaKeys/commit/fa9f616ef5e28c7dd7d476bf3d0c6214ab745a43) only affects playback. A run identifies its exact application revision. All measurements here use generated exercises, the distributed piano bank or the existing speech test. The historical report below uses a different comparison.

### What changed

| Priority | First point of failure | Correction and check |
| --- | --- | --- |
| Critical | No reproducible loss of the original file or practice profile. | Save revisions as separate songs. Test profile survival, cancel, restore and section boundaries. |
| High | A revised score reopened with default controls. Full score could be highlighted during Natural Piano. | Save the selected preview options with the revision, reopen those options and distinguish the active view. Only a nonempty Revised selection enables saving. |
| High | A newly installed worker could remain waiting while a cached tab continued to use the preceding engine. | Finish the offline bundle before activation. Keep one prior bundle for lazy imports in open tabs. Test interrupted installation and scope isolation. |
| High | Model key-up could be early or late. An inner voice could restart when another part changed. | After decay cleanup, measure a Hann-windowed sine and cosine pair on the 22,050 Hz analysis signal at 176-sample hops. Look for a local level drop, continuous phase with allowance for detuning, and a stable preceding tone. Stop at the next strike. A valley, renewed attack or phase reset can veto a join. |
| High | A downward percussion sweep could become a second low piano key. | Check phase acceleration and collapse of the narrow-band response on short low candidates. A stable residual fundamental protects a quiet independent key. Tests pair sweeps with real simultaneous bass notes. |
| High | Vibrato and articulated chromatic neighbors could receive the same treatment. | Use the measured pitch centers and closure evidence. Check repeated syllables, moving vowels, quiet passing tones and distinct attacks in all three interpretations. |
| Medium | A rolled chord shortened lead legato. Pedal-held keys could miss preload after a seek. Rendering stalls also delayed future sample requests. | Shape the lead from its own timestamp, track sustain by channel and warm samples from the scheduler as well as the transport. Bound lookahead by speed and loop end. Expand the sample reserve after a substitution. |
| Medium | Frame-by-frame drawing biased contacts late. | Sample halfway through a normal refresh interval only during advancing automatic piano playback. Leave event times, playback speed and grading on the audio clock. |
| Low | The lab could reject a valid simultaneous MIDI chord or look for an unavailable low C5 root. | Compare MIDI events by channel, pitch and time independent of track order. Keep the 2 ms tolerance. Repitch the nearest available end root while preserving the target pitch. |

The original file stays in the browser. Length-checked MP3 metadata, stereo polarity and resampling establish the timeline. Mixed mode runs local stereo Spleeter and tracks continuous pitch in the residual before instrumental inference. The detector uses overlapping 30 s strides with two seconds of context. Basic Pitch 1.0.1 now receives individual 43,844-sample windows with the same frame margins. Tensor scopes end after each window. Only the note and onset heads cross into JavaScript. The model is disposed after analysis and worker termination cancels inference. TensorFlow.js 3.21 tries locally packaged WASM first, then WebGL and JavaScript. Three WASM variants add about 1 MiB to the offline bundle. Disabling WebGL alone no longer forces JavaScript. See [credits](public/credits.txt) for the distributed licenses.

Verification keeps raw candidates separate from confidence, pitch, onset and release decisions. Rhythm, harmonic changes and the tracked lead feed the full score. Practice, solo parts, density and interpretation derive from saved evidence. Natural Piano reshapes dynamics and voice leading on copies. The selected notes drive the scheduler, roll, practice targets and MIDI export. A 61-key display can fold octaves while the piano plays the original pitches. Piano mode routes sampled instruments only. Original audio is available through explicit comparison.

### Accuracy and retention

Each row below uses a score defined before rendering. The two short ballad rows share one score and are repeated conditions. Match each prediction once at the same MIDI pitch within ±90 ms. Timing and duration errors condition on matches. A substitution contributes one false positive and one miss. Extra counts exclude substitutions. Melody scores the practice line, bass counts output below MIDI 48 and chord checks compare the pitch class set below MIDI 65 and the recognized root and quality 170 ms after each change. Natural Piano F1 measures retention against the complete reference, including omissions by design.

| Generated reference | Hits / extras | Median / p95 onset ms | Duration MAE ms, old → V2 |
| --- | ---: | ---: | ---: |
| Ballad, 44.1 kHz | 27 / 0 | 4.08 / 12.52 | 66.38 → 11.97 |
| Swing, 48 kHz inverted stereo | 33 / 0 | 5.08 / 8.89 | 37.24 → 22.37 |
| Runs, 32 kHz mono stream at 48 kbps | 33 / 1 | 2.88 / 14.15 | 85.13 → 62.50 |
| Ballad through the mixed path | 27 / 0 | 3.27 / 10.79 | 66.04 → 14.45 |
| 92 s, 22.05 kHz | 414 / 0 | 4.08 / 10.61 | 58.13 → 13.95 |

The long reference kept every attack. Onset bias was +3.81 ms, fitted drift −0.20 ms/min, mean grid error 2.29 ms and offset MAE 13.08 ms. Duration bias / MAE / p95 / worst in milliseconds was −5.39 / 7.14 / 28.82 / 32.36 for 184 melody notes, +4.61 / 26.16 / 43.08 / 46.17 for 92 bass notes and −6.15 / 14.87 / 75.94 / 80.93 for 138 harmony notes. These are score durations before pedal extension, hammer lead or sample decay. Velocity MAE was .518 against generator amplitudes with correlation .837. This scale differs from acoustic hammer force.

Rows 1–4 are development, 5–8 are the existing held partition and 9–13 are the new transfer partition. The latter was fixed before detector changes in [tests/transfer.mjs](tests/transfer.mjs) with SHA-256 `ae290dba64380e9b8a510acd5aede7dd1eb2454e77f9defbbedc9e7a47e4f4db`. Its five seeded exercises share rendering code. The paired job runs both engines with the same harness, dependencies and assets on one runner. These cases are regression material after review. P/R is precision/recall. Arrows compare the baseline to V2, all other values show V2.

| Study | Hits | FP/FN | P/R | Full F1 | Melody/bass F1 | Set/label | Natural Piano F1 | Onset median/p95 ms | Duration MAE ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| rubato | 18/19 | 10/1 | 0.643/0.947 | 0.750 → 0.766 | 1.000/1.000 | 0.500/0.000 | 0.756 → 0.773 | 6.38/26.15 | 519.8 → 479.54 |
| swing-jazz | 30/32 | 8/2 | 0.789/0.938 | 0.857 → 0.857 | 0.968/0.636 | 1.000/0.500 | 0.836 → 0.836 | 2.22/22.74 | 234.84 → 219.82 |
| triplets | 34/34 | 13/0 | 0.723/1.000 | 0.810 → 0.840 | 0.957/0.381 | 1.000/0.500 | 0.825 → 0.857 | 2.62/11.78 | 179.64 → 115.48 |
| quiet-pop | 21/25 | 13/4 | 0.618/0.840 | 0.677 → 0.712 | 1.000/0.471 | 1.000/1.000 | 0.679 → 0.692 | 7.28/14.45 | 127.84 → 87.03 |
| concert | 18/19 | 8/1 | 0.692/0.947 | 0.783 → 0.800 | 1.000/0.727 | 0.500/0.500 | 0.756 → 0.773 | 7.29/53.73 | 465.06 → 430.62 |
| soul | 18/25 | 17/7 | 0.514/0.720 | 0.571 → 0.600 | 1.000/0.381 | 1.000/1.000 | 0.607 → 0.630 | 6.23/14.69 | 65.44 → 68.47 |
| chamber | 23/24 | 23/1 | 0.500/0.958 | 0.648 → 0.657 | 1.000/0.778 | 0.500/0.500 | 0.667 → 0.677 | 15.09/63.77 | 157.91 → 136.2 |
| syncopated | 33/34 | 6/1 | 0.846/0.971 | 0.795 → 0.904 | 0.857/0.800 | 1.000/1.000 | 0.821 → 0.914 | 3.56/15.05 | 89.93 → 47.04 |
| pedal-study | 24/27 | 11/3 | 0.686/0.889 | 0.762 → 0.774 | 1.000/0.857 | 0.333/0.667 | 0.733 → 0.746 | 5.83/18.84 | 243.21 → 221.72 |
| bowed-duet | 24/27 | 20/3 | 0.545/0.889 | 0.632 → 0.676 | 0.917/0.857 | 1.000/0.333 | 0.687 → 0.730 | 17.53/35.16 | 216.24 → 111.2 |
| plucked | 25/27 | 6/2 | 0.806/0.926 | 0.862 → 0.862 | 1.000/0.857 | 1.000/0.000 | 0.842 → 0.842 | 3.79/17.28 | 154.79 → 132.47 |
| vowel-pairs | 27/30 | 2/3 | 0.931/0.900 | 0.844 → 0.915 | 1.000/1.000 | 1.000/1.000 | 0.793 → 0.852 | 6.1/15.68 | 112.46 → 36.66 |
| broken-beat | 30/33 | 14/3 | 0.682/0.909 | 0.723 → 0.779 | 0.971/0.667 | 1.000/0.667 | 0.769 → 0.800 | 2.61/14.8 | 57.29 → 41.13 |

The paired exercises kept 130 of 144 reference attacks in each version. Extras fell from 65 to 50, false positives from 70 to 53 and fragments from 29 to 20. Weighted duration MAE fell from 151.17 to 104.04 ms. Eleven repeat flags, one ornament flag and zero octave substitutions remained. The controlled vowel pairs yielded 12/12 isolated vocal hits with no extras and 9.76 ms duration MAE. The three interpretations produced identical F1 there. The articulated and connected-ornament unit tests exercise their differing decisions.

The hosted soul study improved in F1 while duration MAE rose 3.03 ms. Rubato tails and the sustained inner part in the pedal exercise remain weak. The plucked exercise missed all three chord labels even with the correct pitch classes at the sampling points. The fast MP3 still has one extra note and no onset improvement over the baseline. These controlled results cannot establish musical correctness on unseen recordings.

A separate cloud Chromium run with WebGL disabled reproduced the earlier 34/34 syncopated stream with 17 extras. The old practice melody missed its .75 recall gate at .708. V2 kept all 34 with six extras, .750 practice recall and .919 full F1. The hosted stream above differs in encoder and runtime. No threshold was relaxed.

### Playback, synchronization and separation

The [rendered-output probe](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52158969539) records an AudioWorklet downstream of the piano ceiling before normalization. For one strike per speed from 0.25× to 1.25× in 0.05 increments, it locates the first sample above 2.5% of peak near the scheduled attack and compares it to the first drawn active key on the presentation clock. At 21 speeds, absolute contact error had 5.19 ms median, 8.50 ms p95 and 9.07 ms maximum. Two earlier runs before midpoint drawing measured [11.84 / 16.05 / 18.75 ms](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52157015319/job/161280923473) and [6.42 / 16.05 / 16.24 ms](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52157318010/job/161281887007). The first run's separate transfer harness failed before the MIDI ordering correction. The graph delay was 5.99 ms. Absolute audio attack error measured 1.11 / 1.12 / 1.12 ms. Short contacts do not measure long-term display drift. Display scanout, physical speakers, Bluetooth, background tab freezes and sustained 60 FPS remain unverified.

The [browser and bank tests](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52158012243) decoded all 84 pitched layers and 41 effects. Attack range was 26.38–36.40 ms, with 2.00–7.67 ms remaining after trimming. The engine advances strikes by the measured hammer offset at the requested pitch. Absolute tuning error after checking upper partials was 5 / 15 / 23 cents at median / p95 / maximum. Both ordinary playback and comparison can blend available velocity layers. A 61-key simultaneous request through the normal voice limit peaked at .935386 with zero clipped samples and zero substitutions. Slow fetches, limited memory and CPU stalls can still cause late or missed events, or use of nearby Yamaha layers.

On the fixed speech mix, projected speech was −39.76 dB and bass was −0.015 dB. The earlier side-channel alternatives below lost centered bass or stereo information. Retain Spleeter and Basic Pitch. No alternative model or WebGPU ranking was established. Speech tests do not establish clean singing isolation. The corpus and licensing discussion below still applies. No external music dataset is required.

### Endurance and reproduction

The 92 s benchmark took 169.886 → 11.853 seconds with sampled page JS heap of 135.3 → 146.9 MiB on separate hosted runners. The paired job also records per-study time and heap for both implementations. The 600 s baseline took 599.459 seconds and reported 160.1 MiB. The following V2 measurements come from the same eight-job matrix as the accuracy table. The counts include false positives.

| Input s | Output attacks | Last attack s | Elapsed s | Sampled JS heap MiB |
| ---: | ---: | ---: | ---: | ---: |
| 30 | 139 | 29.666 | 2.637 | 22.9 |
| 180 | 837 | 179.661 | 15.300 | 61.1 |
| 300 | 1,396 | 299.661 | 46.231 | 84.0 |
| 600 | 2,793 | 599.661 | 74.227 | 109.0 |

A [repeat on the playback revision](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52158969539/job/161287140104) took 91.497 seconds for the same 600 s. Runners differ in load. Page heap excludes much of worker, WASM, native audio and GPU memory. The 390 × 844 viewport and 2 GB hint emulate mobile conditions without imposing a hardware memory cap. Endurance checks use direct generated WAVs. Full stereo separation still requires a whole-file decode and more memory.

Use Node 24, FFmpeg with libmp3lame and Chromium. For the paired comparison use **Actions → Extended audio regression** or include `[audio-lab]` in the push tip. The transfer job runs the candidate and a separate pinned checkout. It checks aggregate recall, matched duration and mean F1 for full notes, melody, bass and Natural Piano. The long study also requires duration MAE under 40 ms overall and per role. Release checks cover controls, saved versions, playback, comparison, MIDI, offline reload and mobile input. Pages serves the tested directory and the live check compares the public HTML hash.

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run benchmark
LONG=1 npm run benchmark
SET=development npm run benchmark:extended
SET=held npm run benchmark:extended
SET=transfer npm run benchmark:extended
for seconds in 30 180 300 600
do
  SECONDS_TO_TEST=$seconds npm run benchmark:endurance
done
```

### Refreshing a saved score

Select a saved recording in **Library** and open **Practice**. Check its version and **Separate vocals** setting. Choose **Reanalyze from Original**, compare **Saved** and **Revised**, choose a level and density on **Revised** and select **Save as new version**. Reopen the new entry to hear the same selection. **Restore previous version** opens the earlier item. A section update preserves the outside version and manual work outside the selection. A complete refresh needs the original file. A disposable cloud profile with a v18 synthetic recording retained XP, favorites and a playlist across an offline upgrade, reanalysis and restoration. This check uses only generated data in a disposable profile.

---

## Historical audit · mixed v17 and direct v18

This report covers generated MIDI studies, the published C5 sample bank and the pinned speech regression fixture. It contains only reproducible engineering results from those sources. The reference point is [90947a1](https://github.com/404MigzNotFound/LuminaKeys/commit/90947a1f1a86f342c4c611575cd693dba0904a3d). The [engine change](https://github.com/404MigzNotFound/LuminaKeys/commit/44c8dda02d65a7d3a323ba2b915bdad0af1a2cf0) and [test harness](https://github.com/404MigzNotFound/LuminaKeys/commit/b5b82cb815599b9fc697e9103e64164a06ad647f) keep inference in the browser. GitHub Pages distributes code, model weights and Yamaha samples. Development and CI use independent generated scores. The measurements assess signal processing and cannot establish subjective performance quality.

### Signal path and findings

| Priority | Reproduced behavior | Change and evidence |
| --- | --- | --- |
| High | An untagged 32 kHz stream began 34.6 ms late. A decoder already honoring a tagged copy started within 0.1 ms. | Read ID3, MPEG rate, Xing or Info frame count and the LAME-compatible fields before Web Audio takes the bytes. Compare decoded length with raw frame count. Correct only a matching untrimmed length. Unsupported or contradictory headers keep the decoder clock. |
| High | A 120 ms minimum gap combined consecutive same-key syllables. Four of eight short attacks survived at 105 and 120 ms spacing. | Check for a deep 12 ms closure on a 2 ms grid with stable neighboring pitches. Recheck attacks down to 75 ms. All eight controlled vowels survive from 105 to 160 ms spacing in each mode. Shallow amplitude modulation cannot pass the closure test. |
| High | A quiet chord member or low bass could release early as louder notes arrived. A walking bass step could retrigger its old pitch. | Follow phase, energy and decay over overlapping windows. Very weak tails require sustained support and stop at later attacks. A simultaneous fit to the sine and cosine of each competing bass pitch tests whether the old fundamental still contributes. |
| High | Vibrato could produce a separate late treble attack. Quiet inner voices could appear as isolated fragments. | Require a consistent complex trajectory through the gap, with different window widths for moving and stationary partials. A rest, level reset or fresh onset blocks the join. Keep raw predictions in Original detections. |
| Medium | An incidental passing tone shortened a chord label. Rolled bass handoffs borrowed the first chord timestamp. | End a chord at the first release among its necessary pitch classes, allowing doubles. Time a left-hand change from the actual bass attack. |
| Medium | A late model frame obscured a measured entrance. | Inspect a pitch envelope sampled every 4 ms with a frequency-dependent 24–60 ms window and corroborate the rise over 64 ms. A strong broadband onset after silence also needs early and sustained pitch support. |
| Medium | Inverted stereo could cancel in the compact verification channel. | Check block polarity before downmixing. Original and separated audio keep the same clock. Reuse a bounded spectrum buffer in the separator and avoid a temporary JS array for stereo evidence. |
| Medium | Seeking into a long note skipped its layer when warming samples. A/B could decode already cached layers again. | Warm sounding notes on seek, borrow cached entries for comparison and protect them through cancellation. |
| Medium | Under a twelve-layer budget, prefetching fifteen distinct layers evicted all three opening attacks. The old priority tracked the most recent requests. | Track up to 96 scheduled requests in playing order separately from the coverage meter. Evict the most distant unused layers first and recheck the next three on dispatch. The same browser test now retains all three opening layers within the same budget. |
| Low | A duplicated object in the evaluator could disappear from the extra count. | Count each prediction separately and report false positives, false negatives, offset error, velocity error and dynamic correlation. |

The detector normalizes the analysis copy only. The separate path runs Spleeter on stereo 44.1 kHz with 4096-sample Hann windows, a 1024-sample hop and original phase, then subtracts the aligned backing at 22.05 kHz for vocal pitch. A centered FIR feeds a continuous periodicity tracker and dynamic-programming path. Stable fractional pitches vote by distinct key for a tuning offset. At least four keys and a concentrated circular mean are required. A lone bent vowel cannot retune the score. The three interpretations operate on the measured line and local harmony. Recurring phrases can corroborate an existing instrumental attack. They cannot fill empty audio.

After the separator and vocal workers exit, Basic Pitch evaluates overlapping 30-second strides with context. The verifier checks multi-resolution partials, noise, attacks and continuity. Its offset and drift fit remains separate from codec padding. The beat grid and observed chord templates feed arrangement, hand assignment, melody, bass and accompaniment. Natural Piano adjusts dynamics, note density, overlap and releases on copies. MIDI and manually entered notes bypass audio detection. MIDI export uses the active arrangement. The sampler schedules on the audio clock, compensates graph delay and repitched attack offsets, and uses separate pedal and release groups. The roll and grading use the presentation estimate. The raw original is confined to the explicit comparison path.

### Reanalysis and data integrity

Open Practice, choose Separate vocals as appropriate, and select Reanalyze from Original. Full analysis reruns decoding, the selected models, verification and arrangement. Compare Saved and Revised at the same time, then choose Save as new version or Keep saved score. Restore previous version selects its own library entry. A section refresh takes four seconds of context on either side and replaces only attacks in the selection. It keeps the surrounding version's timebase, backing and edits. A legacy saved score and its comparison retain their decoder timeline. Full refresh opts into the new one. No schema migration, library rewrite or profile reset is required.

### Evaluation protocol

[Release checks](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52144906455) test a production build, deploy the tested directory and repeat the browser tests after checking the public HTML hash. The [extended matrix](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52144906515) separates development, held-out, long-reference and endurance jobs. A push with `[audio-lab]` in the tip message or a manual run of Extended audio regression starts it.

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run benchmark
LONG=1 npm run benchmark
SET=development npm run benchmark:extended
SET=held npm run benchmark:extended
for seconds in 30 180 300 600
do
  SECONDS_TO_TEST=$seconds npm run benchmark:endurance
done
```

Use Node 22.18+ and FFmpeg with libmp3lame. Select an installed Chromium with CHROMIUM_PATH and use CPU=1 to disable WebGL for a matched CPU run. The benchmark stores generated results under ignored test-results. The one-to-one matching tolerance remains ±90 ms with exact MIDI pitch. Timing and velocity errors are conditional on matched notes. The velocity target is the fixture's event amplitude. It does not measure hammer force. Dynamic correlation is undefined for constant velocities. The bass metric uses the historical below-MIDI-48 split, so overlapping inner voices can count as extra bass. The melody metric scores the monophonic practice part. The vocal metric separately scores the isolated recovered sung line when available. Natural Piano is compared against the full event list as a retention diagnostic. Intentional reductions count as omissions there.

### Corpus and licensing

The generated corpus includes new rhythm and pitch sequences for each split. It combines the credited CC BY 3.0 C5 samples with synthetic plucked, bowed, electronic and sung timbres, walking bass, sevenths, rolls, triplets, modulation, doubled octaves, reverb, noise and percussion. MIDI pitch, channel, onset and end times are checked before rendering. The development and held-out sets use separate contours, timing, keys and voicings but share a synthesis engine. The studies do not represent a random sample of live music. A simulated performance or synthetic choir cannot validate live playing or the intelligibility of lyrics.

The licensing review covered [MAESTRO](https://magenta.tensorflow.org/datasets/maestro), [MAPS](https://adasp.telecom-paris.fr/resources/2010-07-08-maps-database/), [MusicNet](https://zenodo.org/records/5120004), [Slakh2100](https://zenodo.org/records/4599666), [MedleyDB](https://medleydb.weebly.com/downloads.html) and [MUSDB18](https://zenodo.org/records/1117372). MAESTRO, MAPS and MedleyDB include noncommercial restrictions. Corpus metadata or an annotation license alone does not establish rights in each recorded performance or underlying composition. No third-party music corpus was downloaded or redistributed. The existing pinned speech fixture remains separate from the generated score studies.

### Matched reference results

The baseline passed 119 unit tests. The revision passes 140. For the paired comparisons, Chromium 158 ran in the same Linux cloud workspace with WebGL disabled and the same generated audio, Basic Pitch weights, Spleeter weights and MIDI event definitions. The 48 kbps non-seekable MP3 used FFmpeg 7.1.6 and LAME 3.100. The reference times include the initial rest. No target was moved to match the decoded signal.

| Source | Hits / expected, both | Extras, old → new | Full F1, old → new | Median onset ms | p95 onset ms | Mean absolute duration error ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct ballad | 27 / 27 | 0 → 0 | 1 → 1 | 7.53 → 4.08 | 25.76 → 12.52 | 65.84 → 66.38 |
| Inverted stereo swing | 33 / 33 | 3 → 0 | .9565 → 1 | 6.17 → 5.08 | 36.46 → 8.89 | 64.20 → 37.24 |
| Fast MP3, mono | 33 / 33 | 2 → 1 | .9706 → .9851 | 41.59 → 2.88 | 72.20 → 14.15 | 95.84 → 85.49 |
| Separated ballad | 27 / 27 | 0 → 0 | 1 → 1 | 7.53 → 3.27 | 48.98 → 10.79 | 74.54 → 66.04 |
| Direct 46-bar study, 92 s | 414 / 414 | 1 → 0 | .9988 → 1 | 5.90 → 4.08 | 12.06 → 10.61 | 60.16 → 58.13 |

The long study had 184/184 melody attacks and 92/92 bass attacks on both versions. Its fitted drift was −0.20 ms/min on each run. The revised full score had 56.08 ms mean absolute note-off error, .8371 velocity correlation and .9261 Natural Piano F1 against the unreduced reference. All five revised studies had exact chord labels and pitch sets at the sampled points and zero duplicate flags. The remaining short MP3 extra was an inner-voice fragment. All its expected bass attacks were recovered, but its below-48 bass F1 was .8571 because that split includes low chord tones. The duration goal of 40 ms is still missed in four of the five studies.

The first hosted run exposed a second MP3 case. Ubuntu’s LAME 3.101 beta signature has extra text between the version and the padding. The 48 kbps stream retained 35.33 ms median error there. The [follow-up](https://github.com/404MigzNotFound/LuminaKeys/commit/e5f237eae80270da57be40353ec37b18077c0788) recognizes that specific signature family while retaining the frame-chain, encoder and decoded-length checks. The release suite now requires median error below 10 ms and p95 below 30 ms for this fixture. The revised hosted measurement was 2.88 ms median and 14.15 ms p95. A stream without an identifiable encoder can still retain delay or trailing padding.

### Held-out accuracy

The second split was withheld from detector development. Each row compares the previous and revised engines on the same CPU configuration. These small studies are diagnostics. After review, they form regression cases and should no longer be treated as unseen data for subsequent tuning. The beta-header follow-up changed which streams use the existing correction on the hosted runner. The CPU comparison used production LAME signatures throughout.

| Source | Full F1, old → new | Revised precision / recall | False positive / negative | Melody F1 | Bass F1, old → new | Chord set / label | Natural Piano F1, old → new |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rubato C5 | .7660 → .7660 | .643 / .947 | 10 / 1 | 1 | .615 → .615 | .5 / .5 | .739 → .739 |
| Soul, synthetic choir and backing | .6102 → .6102 | .529 / .720 | 16 / 7 | 1 | .381 → .381 | 1 / 1 | .654 → .654 |
| Detuned ensemble | .6479 → .6479 | .489 / .958 | 24 / 1 | 1 | .778 → .778 | .5 / .5 | .667 → .667 |
| Syncopated 64 kbps stream | .8293 → .8000 | .667 / 1 | 17 / 0 | .829 | .444 → .400 | 1 / 1 | .849 → .816 |

| Source | Median ms, old → new | p95 ms, old → new | Duration error ms, old → new | Revised offset error ms | Velocity MAE | Dynamic correlation | Fragments / repeats |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Rubato C5 | 9.91 → 7.57 | 53.73 → 53.73 | 487.90 → 464.85 | 458.38 | .112 | .602 | 9 / 1 |
| Soul | 5.83 → 5.83 | 24.33 → 14.69 | 28.56 → 29.64 | 28.99 | .121 | .821 | 2 / 0 |
| Ensemble | 11.12 → 15.09 | 63.77 → 63.77 | 174.57 → 157.91 | 156.73 | .153 | .579 | 11 / 3 |
| Syncopated | 21.58 → 1.97 | 29.75 → 14.47 | 101.96 → 125.90 | 124.96 | .095 | .674 | 8 / 0 |

A wrong pitch within tolerance contributes both a false positive and a false negative. The extra count excludes these substitutions. No matched substitution in this split was exactly an octave. The recovered synthetic solo voice scored 1.0 F1 on the choir study. Its backing remained difficult, with seven misses. The C5 row shows why precise attacks alone do not ensure convincing sustain. Chord sets and labels were sampled 170 ms after each reference change. A set can disagree when independently moving notes overlap. Fitted drift on a few seconds of music is sensitive to one misaligned chord. Use the long study to assess cumulative clock error.

The stream retained 34/34 reference attacks while gaining three extras. In a diagnostic replay, masking the Lavf identifier kept the coded audio intact but prevented priming compensation. Under that condition both engines produced 14 extras. With the correction active the revised model received differently positioned analysis windows and produced 17 extras. The repeated low candidates align with percussion. A trial on synthesized signals extending the lowest-register phase gate through MIDI 47 rejected 36 of 48 isolated swept kicks but also dropped quiet fundamentals under louder octaves in all 48 corresponding tests. That change was discarded. The public held-out job used a different encoder and browser build. Its syncopated stream had 33/34 hits, 16 extras and 2.45 ms median error after the beta signature fix. These are separate measurements.

### Sound and playback

The same pinned speech, centered bass and stereo keyboard fixture gave these projection levels relative to its isolated sources. For the stereo alternatives, form a mono side signal (L − R) / 2. The second variant adds a one-pole low-pass of (L + R) / 2 at 160 Hz.

| Candidate | Speech dB | Bass dB | Stereo |
| --- | ---: | ---: | --- |
| Side only | −59.85 | −72.31 | Collapsed |
| Side plus low center | −25.31 | −3.72 | Collapsed |
| Local Spleeter | −39.76 | −0.015 | Two output channels |

The separated reference retained all 12 keyboard and bass attacks. A low speech projection does not guarantee clean singing removal. Spleeter and its ONNX runtime occupy about 49 MiB on disk. CREPE and SPICE target single-fundamental tracking. A separate monophonic network would still need source isolation and polyphonic analysis. Demucs, MDX and alternative piano models were considered at the architecture level. No equivalent browser build with verified weights, memory budget and an independently measured advantage was established for this release. There is no measured ranking of those models here.

All 84 pitched layers and 41 effects decoded. The raw attack range was 26.50–36.15 ms at 48 kHz. After trimming, 2.00–7.56 ms remained. The scheduling path compensates the measured hammer offset at the actual playback rate. The absolute tuning deviation after corroboration by the second and third partials was 5 cents median, 15 cents p95 and 23 cents maximum. The bank retains its stretch. No sample was retuned from a low-energy fundamental. Per-layer scans include channel energy, correlation, threshold decay, crest and final-window energy. Stereo energy ratios ranged from −13.25 to +7.06 dB, and channel correlation from −.828 to +.776. Threshold decay ranged from 3.60 to 15.92 s. These are measurements of the recordings, independent of key-up damping.

The 61-key simultaneous command through the normal polyphony limit measured .9354 peak before comparison normalization, zero clipped samples and zero fallback calls in both versions. The probe measures a mono monitor mix. It does not claim 61 simultaneous live voices or guarantee inaudible transitions. Effects peaked at .5358 or less. Cold fetch, constrained caches and network failure can still trigger nearby-layer substitution. Room, velocity crossfades, resonance, release noises, pedal depth and voice priority remain part of the existing sample engine.

The graph delay was 5.99 ms. Across 21 speeds from 0.25× to 1.25× in 0.05× steps, the largest discrepancy at the presentation-clock sample was 2.18 → 1.89 ms. The worst difference against the advancing render clock **after** drawing was 33.35 → 52.51 ms under variable CPU contention. These use different clocks. Neither measures photons or speaker latency. The latter can exceed one frame, so a 16.67 ms guarantee and sustained 60 FPS remain unverified. The browser suite exercises seeks, pause and resume, practice, an explicit original comparison, isolated piano routing, simulated microphone and MIDI input, file export, revision comparison, offline reload and touch interaction with CPU throttling.

### Runtime and coverage

The [first endurance matrix](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52143622780) used independent GitHub-hosted Linux runners. Each job fed the same detector a corrupt file, silence, a cancelled analysis and a full 22.05 kHz generated WAV. The browser used a 390 × 844 touch viewport and a 2 GB device-memory hint. A hint selects the low-memory code path without imposing a RAM cap. The last-attack check verifies that processing reached the end. Event counts in this table include every output, including any false positives.

| Input seconds | Output attacks | Last attack s | Processing s | Peak sampled JS heap MiB |
| ---: | ---: | ---: | ---: | ---: |
| 30 | 144 | 29.666 | 41.419 | 23.1 |
| 180 | 862 | 179.707 | 238.827 | 61.1 |
| 300 | 1,437 | 299.707 | 394.725 | 66.6 |
| 600 | 2,874 | 599.661 | 793.067 | 108.9 |

The [second matrix](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52144906515) includes the beta encoder fix and stricter timing checks. The 92-second study took 123.53 s with a sampled page heap of 135.2 MiB there. The matched CPU comparison took 420.61 → 355.54 s, with 137.9 → 137.6 MiB peak sampled JS heap. These are single runs with competing jobs, so they cannot establish a speedup. The heap probe samples about every 40 ms and on progress. It can miss peaks, worker allocations, native audio, WASM and GPU memory. A separate 30-second CPU run in the cloud took 82.17 s and reported 22.8 MiB page JS. Sampling only the launched Chromium processes every 500 ms with Linux psutil yielded 674.1 MiB peak summed proportional set size and 1,018.5 MiB summed resident set size over 180 observations. The latter double counts shared pages. To repeat, run the 30-second command with CPU=1 and poll the Chromium children of the test process, summing memory_full_info().pss and memory_info().rss for each snapshot. These totals include Chromium itself, and sampling can miss very brief peaks.

Changes to the separator reuse the input spectrogram after each inference. The existing worker sequence releases the separator before the pitch network starts. The browser still decodes whole files. Mixed mode needs a second decode at the vocal analysis rate. Long separation can exceed available memory on a physical phone. Desktop and throttled touch tests use headless Chromium. Neither physical MIDI and audio hardware nor other browser engines were tested in this round.

The release workflow checks cache pressure using the real Yamaha layers, retains all previous gates and adds timing checks for the fast MP3, swing and mixed cases. The larger suite adds separate note, lead and timing floors for the generated partitions. A pass does not imply that the aspirational musical targets have been met. Common remaining errors include percussion classified as low keys, partials of loud octaves obscuring quiet notes, fragmented sustains, uncertain inversions and weak harmony behind a correctly recovered lead. No critical data-loss issue was reproduced.
