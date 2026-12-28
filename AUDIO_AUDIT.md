# Lumina Keys audio audit

## Extra notes, sustained keys and timing · mixed v41 and direct v40

The baseline is [7c5a7d9](https://github.com/404MigzNotFound/LuminaKeys/commit/7c5a7d9434f6c317ecbace7ecee4c7cdf1927d8c), mixed v39 and direct v38. I used separate builds and fresh Chromium profiles with the same models, bank and reference scores. The studio still works locally and offline. **Reanalyze from Original** creates a comparison so you can keep the old version and any edits.

### What caused the extra sounds

| Symptom | Evidence and change |
| --- | --- |
| A high key over a bass note | Some detector candidates followed the same string through the alleged strike and release. The verifier checks the pitch, phase and level ratio on both sides of each boundary. For a buried bass fundamental it fits string stretch from odd partials. If another held key masks a harmonic, the verifier checks when that key began and ended. Independent tuning, a separate rise or a different release can preserve a real doubling. |
| A brief key under a sustained sound | A sliding transient sometimes borrowed evidence from a ringing voice. The short-window test looks for a stable fundamental and a separate rise in its upper bands. A mixed recording must fail these checks in both the accompaniment and original. Original detections remain available for review. |
| A choked bass | Balanced sometimes ended the bass as soon as a higher passing note began. It now retains a measured decay that outlasts the passing note. It still makes room for repeated strikes. |
| Uneven spacing | A noisy pulse on a beat could move an isolated weak onset by 9 ms. The onset correction no longer reads the beat grid and ignores noisy pulses. For gradual direct attacks, the verifier traces the fundamental and a second partial back to the measured rise. It checks for a valley before moving a repeated strike. |
| An unexpected speed change | Passive loops could count expired targets as failed playing attempts. Adaptive speed now requires input. A timed lesson’s 0.70× setting and adaptive rates stay with that performance. Selecting another song restores the manual rate. Switching parts or entering Wait reads the current playback position before rebuilding the queue. |
| A burst after a stalled poll | Expired strikes were already skipped, but overdue releases and pedal changes could trigger several mechanical and resonance samples together. Events over 30 ms late now restore damping silently. Timely key-up, pedal and resonance audio is unchanged. |

### Matched studies

Each generated recording has a MIDI round-trip check. An attack can match one reference of the same pitch within the stated window. Natural means Natural Piano at Balanced density, scored against every original note. The melody metric uses the extracted line. Bass compares keys below MIDI 48 with the reference bass. Solo controls are checked separately. A lower extras count can come from an onset falling inside the window.

The historical 356 notes are part of the 839. A fresh baseline gave 29 extras and six misses in Full at 90 ms on that subset. The earlier 38 and eight counts predate this baseline. The separate 108-note recital and five new performances with 390 notes are outside the 839. I froze the new scores and harness before evaluating the changes and kept their results out of tuning. Two new performances cross the 30-second analysis boundary.

Each count column gives hits, extras and misses. The three rates are precision, recall and F1 in percent, pooled by note. The last column gives extra attacks per minute after the change.

| Notes | Part | ms | Before counts | Before rates | After counts | After rates | Extra/min |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 356 | Full | 90 | 350 / 29 / 6 | 92.35 / 98.31 / 95.24 | 350 / 24 / 6 | 93.58 / 98.31 / 95.89 | 21.23 |
| 356 | Full | 50 | 342 / 37 / 14 | 90.24 / 96.07 / 93.06 | 343 / 31 / 13 | 91.71 / 96.35 / 93.97 | 27.42 |
| 356 | Balanced | 90 | 332 / 19 / 24 | 94.59 / 93.26 / 93.92 | 332 / 16 / 24 | 95.40 / 93.26 / 94.32 | 14.15 |
| 356 | Balanced | 50 | 324 / 27 / 32 | 92.31 / 91.01 / 91.65 | 325 / 23 / 31 | 93.39 / 91.29 / 92.33 | 20.35 |
| 356 | Melody | 90 | 165 / 0 / 10 | 100.00 / 94.29 / 97.06 | 165 / 0 / 10 | 100.00 / 94.29 / 97.06 | 0.00 |
| 356 | Melody | 50 | 164 / 1 / 11 | 99.39 / 93.71 / 96.47 | 165 / 0 / 10 | 100.00 / 94.29 / 97.06 | 0.00 |
| 356 | Bass | 90 | 70 / 9 / 0 | 88.61 / 100.00 / 93.96 | 70 / 8 / 0 | 89.74 / 100.00 / 94.59 | 7.08 |
| 356 | Bass | 50 | 65 / 14 / 5 | 82.28 / 92.86 / 87.25 | 65 / 13 / 5 | 83.33 / 92.86 / 87.84 | 11.50 |
| 839 | Full | 90 | 816 / 90 / 23 | 90.07 / 97.26 / 93.52 | 816 / 74 / 23 | 91.69 / 97.26 / 94.39 | 23.69 |
| 839 | Full | 50 | 802 / 104 / 37 | 88.52 / 95.59 / 91.92 | 806 / 84 / 33 | 90.56 / 96.07 / 93.23 | 26.89 |
| 839 | Balanced | 90 | 779 / 66 / 60 | 92.19 / 92.85 / 92.52 | 779 / 52 / 60 | 93.74 / 92.85 / 93.29 | 16.64 |
| 839 | Balanced | 50 | 765 / 80 / 74 | 90.53 / 91.18 / 90.86 | 769 / 62 / 70 | 92.54 / 91.66 / 92.10 | 19.84 |
| 839 | Melody | 90 | 401 / 0 / 21 | 100.00 / 95.02 / 97.45 | 401 / 0 / 21 | 100.00 / 95.02 / 97.45 | 0.00 |
| 839 | Melody | 50 | 399 / 2 / 23 | 99.50 / 94.55 / 96.96 | 401 / 0 / 21 | 100.00 / 95.02 / 97.45 | 0.00 |
| 839 | Bass | 90 | 152 / 38 / 0 | 80.00 / 100.00 / 88.89 | 152 / 30 / 0 | 83.52 / 100.00 / 91.02 | 9.60 |
| 839 | Bass | 50 | 146 / 44 / 6 | 76.84 / 96.05 / 85.38 | 146 / 36 / 6 | 80.22 / 96.05 / 87.43 | 11.52 |
| 108 | Full | 90 | 106 / 10 / 2 | 91.38 / 98.15 / 94.64 | 106 / 10 / 2 | 91.38 / 98.15 / 94.64 | 18.97 |
| 108 | Full | 50 | 104 / 12 / 4 | 89.66 / 96.30 / 92.86 | 106 / 10 / 2 | 91.38 / 98.15 / 94.64 | 18.97 |
| 108 | Balanced | 90 | 104 / 9 / 4 | 92.04 / 96.30 / 94.12 | 104 / 9 / 4 | 92.04 / 96.30 / 94.12 | 17.07 |
| 108 | Balanced | 50 | 102 / 11 / 6 | 90.27 / 94.44 / 92.31 | 104 / 9 / 4 | 92.04 / 96.30 / 94.12 | 17.07 |
| 108 | Melody | 90 | 48 / 0 / 0 | 100.00 / 100.00 / 100.00 | 48 / 0 / 0 | 100.00 / 100.00 / 100.00 | 0.00 |
| 108 | Melody | 50 | 46 / 2 / 2 | 95.83 / 95.83 / 95.83 | 48 / 0 / 0 | 100.00 / 100.00 / 100.00 | 0.00 |
| 108 | Bass | 90 | 16 / 4 / 0 | 80.00 / 100.00 / 88.89 | 16 / 4 / 0 | 80.00 / 100.00 / 88.89 | 7.59 |
| 108 | Bass | 50 | 16 / 4 / 0 | 80.00 / 100.00 / 88.89 | 16 / 4 / 0 | 80.00 / 100.00 / 88.89 | 7.59 |
| 390 | Full | 90 | 366 / 48 / 24 | 88.41 / 93.85 / 91.04 | 366 / 45 / 24 | 89.05 / 93.85 / 91.39 | 24.71 |
| 390 | Full | 50 | 365 / 49 / 25 | 88.16 / 93.59 / 90.80 | 365 / 46 / 25 | 88.81 / 93.59 / 91.14 | 25.25 |
| 390 | Balanced | 90 | 361 / 39 / 29 | 90.25 / 92.56 / 91.39 | 361 / 36 / 29 | 90.93 / 92.56 / 91.74 | 19.76 |
| 390 | Balanced | 50 | 360 / 40 / 30 | 90.00 / 92.31 / 91.14 | 360 / 37 / 30 | 90.68 / 92.31 / 91.49 | 20.31 |
| 390 | Melody | 90 | 222 / 1 / 0 | 99.55 / 100.00 / 99.78 | 222 / 1 / 0 | 99.55 / 100.00 / 99.78 | 0.55 |
| 390 | Melody | 50 | 222 / 1 / 0 | 99.55 / 100.00 / 99.78 | 222 / 1 / 0 | 99.55 / 100.00 / 99.78 | 0.55 |
| 390 | Bass | 90 | 48 / 17 / 0 | 73.85 / 100.00 / 84.96 | 48 / 17 / 0 | 73.85 / 100.00 / 84.96 | 9.33 |
| 390 | Bass | 50 | 48 / 17 / 0 | 73.85 / 100.00 / 84.96 | 48 / 17 / 0 | 73.85 / 100.00 / 84.96 | 9.33 |

At 90 ms the following counts show unmatched octave substitutions, fragments inside a held key and extra repeated strikes. Some extra strikes fit more than one category. An additional octave over an otherwise matched note counts as an extra, so a zero in the first position can coexist with harmonic errors.

| Notes | Full | Balanced | Melody | Bass | Chord accuracy |
| ---: | --- | --- | --- | --- | ---: |
| 356 | 0/10/3 → 0/9/3 | 0/10/3 → 0/9/3 | 0/0/0 → 0/0/0 | 0/0/1 → 0/0/1 | 87.10% → 87.10% |
| 839 | 0/20/3 → 0/18/3 | 0/20/3 → 0/18/3 | 0/0/0 → 0/0/0 | 0/2/1 → 0/2/1 | 78.21% → 78.21% |
| 108 | 0/0/1 → 0/0/1 | 0/0/1 → 0/0/1 | 0/0/0 → 0/0/0 | 0/0/0 → 0/0/0 | 81.25% → 81.25% |
| 390 | 0/17/8 → 0/14/6 | 0/17/8 → 0/14/6 | 0/0/0 → 0/0/0 | 0/2/1 → 0/2/1 | 58.33% → 58.33% |

No file lost a previously matched reference or gained extras at either tolerance on any of the four paths or the two solo controls. These are the per-file changes in extras at 90 ms. Unlisted files had unchanged counts at that tolerance.

| Study | Full | Balanced |
| --- | ---: | ---: |
| chamber | 2 → 1 | 0 → 0 |
| pedal-study | 6 → 5 | 4 → 3 |
| plucked | 2 → 0 | 2 → 0 |
| vowel-pairs | 2 → 1 | 1 → 1 |
| reserve-keys | 4 → 3 | 4 → 3 |
| reserve-vocal | 5 → 4 | 1 → 0 |
| reserve-pickup | 1 → 0 | 1 → 0 |
| reserve-pulse | 8 → 6 | 7 → 5 |
| broken-sixths | 3 → 2 | 3 → 2 |
| modulating-strings | 6 → 5 | 4 → 3 |
| high-vowels | 8 → 7 | 5 → 4 |
| steady-density | 3 → 0 | 3 → 0 |
| lanterns | 25 → 22 | 19 → 16 |

### Timing and tradeoffs

I matched the same-pitch attacks at 90 ms and compared the gaps between lead notes, excluding gaps shorter than 100 ms and simultaneous chord members. Local speed error is the absolute difference between the ratio of reference spacing to detected spacing and 1. Drift is the change in signed onset error from the first to last matched lead. The figures describe the timing of transcribed notes, independent of the playback rate. Full and Balanced had zero lead ratios below 0.55 or above 1.8 and zero attacks inside annotated rests with 90 ms margins, on both versions.

| Performance | Worst local speed error | Worst lead gap error, ms | Drift, ms |
| --- | ---: | ---: | ---: |
| Steady pulse with increasing density | 6.17% → 6.17% | 7.27 → 7.27 | 13.48 → 13.48 |
| Quiet keys | 1.56% → 1.56% | 9.92 → 9.92 | 1.39 → 1.39 |
| Pocket, steady with half-time drums | 3.22% → 3.22% | 9.87 → 9.87 | 11.37 → 11.37 |
| Changing pulse | 31.64% → 18.60% | 68.89 → 49.85 | 30.10 → 30.10 |
| Chamber | 22.58% → 5.41% | 44.57 → 27.69 | 8.89 → 8.89 |
| Modulating strings | 6.65% → 5.12% | 22.13 → 33.06 | 30.70 → 0.70 |
| String trio | 7.18% → 6.64% | 39.80 → 42.34 | 37.34 → −12.66 |
| Silk | 10.16% → 10.16% | 40.48 → 40.44 | 20.91 → 0.91 |

The 839-note set’s worst lead spacing error fell from 68.89 to 51.28 ms. Full onset mean absolute error fell from 10.85 to 9.79 ms and Balanced from 10.86 to 9.75 ms. Worst same-role spacing across all parts stayed at 71.18 ms. The fresh set reached 98.47 ms in an inner part. Two string performances had larger individual spacing errors even as worst local speed error and absolute drift fell. Full duration error rose from 95.18 to 95.20 ms on the 839 and from 94.59 to 95.30 ms on the 390. Balanced duration error fell from 87.71 to 87.47 ms and from 98.44 to 94.47 ms respectively. Beat estimation remains fallible. No uniform tempo or time stretching was applied.

### What I kept and rejected

The first bass check reduced Full extras on the 839 from 90 to 89. Checking the sliding transients brought the count to 77 and testing short partials to 75. Widening the partial tolerance in a diagnostic pass gave no further verified gain. I rejected the first gradual-rise trial because it separated a high partial from a chord in the arrangement, adding an extra Balanced attack in the chamber study. The final check requires a previously sounding octave that dies away while the third and fifth partials stay linked. This removed the regression and brought Full extras to 74. Tests retain separately tuned keys and independent releases.

There is no demonstrated 99–100% result. In particular the 390-note set still has 17 extra bass detections. Dense accompaniment, overlapping voices and weak releases can produce both extra and missing notes. The same-pitch checks cannot tell whether a pianist would choose the same part reduction. The five new recordings are now published test material and should be excluded from future blind studies.

### Local recording and piano output

These are signal measurements. I used fresh localhost profiles with external requests blocked, the same complete 164.98-second recording and the default Balanced arrangement with Auto-play, Piano and 1.00×. I captured the C5 mix after the limiter, recorded note IDs, release IDs, buffer starts, effects and clock readings, and checked the score against each scheduled key. Analysis and playback ran locally. The private recordings, score data, samples and traces are excluded from this repository.

| Stage | Before | After |
| --- | ---: | ---: |
| Original detections | 1,984 | 1,984 |
| Full / Balanced | 1,167 / 988 | 1,162 / 984 |
| Melody / Bass / Chords controls | 374 / 292 / 501 | 374 / 290 / 498 |
| Separate tracked lead | 313 | 313 |
| Balanced releases shortened by over 60 ms from Full | 47 | 45 |
| Scheduled Balanced attacks / matching key-ups | 988 / 988 | 984 / 984 |
| Late sustained layers / missing samples / fallback strikes / clipped samples | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |

The first count difference appeared in instrumental verification. Three of the four removed Balanced attacks carried an uncertain label. The fourth had initially been accepted. None showed a stable independent strike in the new two-signal check. Raw pitches, timing and durations and the tracked vocal notes were unchanged. Five retained Balanced attacks moved by at most 9 ms. Four retained keys gained more than 30 ms of sustain and none lost that much. Every arranged pitch and onset existed in Full. Proximity to a raw candidate alone cannot unambiguously identify the origin of a merged or recovered note.

Both revised runs produced identical arrangements and 984 distinct C5 attacks. The baseline started 1,156 sustained layers. The revised runs started 1,152 and 1,134. Velocity blends can vary with sample availability. Grouping layers by pitch and scheduled time gave exactly one group per intended key with zero extra groups. Key releases, resonance and pedal sounds were logged separately. The absolute post-limiter peaks were 0.500 before and 0.502–0.503 after. There were no backward clock readings, rate changes or bunched scheduled intervals. Relative scheduled spacings and releases agreed with the score to within 0.001 ms. This checks Web Audio scheduling. Speaker latency and the audible prominence of a tail remain unmeasured.

I aligned the separate piano performance by local spectral landmarks and compared visible key bars around the mapped attacks. Of 966 and 962 Balanced attacks with nearby visible bars, 451 and 448 shared the same register and key. A further 364 and 363 shared only a pitch class. The other performance uses different voicings and phrasing. The comparison cannot label a particular removal correct or establish accuracy on this recording. No subjective listening score was assigned.

### Playback and endurance

TypeScript, production packaging and 258 unit tests passed. The Chromium suite covered desktop and emulated touch, including the timed lesson followed by a different song, rapid seeks, visibility recovery, loop wrap, pitch and onset checks, repeat imports, A/B playback, saved revisions, MIDI, editing, microphone input and offline reload.

The 30, 180, 300 and 600 second generated performances matched all 135, 810, 1,350 and 2,700 reference attacks at both tolerances. The ten-minute fit drifted −0.01 ms per minute. Full 1.00× playback on the revised transport ended with no backwards readings, missing samples, pending work or active voices at every length. These long playback runs preceded the last transcription refinements. The transcription checks were repeated after the timing change. The memory hint was 2 GiB and the requested V8 old-space limit was 384 MiB. Neither constrains all browser memory.

The isolated reference benchmark passed. The four short studies matched 27, 33, 33 and 27 attacks with no extras or misses. The 92-second study matched 414 of 414, with 4.78 ms onset error, 13.95 ms duration error and −0.20 ms/min fitted drift. The bank stress test had zero clipped samples or fallback strikes.

The contact sweep measures the first rendered sample above 2.5% of peak relative to the requested attack, then the delay until the key lights up. It used all 21 speeds in steps of 0.05× from 0.25× through 1.25×. At normal CPU speed the attack difference ranged from −1.80 to +1.38 ms and the highlight lag from 14.16 to 36.10 ms. With 6× throttling the ranges were −10.49 to +1.12 ms and 13.73 to 46.79 ms. All 42 trials used sampled audio without fallback.

### Frame budget

The strict full-frame test failed on both builds. I used the same 15.43-second MIDI, 6× Chromium CPU throttling, 1280×800 desktop and 390×844 touch display at DPR 2. Each profile started cold and played through twice more. I ran each timing test alone after the transcription jobs ended. Worker FPS counts moving paints. UI FPS counts animation callbacks. The values below are baseline → revised.

| Profile | Roll FPS | UI FPS | Missed roll refreshes | Missed UI refreshes | Late sampled starts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop cold | 57.48 → 59.04 | 55.10 → 57.74 | 39 → 15 | 78 → 36 | 1 → 0 |
| Desktop warm 1 | 58.78 → 59.42 | 59.10 → 58.51 | 19 → 9 | 14 → 25 | 0 → 0 |
| Desktop warm 2 | 60.00 → 59.61 | 59.56 → 59.04 | 0 → 6 | 7 → 16 | 0 → 0 |
| Touch cold | 59.29 → 56.86 | 58.01 → 56.15 | 11 → 49 | 31 → 61 | 0 → 0 |
| Touch warm 1 | 57.82 → 58.38 | 58.18 → 58.56 | 34 → 25 | 29 → 23 | 0 → 0 |
| Touch warm 2 | 59.03 → 57.95 | 58.50 → 58.75 | 15 → 32 | 24 → 20 | 0 → 0 |

The six revised runs had 18 long tasks, down from 22. Estimated missed roll refreshes increased from 118 to 136, with one cold touch gap of 266.7 ms. Roll motion errors over 8 ms increased from one to three. Estimated missed UI refreshes fell from 183 to 181. These results are host-dependent. The worker and visual quality settings are unchanged. A visual stall can still make steady audio look uneven.

The short check measured 59.11 FPS on desktop and 58.91 on touch, missing the 59 FPS floor on touch. Both had zero late starts. With the presentation-clock observer enabled in a separate six-run test, median roll lead was 8.00–8.20 ms. The change between the beginning and end of a performance ranged from −2.23 to +0.76 ms, but short stalls produced up to 218.14 ms of instantaneous error on touch. One cold desktop layer started with no scheduling lead. The six instrumented runs also failed the strict gate. Stable 60 FPS at 6× remains unresolved.

Forcing the main-window canvas fallback for the same six runs yielded 14.11–19.81 moving FPS with 876 long tasks. It failed the same gate despite zero late sample starts. I kept the worker path and did not lower the frame requirements or visual detail.

### Reproduce the comparison

Use the [development setup](docs/development.md#build-and-deploy) with Node 24, Chromium and FFmpeg. Give each checkout the same prepared audio assets and dependencies. The commands copy the three revised harness files into the baseline checkout without changing its engine. The trace commands are for generated recordings only.

```sh
npm ci
npm run build
npx playwright install chromium
git worktree add --detach ../baseline 7c5a7d9434f6c317ecbace7ecee4c7cdf1927d8c
cp tests/{corpus,lab,paired}.mjs ../baseline/tests/
cp -R public/. ../baseline/public/
ln -s "$PWD/node_modules" ../baseline/node_modules
npm test
npm run test:browser
for set in all recital sessions
do
  (cd ../baseline && CPU=1 TRACE_GENERATED=1 SET="$set" node tests/lab.mjs)
  CPU=1 TRACE_GENERATED=1 SET="$set" node tests/lab.mjs
  SET="$set" node tests/paired.mjs ../baseline/test-results
done
CPU=1 LONG=1 CONTACT_SWEEP=1 npm run benchmark
for n in 30 180 300 600
do
  CPU=1 HEAP_MIB=384 PLAY_THROUGH=1 SECONDS_TO_TEST="$n" node tests/endurance.mjs
done
npm run benchmark:frames
COMPLETE=1 npm run benchmark:frames
COMPLETE=1 CLOCK_PROBE=1 npm run benchmark:frames
COMPLETE=1 LOCAL_ROLL=1 npm run benchmark:frames
```

## Attack verification and Natural Piano dynamics · mixed v39 and direct v38

The comparison starts at [4a954ab](https://github.com/404MigzNotFound/LuminaKeys/commit/4a954ab814e18bb3d4476b15dccbd078da801e2c). Both engines used the same models, Yamaha bank, fixtures, MIDI labels and matching code in separate cloud Chromium profiles. These studies measure transcription against known notes. A pianist can make different voicing choices, so the Natural results show which original notes survive arrangement. They cannot grade artistry.

### What changed

**Attacks.** The detector sometimes reported both a string and one of its harmonics. This could survive earlier checks when the lower note arrived a few milliseconds later, its fundamental was weak or the verifier had just joined short detections. The final pass looks on both sides of an onset. It measures tuning, relative phase, amplitude and the ends of both sounds. Evidence for a separate attack includes its own partials, a different entrance, independent movement or a longer release. For a weak fundamental under a loud second partial, fit string stretch from the odd harmonics and require the even ones to follow the same curve. The checks must agree in the separated signal and the original when both are supplied. Original detections retain the candidates.

**Quiet entrances.** In a direct recording, the beginning of a slowly swelling key could be discarded as a short fragment. The verifier uses a discarded onset or an ensemble entrance as a search hint. It requires a quiet lead-in, a measured rise at a second resolution, harmonic support and phase continuity through the later detection. The corrected onset stays after the previous release and keeps the original end time. No timing grid is imposed.

**Dynamics.** The voice tracker already measured syllable RMS relative to the 90th percentile of strong frames. Mapping the square root of that ratio into a 0.66–0.90 detection range and passing it through another set of velocity limits erased much of the contrast. The measured ratio now travels separately from confidence. Natural Piano maps its logarithm to touch, follows adjacent phrases and makes small changes at beat accents, chord entrances, peaks, breaths and near-identical repetitions. Instruments use narrow-band power relative to their own register. Accompaniment follows the lead more quietly when they coincide. The performance pass leaves attack times and pitches intact.

**Articulation and hands.** Retain short stepwise connections, lift ahead of a leap and leave room for a repeated hammer to reset. The new articulation pass can shorten a connected key by up to 24 ms. Hand balancing counts simultaneous keys under an inner sustain. Sequential melody notes can reuse a finger. Fingering is recalculated after reduction for Minimal and Balanced while preserving explicit assignments. The heuristic cannot guarantee that every passage is playable. Detailed keeps its existing hand distribution.

**Pedal and samples.** For fresh unedited audio, Natural can catch a releasing harmony if its pitch band is still decaying over a low voice. A bass change, semitone clash, repeated key, new sung attack or chord boundary can end or veto the gesture. Partial depth lengthens the tail. Full depth holds the string until lift or a new hammer on that channel. Seeking drops superseded pedal voices. A comparison clip reserves samples ringing across its start, without rewriting key-up times. Explicit CC64 remains authoritative. Older analyses and manual edits bypass the new expression and pedal inference. Use **Reanalyze from Original** to compare a separate revision.

The shipped C5 has four velocities per sampled root and no alternate takes in this bank. No replacement set was independently verified. When capacity permits, scheduled keys cross a ±0.037 velocity interval with a smooth equal-power blend. Key-up strength follows the held duration and the release envelope varies gradually with register. Stereo routing, room, resonance samples, compressor, ceiling and cache budgets remain in place. Repeated strikes can still use the same recording. A different blend or velocity does not create a new take.

### Notes, chords and errors

No previously matched note was lost in any file at either tolerance in Full, Natural, melody, bass or either solo control. There was no increase in per-file extras on those paths. The matcher consumes each equal-pitch attack at most once. Precision, recall and F1 below are pooled. The published melody follows the extracted line and the bass measure compares keys below MIDI 48 with the reference bass. These are distinct from the solo controls. The 356 references are a subset of the 839.

| Set | Part | Window | F1 before → after | Hits / extra / missed after | Precision / recall after | Extras per min after |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 356 | Full | 90 ms | 94.32% → 95.24% | 350 / 29 / 6 | 92.35% / 98.31% | 25.66 |
| 356 | Full | 50 ms | 92.16% → 93.06% | 342 / 37 / 14 | 90.24% / 96.07% | 32.73 |
| 356 | Natural | 90 ms | 93.37% → 93.92% | 332 / 19 / 24 | 94.59% / 93.26% | 16.81 |
| 356 | Natural | 50 ms | 91.11% → 91.65% | 324 / 27 / 32 | 92.31% / 91.01% | 23.89 |
| 356 | Melody | 90 ms | 96.47% → 97.06% | 165 / 0 / 10 | 100.00% / 94.29% | 0.00 |
| 356 | Melody | 50 ms | 95.88% → 96.47% | 164 / 1 / 11 | 99.39% / 93.71% | 0.88 |
| 356 | Bass | 90 ms | 93.33% → 93.96% | 70 / 9 / 0 | 88.61% / 100.00% | 7.96 |
| 356 | Bass | 50 ms | 86.67% → 87.25% | 65 / 14 / 5 | 82.28% / 92.86% | 12.39 |
| 839 | Full | 90 ms | 92.71% → 93.52% | 816 / 90 / 23 | 90.07% / 97.26% | 28.81 |
| 839 | Full | 50 ms | 90.89% → 91.92% | 802 / 104 / 37 | 88.52% / 95.59% | 33.29 |
| 839 | Natural | 90 ms | 91.90% → 92.52% | 779 / 66 / 60 | 92.19% / 92.85% | 21.13 |
| 839 | Natural | 50 ms | 90.01% → 90.86% | 765 / 80 / 74 | 90.53% / 91.18% | 25.61 |
| 839 | Melody | 90 ms | 97.21% → 97.45% | 401 / 0 / 21 | 100.00% / 95.02% | 0.00 |
| 839 | Melody | 50 ms | 96.48% → 96.96% | 399 / 2 / 23 | 99.50% / 94.55% | 0.64 |
| 839 | Bass | 90 ms | 88.12% → 88.89% | 152 / 38 / 0 | 80.00% / 100.00% | 12.16 |
| 839 | Bass | 50 ms | 84.64% → 85.38% | 146 / 44 / 6 | 76.84% / 96.05% | 14.08 |
| 108 | Full | 90 ms | 94.64% → 94.64% | 106 / 10 / 2 | 91.38% / 98.15% | 18.97 |
| 108 | Full | 50 ms | 91.96% → 92.86% | 104 / 12 / 4 | 89.66% / 96.30% | 22.76 |
| 108 | Natural | 90 ms | 94.12% → 94.12% | 104 / 9 / 4 | 92.04% / 96.30% | 17.07 |
| 108 | Natural | 50 ms | 91.40% → 92.31% | 102 / 11 / 6 | 90.27% / 94.44% | 20.87 |
| 108 | Melody | 90 ms | 100.00% → 100.00% | 48 / 0 / 0 | 100.00% / 100.00% | 0.00 |
| 108 | Melody | 50 ms | 93.75% → 95.83% | 46 / 2 / 2 | 95.83% / 95.83% | 3.79 |
| 108 | Bass | 90 ms | 88.89% → 88.89% | 16 / 4 / 0 | 80.00% / 100.00% | 7.59 |
| 108 | Bass | 50 ms | 88.89% → 88.89% | 16 / 4 / 0 | 80.00% / 100.00% | 7.59 |

On 187.46 seconds of generated studies, weighted chord-label agreement went from 76.92% to 78.21%. Mean beat error fell from 41.65 to 41.13 ms. Mean absolute tempo error went from 7.21 to 7.14 BPM. The historical subset had 87.10% chord agreement, up from 83.87%. On the separate 108-note recital set, chord agreement stayed at 81.25%. That set includes a sampled piano waltz, strings, vocal response and plucked sequence with different recording rates and encodings. Its Full score improved only at the tighter tolerance.

| 839 references | Window | Octave substitutions | Sustain fragments | Near repeats | Onset MAE, ms | Duration MAE, ms | Release MAE, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 90 ms | 0 | 22 → 20 | 5 → 3 | 10.99 → 10.85 | 95.42 → 95.18 | 94.86 → 94.71 |
| Full | 50 ms | 4 → 3 | 34 → 30 | 21 → 17 | 9.89 → 9.93 | 95.22 → 94.86 | 94.82 → 94.52 |
| Natural | 90 ms | 0 | 20 | 5 → 3 | 11.00 → 10.86 | 87.97 → 87.71 | 87.25 → 87.09 |
| Natural | 50 ms | 3 → 2 | 32 → 30 | 21 → 17 | 9.86 → 9.90 | 86.84 → 86.47 | 86.41 → 86.11 |
| Melody | 90 ms | 0 | 0 | 1 → 0 | 9.38 → 9.24 | 15.47 → 15.54 | 16.89 → 16.95 |
| Melody | 50 ms | 0 | 1 → 0 | 4 → 2 | 8.99 → 9.03 | 15.44 → 15.53 | 16.65 → 16.82 |
| Bass | 90 ms | 0 | 2 | 1 | 12.80 | 76.46 | 75.26 |
| Bass | 50 ms | 2 | 7 | 7 | 10.85 | 75.94 | 75.91 |

A wrong octave here means a missed reference paired with a simultaneous spare strike exactly 12 semitones away. An extra octave above a **matched** note remains a false positive. Fragment and repeat diagnostics can overlap. At 90 ms there were five wrong-pitch pairings in Full, down from six. Natural velocity MAE over matches changed from 0.1032 to 0.1021, and from 0.1567 to 0.1542 on recital. Full velocity MAE was 0.1176 and 0.1178 across the 28 files. The verifier changed which attacks are in that comparison.

### Iterations and stopping point

1. Testing simultaneous string partials and the inharmonic bass series removed nine extras on the 839 notes at 90 ms with 814 matches retained. Full F1 rose from 92.71% to 93.19%.
2. A short rise probe improved onset MAE from 10.99 to 10.91 ms with no change in those counts. A 61–79 ms probe with phase tracking recovered two late string entrances. A trial protecting every harmonic when its octave had energy left two additional guitar ghosts. Fourth and sixth partials are common in a bass tone. Restricting this extra veto to the fifth harmonic gave 816 matches, 92 extras and 23 misses.
3. On the direct recordings, a diagnostic rule for a quiet upper note over a harmonic parent would have rejected 22 extras **and 13 real notes**. Requiring weak second and third partials still endangered three matches to remove six extras. Both shortcuts were rejected. Even a weak onset can be a genuine chord tone discovered late.
4. A further direct-recording check follows the fifth partial through both boundaries of an interior fragment. A competing third partial can come from another key a twelfth above the parent. Require the other key and independent phase movement. This removed two more string ghosts without a paired loss.

The remaining 23 misses at 90 ms included ten backing voices and thirteen harmony notes. Some have no nearby same-pitch detector candidate. Others have only late fragments. The 90 extras still include ambiguous bass overtones, percussion and chord fragments. **Full F1 is 93.52% on this set, 5.48 percentage points below 99%.** Neither confidence pruning nor adding plausible chord tones is supported by the controls. No result here establishes accuracy across commercial recordings.

### Private full-length comparison

Clean Chromium profiles reanalyzed the audio in production builds and played Natural Piano / Balanced with Auto-play enabled, piano only, at 1.00×. A local AudioWorklet captured the mono signal after the limiter. The independent video performance was decoded locally. The following are aggregate signal and score measurements. No human listening panel, physical speakers or labelled score was available. The private inputs, audio, output scores and individual timestamps are excluded from this repository.

| Measure | v37 | v39 |
| --- | ---: | ---: |
| Original detector events | 1,984 | 1,984 |
| Balanced attacks / sung line | 988 / 313 | 988 / 313 |
| Lead counts in four velocity bands split at 0.37, 0.59 and 0.79 | 0 / 3 / 202 / 108 | 16 / 62 / 223 / 12 |
| Vocal velocity P5 / median / P95 | 0.666 / 0.774 / 0.837 | 0.376 / 0.667 / 0.783 |
| Correlation of velocity with log syllable energy | 0.855 | 0.940 |
| Median within-phrase P90 minus P10 velocity | 0.103 | 0.195 |
| Overlapping successive lead keys | 190 | 107 |
| Inferred pedal intervals / full holds | 0 / 0 | 80 / 39 |
| Same-hand spans over 12 semitones at a new strike | 29 | 25 |
| Reused finger while still held / unassigned digit | 9 / 12 | 0 / 8 |
| Primary velocity band repeated in 19 close same-pitch pairs | 14 | 11 |
| Median absolute velocity difference on those pairs | 0.025 | 0.059 |
| Median magnitude spectrum cosine / waveform cosine | 0.900 / 0.612 | 0.872 / 0.681 |
| Active 10 ms RMS P5 / median / P95, dBFS | −37.83 / −22.75 / −17.31 | −36.88 / −23.01 / −17.71 |
| Peak magnitude / samples at full scale | 0.547 / 0 | 0.502 / 0 |

All Balanced pitch and onset pairs matched across versions. Both had a maximum of four strikes within ±30 ms, five inter-attack gaps longer than 750 ms and 24 lead breaths longer than 360 ms. The phrase measure uses 24 groups of at least four notes separated by gaps over 310 ms. The hand check allows 25 ms for release. Even an optimal uncrossed split into two hands spanning an octave each could not accommodate 26 overlapping groups in the revision. Pedal occupied 11.23% of the performance and the longest interval was 319 ms. The repeated strikes are adjacent lead notes less than 650 ms apart. Their first 70 ms include accompaniment. Spectral similarity declined while zero-lag waveform similarity increased. The spread in rendered RMS above −60 dBFS actually narrowed slightly. More touch contrast on the melody does not guarantee a wider dynamic range in the mix.

Each run issued exactly 988 distinct attack IDs. There were 1,163 and 1,158 sustained sample starts including blends, with zero late starts, fallback strikes, missing samples or backward positions. Relative scheduled attack times agreed with score times to within 0.001 ms. The presentation-clock difference at the 95th percentile was 0.1 ms in both profiles with no measurable median change between the first and last 500 observations. The first 900 ms and the last second of the capture including the decay margin were silent. These checks cannot exclude every perceptible extra key in the transcription.

**Independent performance.** Compare centered, normalized chroma at 100 ms steps using a 4,096-sample Hann window at 11,025 Hz. Dynamic time warping used cosine distance with a 0.16 non-diagonal penalty. Over the shared material, a ±6 s search gave a median offset of zero and P10/P90 of −100/+100 ms. The cover continued for roughly 11 s beyond the mix. With endpoints forced across both complete recordings and a ±12.6 s search, mean render-to-cover cosine rose from 0.709 to 0.720. The six equal sections went from 0.703, 0.732, 0.727, 0.691, 0.724, 0.675 to 0.710, 0.741, 0.743, 0.700, 0.736, 0.693. The independent ending makes that part less reliable. On the shared path the values were 0.723 and 0.734.

At aligned attacks, 131 of 313 lead keys and 46 of 220 low keys appeared among the eight strongest cover pitch bins. One octave up the counts were 260 and 107. The counts were identical for both versions. Overtones and different inversions can produce this pattern. It is insufficient evidence for a register shift, chord label, error count or accuracy percentage.

### Clock, rendering and samples

The tempo grid suggests accents and practice positions. It does not drive the playback clock. On the matched leads at 90 ms, none of the measured intervals switched to half or double time under the existing 0.55 / 1.8 test. There were zero false attacks in the annotated rests after the 90 ms edge allowance. Maximum absolute change from first to last onset error was 30.70 ms in the 28 files and 37.34 ms in recital. The changing-pulse strings still have a 68.89 ms local spacing error (31.64% apparent speed error). Short uneven gaps can sound like tempo changes even with an accurate scheduler. The audio clock cannot repair an incorrect transcription.

All 84 sustained samples and 41 effects passed the bank checks. After the existing partial-based tuning check, median / P95 / worst absolute deviation was 5 / 15 / 23 cents. The dense chord stress peaked at 0.935 with zero clipped samples or fallback strikes. The isolated long benchmark matched 27, 33, 33, 27 and 414 Full attacks with no extras or misses. Matched duration MAE on the 92-second piece was 13.95 ms. Balanced retained 403 notes with 29.04 ms duration MAE. Across all 21 speeds, median / worst absolute rendered hammer offset was 1.11 / 1.38 ms normally and 1.11 / 10.50 ms at 6×. Median / worst absolute highlight-to-hammer delay was 23.49 / 44.18 ms and 21.14 / 43.54 ms respectively. No fallback occurred. An earlier sweep overlapped a build and was repeated in isolation.

**The 6× frame gate failed.** A diagnostic Chromium trace recorded a 63 ms major collection and work constructing scheduled chords. The scheduler prepares the sorted event list at load. Native hold automation lets a sampled voice reuse its attack gain for release, retaining an independent gate for older contexts and synth decay. The play gesture avoids repeating the introductory storage write and one redundant interface refresh. The renderer skips expired blocks even under a long sustained key and avoids offscreen work. It keeps resolution, effects, key activity, contact timing and the audio queue.

Both production previews used the same host, dense 15.43 s MIDI file, CDP 6× setting, 1280×800 desktop and 390×844 touch viewport at DPR 2. Each started in a fresh profile followed by two replays. The ordinary probe counts changed-position worker paints. UI FPS counts callback opportunities. Estimated missed refreshes sum the rounded number of 60 Hz intervals beyond one in each gap. Neither path measures physical scanout. Zero duplicate positions were counted as motion.

| Profile / pass | Roll FPS before → after | Roll P95 / P99 ms | Max gap ms | Missed refreshes, roll / UI | UI FPS before → after | Max UI gap ms | Long tasks | Heap change MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop 1 | 59.94 → 59.94 | 16.8 / 16.8 | 33.3 | 1 / 13 | 59.69 → 59.19 | 116.7 | 2 | 0.59 |
| Desktop 2 | 60 → 60 | 16.8 / 16.8 | 16.8 | 0 / 7 | 60 → 59.56 | 66.7 | 1 | -1.82 |
| Desktop 3 | 60 → 59.94 | 16.7 / 16.8 | 33.4 | 1 / 2 | 60.07 → 59.94 | 50 | 0 | 0.21 |
| Touch 1 | 59.87 → 59.94 | 16.7 / 16.8 | 33.3 | 1 / 11 | 59.37 → 59.31 | 116.7 | 2 | 0.48 |
| Touch 2 | 60 → 60 | 16.8 / 16.8 | 16.8 | 0 / 4 | 59.3 → 59.75 | 66.7 | 1 | -2.07 |
| Touch 3 | 60 → 60 | 16.7 / 16.8 | 16.8 | 0 / 0 | 59.94 → 60 | 16.8 | 0 | -0.7 |

Each build missed three estimated roll refreshes. Main-window misses went from 30 to 37. Six long tasks occurred on each build. Aggregate main-thread task time fell from 18.23 to 17.50 s. The revised run had zero late starts among 1,242 sustained sources. All four motion errors above 8 ms were in the final second and remain in the result. The historical 39–54 FPS measurements came from another run. Much of the difference is already present on the unchanged baseline. This comparison does not establish a sustained frame-rate gain.

A separate presentation-clock probe, including the position observer, gave 59.87–60.00 roll FPS, 8.15–8.31 ms P95 absolute error, 23.05 ms worst error and −0.062 to +0.009 ms change across each run. An earlier instrumented run showed much larger stalls, with 58.51–59.94 roll FPS, a 133.3 ms worst gap and 173.27 ms worst clock discrepancy. All six passes are retained in each comparison. The observer, browser scheduling and host load affect these results. No sustained sample start was late in either set. A Web Audio dispatch deadline does not measure physical audio-device underruns.

A separate six-pass trial reduced each dispatch slice from 3 to 1.25 ms and the urgent horizon from 300 to 140 ms. Long tasks dropped from six to four, but estimated missed refreshes climbed from 3 to 13 on the roll and 37 to 62 in the window. Minimum source lead fell from 146.3 to 1.2 ms. This configuration was rejected. The release keeps the longer urgency margin. Further work needs to distinguish compositor waits, initial decoding and browser collection from the time spent drawing. Reducing artwork or polyphony would not resolve the evidence of main-window stalls.

**Full-length private playback at 6×.** A separate run reanalyzed the mix in each fresh profile and observed the presentation clock. All six performances reached the end. Neither viewport met the uninterrupted pacing target. The UI missed an estimated 270 refreshes on desktop and 265 on touch across three passes each. No sustained sample start was late among 6,951 source starts including blends. Layer availability can change the number of sources for the same score.

| Profile / pass | Moving FPS | Worst roll gap, ms | Missed roll refreshes | UI FPS | Worst UI gap, ms | Long tasks | Worst clock difference, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop 1 | 59.99 | 50.0 | 2 | 59.46 | 116.7 | 23 | 15.57 |
| Desktop 2 | 59.99 | 49.9 | 2 | 59.44 | 150.0 | 25 | 18.94 |
| Desktop 3 | 59.98 | 49.9 | 3 | 59.48 | 116.7 | 24 | 56.38 |
| Touch 1 | 59.96 | 33.4 | 7 | 59.51 | 116.7 | 20 | 72.81 |
| Touch 2 | 59.98 | 33.4 | 3 | 59.42 | 133.3 | 23 | 22.72 |
| Touch 3 | 59.97 | 33.4 | 5 | 59.48 | 133.3 | 17 | 17.98 |

### Full sessions and regression coverage

The ten-minute transposed ballad exposed two errors hidden by aggregate note counts. The previous engine returned 2,709 attacks for 2,700 references. One-to-one matching found 25 false attacks and 16 misses at both 50 and 90 ms. On some chord changes the detector anticipated a bass strike during a different bass key's release. At other times a neighbouring key leaked into the short analysis window and masked a real bass reset. For direct audio, the new check requires a separate strong attack, a gap and a lack of independent energy in the early candidate's first three partials. A longer probe can resolve a masked reattack when the fundamental and third partial both change phase, stay stable on each side and the fundamental dips between them.

The revised transcription matched **2,700 of 2,700** without extras at both tolerances. At 90 ms onset MAE went from 5.61 to 5.09 ms and duration MAE from 48.77 to 34.54 ms. Signed onset drift remained −0.01 ms/min. The ballad repeats the same progression and was used in diagnosis. It stays outside the historical, extended and recital scores. Both paired partitions were rerun after this change with identical note metrics to the previous iteration. The endurance command now reports both tolerances on every run.

The TypeScript build, 246 unit tests and production-preview browser suite passed. Tests exercised microphone chords and cleanup with simulated input, MIDI controls and round-trip editing, piano and backing playback, rapid seeks, pause and resume, looping, reanalysis and discard, saved version restoration, recording comparison, offline reload, the cached C5 bank, touch input and high-DPI layout. Invalid audio, cancellation, silence and repeated imports were checked in the endurance harness.

The complete real-time playback sessions below used separate concurrent Chromium processes, each with an emulated touch viewport, a 2 GiB device hint and a reported 4,192 MiB V8 limit. They were run separately from the frame probes. These are stress results on the revised player, before the last direct-audio bass correction. The corrected transcription was checked separately against all 2,700 reference notes above. Every session drained to zero active and scheduled voices with zero missing samples and zero backward positions.

| Requested seconds | Audio elapsed, s | Peak sampled JS heap in playback, MiB | Heap at first / last checkpoint, MiB | Final decoded cache, MiB |
| --- | ---: | ---: | ---: | ---: |
| 30 | 30.43 | 20.00 | 9.23 / 9.23 | 85.78 |
| 30 replay | 30.40 | 10.17 | 9.55 / 9.55 | 84.44 |
| 180 | 180.43 | 47.96 | 10.64 / 11.38 | 84.45 |
| 300 | 300.43 | 15.91 | 15.39 / 10.45 | 84.45 |
| 600 | 600.46 | 21.51 | 15.77 / 14.39 | 83.89 |

The reference files include 350 ms of trailing space. Checkpoints were sampled every 30 seconds. Heap measurements exclude native audio storage and cannot bound total browser memory.

A separate transcription rerun on the final bass verifier matched 135, 810, 1,350 and 2,700 reference attacks for the four lengths. There were no extras or misses at 50 or 90 ms. Mean absolute duration errors were 31.92, 35.04, 34.96 and 34.54 ms respectively. These lengths share the same music and must not be pooled as independent examples.

### Reproduction

Use Node 24, FFmpeg and Chromium. Install with `npm ci` and supply the same verified release assets in each checkout. Run `npm test`, `npm run build` and `npm run test:browser`. The cloud run used Chromium 158.0.8127.0 via `CHROMIUM_PATH`. The reference scores are original generated material. The harness verifies MIDI before rendering the audio. It covers sampled piano, plucked and bowed parts, synthetic backing voices, percussion, different input rates, MP3, WAV, rests, changing pulse and changing density.

Create a sibling worktree at `4a954ab`. For a matched harness copy only `tests/corpus.mjs`, `tests/lab.mjs` and `tests/frames.mjs` from this release into that worktree. Leave the old engine and reference evaluator there. Run the two trace commands in **each** checkout and the comparisons in the new one.

```sh
CPU=1 TRACE_GENERATED=1 SET=all node tests/lab.mjs
CPU=1 TRACE_GENERATED=1 SET=recital node tests/lab.mjs
node tests/paired.mjs ../baseline/test-results
SET=recital node tests/paired.mjs ../baseline/test-results
CPU=1 LONG=1 CONTACT_SWEEP=1 node tests/benchmark.mjs
COMPLETE=1 node tests/frames.mjs
COMPLETE=1 CLOCK_PROBE=1 node tests/frames.mjs
for seconds in 30 180 300 600
do
  CPU=1 PLAY_THROUGH=1 SECONDS_TO_TEST=$seconds node tests/endurance.mjs
done
```

Use `SET=historical` for just the first 13 files. The recital partition is separate from the 839 references. It was frozen before testing the changes. Future tuning needs another independent set. Run frame probes separately from builds and other benchmarks. They exit with an error if any pass fails. The timestamped results for personal audio belong outside the repository and CI.

## Attack evidence and playback continuity · mixed v37 and direct v36

The 356-note benchmark reproduced **38 extra notes and 8 misses** on [7a76fcb](https://github.com/404MigzNotFound/LuminaKeys/commit/7a76fcba4d9bcba885c04ed97b6d45a49a56bbe1). The revision had **35 extras and 7 misses** at 90 ms. Full F1 rose from 93.80% to 94.32%, Natural Piano from 92.83% to 93.37%, and bass from 92.00% to 93.33%. Melody remained at 96.47%. At 50 ms Full went from 340 hits, 46 extras and 16 misses to 341, 43 and 15. F1 went from 91.64% to 92.16%. The historical gains all come from the chamber study.

The broader test had 839 MIDI reference notes over 187.46 seconds. **No previously matched reference was lost** at either tolerance for Full, Natural, melody or bass, including the solo controls. Four files improved. The four new files were unchanged with Full F1 of 94.12% at 90 ms and 91.76% at 50 ms. These results fall short of 99% and give no accuracy percentage for an unlabelled mix.

### What changed and what failed

* A high key can be the fifth harmonic of another note. Measuring its phase only against the fundamental missed a case where an adjacent pitch distorted that fundamental. Comparing the third and fifth partials of the same string at their measured tuning exposed a shared envelope and phase slope. Separate energy, motion or release can veto suppression. The first end-to-end trial removed a high strike on the historical strings but left the early bass and another interior fragment.
* The remaining early bass had a real entrance about 160 ms later. Its supporting note was split, so the original duration test failed. Revisiting the evidence after the upper note joins aligns the bass to the ensemble rise. The same order matters for rejecting a faint upper fragment when the parent originally looked too short. On chamber, the revised verifier removed two false high keys and recovered one correct bass onset. It left three extras at 90 ms, including overlapping partials with conflicting evidence. A broad veto on notes near a strong harmonic would also affect real octave doublings and independent high attacks. Those controls remain in the tests.
* For a repeated bass, track the fundamental through the proposed seam and check for a common uninterrupted second and third harmonic. A dip, reset or independent rise in either the separated track or original can preserve a repeat. This reduced fragmentation in high-vowels. In Balanced playback an upper octave could shorten the lower sustain even when the two keys shared most of their duration. Preserve that overlap. Replaying the final arrangement over all 28 generated traces reproduced the same Natural notes and durations as before the overlap adjustment.
* Leaving a section between draws used to rebuild the queue at the last displayed position. In the regression, the score was already 128 ms ahead, enough to replay a short key. Opening the scheduler's end boundary in place keeps the existing anchor and IDs. Reapplying 1.00× and Auto-play to a held key used to trigger three attack calls in total. Now there is one. A genuine Auto-play switch reads the current clock before changing ownership. Explicit speed changes, practice grading, MIDI tempo maps and the media clock remain separate.
* Returning to an unchanged rate does not correct a bad performance estimate. The piano uses absolute score seconds, with AudioContext render time for scheduling and presentation time for the cursor. The media element owns accompaniment playback. No pulse tracker change was justified by the steady-clock experiments. The existing transient correction for uncertain isolated notes still requires a measured onset. No beat-only retiming was added.

### Paired results

Every fixture has generated or CC BY Salamander audio paired with a score that round-trips through MIDI. Matching is chronological, one-to-one, same MIDI pitch. Substitutions count on both sides. Octaves count displaced matches among misses, so zero octave substitutions can coexist with extra octave doubles. Fragments and repeats are overlapping diagnostics. For comparability the historical melody metric uses the beginner line and bass uses keys below MIDI 48. Natural is a reduction evaluated against all keys. Its omissions include intentional simplifications. The actual Solo Melody gave the same pooled counts as the beginner line. Solo Bass at 90 ms went from 151/29/1 to 152/27/0 (precision 84.92%, recall 100%, F1 91.84%). At 50 ms it went from 145/35/7 to 146/33/6 (81.56%, 96.05%, 88.22%). Chord labels remained 60/78 overall and 26/31 historically.

| Part and tolerance | Matches / extras / misses | Precision / recall / F1 (%) | Octaves / fragments / repeats | Extras/min |
| --- | --- | --- | --- | --- |
| Full · 90 ms | 813/110/26 → 814/103/25 | 88.08/96.90/92.28 → 88.77/97.02/92.71 | 0/23/6 → 0/22/5 | 35.21 → 32.97 |
| Natural · 90 ms | 776/82/63 → 777/75/62 | 90.44/92.49/91.46 → 91.20/92.61/91.90 | 0/21/6 → 0/20/5 | 26.25 → 24.01 |
| Melody · 90 ms | 400/1/22 | 99.75/94.79/97.21 | 0/0/1 | 0.32 |
| Bass · 90 ms | 151/43/1 → 152/41/0 | 77.84/99.34/87.28 → 78.76/100.00/88.12 | 0/3/2 → 0/2/1 | 13.76 → 13.12 |
| Full · 50 ms | 797/126/42 → 798/119/41 | 86.35/94.99/90.47 → 87.02/95.11/90.89 | 4/35/22 → 4/34/21 | 40.33 → 38.09 |
| Natural · 50 ms | 760/98/79 → 761/91/78 | 88.58/90.58/89.57 → 89.32/90.70/90.01 | 3/33/22 → 3/32/21 | 31.37 → 29.13 |
| Melody · 50 ms | 397/4/25 | 99.00/94.08/96.48 | 0/1/4 | 1.28 |
| Bass · 50 ms | 145/49/7 → 146/47/6 | 74.74/95.39/83.82 → 75.65/96.05/84.64 | 2/8/8 → 2/7/7 | 15.68 → 15.04 |

The first 13 files reproduce the 356-note benchmark. The next 11 are previously published tests. The last four use new scores frozen before measurement. Each cell below gives extras / misses. Unchanged pairs appear once. The chord column counts recognized labels against annotated changes.

| Study | Full 50 | Full 90 | Natural 90 | Chords |
| --- | --- | --- | --- | --- |
| rubato | 3/0 | 3/0 | 1/0 | 1/2 |
| swing-jazz | 0/0 | 0/0 | 0/2 | 2/2 |
| triplets | 3/1 | 2/0 | 2/1 | 2/2 |
| quiet-pop | 0/0 | 0/0 | 0/5 | 2/2 |
| concert | 5/2 | 4/1 | 3/2 | 1/2 |
| soul | 0/1 | 0/1 | 0/6 | 2/2 |
| chamber | 11/6 → 8/5 | 6/1 → 3/0 | 4/1 → 1/0 | 2/2 |
| syncopated | 0/0 | 0/0 | 0/0 | 2/2 |
| pedal-study | 8/2 | 7/1 | 5/3 | 2/3 |
| bowed-duet | 8/1 | 8/1 | 5/1 | 1/3 |
| plucked | 2/1 | 2/1 | 2/1 | 3/3 |
| vowel-pairs | 2/2 | 2/2 | 1/4 | 3/3 |
| broken-beat | 4/0 | 4/0 | 2/0 | 3/3 |
| broken-sixths | 5/3 | 5/3 | 4/3 | 1/3 |
| low-vowels | 7/3 | 7/3 | 5/3 | 2/3 |
| modulating-strings | 10/2 → 9/2 | 8/0 → 7/0 | 6/0 → 5/0 | 2/3 |
| offbeat-rock | 2/1 | 1/0 | 1/1 | 3/3 |
| high-vowels | 9/2 → 8/2 | 9/2 → 8/2 | 6/5 → 5/5 | 3/3 |
| electric-pickup | 3/0 | 3/0 | 2/0 | 3/3 |
| reserve-keys | 5/2 | 5/2 | 5/3 | 0/3 |
| reserve-strings | 7/2 → 5/2 | 6/1 → 4/1 | 6/2 → 4/2 | 2/3 |
| reserve-vocal | 5/1 | 5/1 | 1/5 | 3/3 |
| reserve-pickup | 1/0 | 1/0 | 1/2 | 2/3 |
| reserve-pulse | 8/0 | 8/0 | 7/0 | 2/3 |
| steady-density | 3/2 | 3/2 | 3/3 | 3/4 |
| quiet-keys | 1/1 | 1/1 | 1/1 | 2/2 |
| changing-pulse | 10/5 | 6/1 | 6/2 | 2/4 |
| doubled-voice | 4/2 | 4/2 | 3/7 | 4/4 |

### Attack spacing and tempo

At 1.00×, group simultaneous keys and compare consecutive matched lead landmarks in score seconds. The local speed error is the absolute deviation of reference interval divided by detected interval from one. Drift is the signed change in onset error from first to last matched lead. Exclude intervals below 100 ms. These are transcription errors. They do not measure the hardware clock. The two builds gave the same results on the new set, and Natural preserved those same matched lead times.

| Fixture | Worst local speed error | Worst spacing error | End drift | Estimated beat intervals |
| --- | ---: | ---: | ---: | ---: |
| Steady pulse, increasing density, half-time drums | 6.17% | 7.27 ms | +13.48 ms | 490–510 ms |
| Quiet C5 | 1.56% | 9.92 ms | +1.39 ms | 620–630 ms |
| Expressive strings | 31.64% | 68.89 ms | +30.10 ms | 470–540 ms |
| Doubled vocal over sustained bass | 2.31% | 5.90 ms | +0.27 ms | 530–570 ms |

There were no half/double switches (ratio below 0.55 or above 1.8) on those matched lead intervals, and zero attacks inside the four annotated rests after allowing 90 ms at either edge. The strings performance changed from 536 to 429 to 509 to 654 ms per beat. Its four bars retained mean lead spacing of 544, 439, 517 and 655 ms at the main beats. The grid missed the full slowdown. A single BPM summary remains unreliable on expressive material. Across all parts the steady-density fixture still had three extras and two misses, which can sound like changes of pace.

The deterministic transport test spans all 21 speed settings, chords, subdivisions, a long pause and the 30-second analysis boundary. Scheduled offsets from the first attack agree within 0.0001 ms, with no additional or late attacks. A separate simulated underrun deliberately exceeds the queue. One expired note is skipped, two held samples resume 148 and 108 ms into their sounds, and the next key keeps its original deadline. A stall that exhausts the queue can still cause a gap. The test does not establish audibility after arbitrary system stalls.

### Private performance and sample accounting

Both fresh Chromium profiles decoded the original recording in a loopback-only production preview. They reported mixed v35 and v37, 164.978 seconds, byte-identical separated backing, and 1,984 original candidate events each. The original scores, stems, audio, event IDs and comparison artifacts stay out of the repository. This is signal analysis without a listening panel or speaker loopback.

| View | Old → revised attacks |
| --- | ---: |
| Natural Piano, Balanced | 991 → 988 |
| Full score | 1,169 → 1,167 |
| Original detections | 1,984 → 1,984 |
| Melody | 374 → 374 |
| Bass | 294 → 292 |
| Chords | 501 → 501 |

Two apparent bass reattacks were joined where the root and upper partials continued through the boundary in both signals. The longer bass also caused the existing Balanced octave rule to leave one overlapping upper key in Full only. That octave's independent status is uncertain. These three changes cannot be scored as three corrected errors without matched MIDI. No new pitch/onset pairs or identical key/time duplicates appeared in the arranged views. No score attack was inserted into the opening rest or the long final decay. All five gaps above 750 ms survived. The adaptive beat grid varied widely, with intervals of about 504 to 889 ms on the baseline, despite the single selected playback rate.

For each playback ID the probe recorded score onset, pitch, duration, source, confidence and reason when available, plus the attack call, sample offset and source starts. Raw-to-score linkage used same-key proximity within 90 ms, which can be ambiguous for repeats. Of the revised Full events, 1,123 have such a neighbor. Other onsets can move during correction or recovery. The original observations include 346 without a reason label. Lineage is incomplete at that stage. The complete default play used 1.00× auto-play in Piano mode. Separate four-second captures near the opening, middle and ending also exercised Full, Original, Melody, Bass and Chords. All 30 excerpts used the C5 bank without fallback. The lookahead queue can include notes past the capture end, so only the full run is used to count strikes. A seek into a held key starts partway into its sample.

The independent cover's decoded audio was aligned using centered chroma at 100 ms intervals and a local dynamic programming path. Mean similarity was 0.782. Zero transposition scored highest, and the median offset moved from approximately −100 ms early in the song to zero later on. For Natural keys in the comparable range, 524 coincided with prominent same-register energy and 653 with energy an octave above. The cover often plays higher, especially around the lead, and upper harmonics can count as matches. The mix ends before the cover. These diagnostics supply neither pitch labels nor grounds for an octave shift.

The complete Natural renders each produced 7,286,545 mono samples including capture margins. In the first run 991 unique score strikes generated 1,136 sustained sample starts and 1,799 auxiliary starts. The revised run had 988 unique strikes, 1,127 sustained starts and 1,837 auxiliary starts. The additional sustained layers share the same key ID. Release and resonance voices are counted separately. Neither run had a missing key ID, duplicate strike ID, late sustained source, fallback, backwards clock step or speed change. The start timestamps led the requested strikes by up to 9.16 ms for graph and hammer compensation. Each requested time minus the epoch matched the score within 0.001 ms, and both transports ended at 164.978 seconds.

The audio worklet captured the post-limiter signal. The opening 900 ms stayed silent. Absolute peak changed from 0.551 to 0.548, and full-song 10 ms RMS envelope correlation was 0.926. This establishes no extra scheduled hammer, but it cannot identify every audible transient. In these instrumented runs the latest UI time trailed sampled presentation time by about 23 ms at P95, with worst gaps of 158 and 267 ms. These runs included other workloads. A delayed visual update can still resemble a tempo change. The rendering tests below use separate runs.

### Release checks

The production build and 232 unit tests passed. Chromium exercised rapid seeks, looping, resumed playback, repeated imports, revision comparisons, microphone and MIDI controls, mobile touch and offline reload. The generated 30-second run and replay each played 135 attacks and drained to zero scheduled and active voices, with no missing or backward events. The first contact sweep under concurrent load missed a rendered key at 0.80×. Retain that failure when interpreting timing variability.

The isolated long benchmark passed. All four short studies and the 414-note, 92-second performance matched every reference in Full at 90 ms with zero extras. All 21 rates from 0.25× to 1.25× passed the post-limiter C5 contact checks, both normally and with 6× CPU throttling. Median / worst absolute hammer timing was 1.11 / 1.38 ms normally and 1.11 / 12.72 ms throttled. Median / worst measured visual contact delay was 25.57 / 151.26 ms and 27.26 / 48.70 ms respectively. The contact probe times observed highlights, not physical display presentation.

**The isolated complete 6× frame test failed all six passes.** The generated dense MIDI piece lasts 15.43 seconds. On desktop the cold and two warm roll rates were 44.76, 45.97 and 53.66 FPS. On emulated touch they were 39.00, 42.40 and 41.04 FPS. Worst moving-frame gaps were 250.1 and 350.0 ms. No sustained sample start was late among 1,242 observed starts. Long tasks and display gaps remain visible even when queued audio is on time. No improvement in graphics performance is claimed. Resolution, artwork, effects, bank and roll renderer are unchanged. These figures measure an emulated browser on shared infrastructure, with other test workloads stopped. They do not establish physical phone performance.

### Reproducing the comparison

Use Node 24, FFmpeg, Chromium, the same model assets and identical C5 files in both builds. The bank can differ across encoder versions. A preliminary run mixing locally converted samples with distributed ones gave 39 extras. Repeating with the same distributed bank for all generated pairs reproduced 38. The private playback comparison uses the same frozen bank on both sides. The browser executable here was Chromium 158.0.8127.0 with Playwright and CPU/WASM inference. To use a local Chromium, set `CHROMIUM_PATH` to its executable.

From a checkout containing the revision, with dependencies and public assets prepared, use a separate worktree. The only files copied from the revision into the old source are the test harness and identical static inputs.

```sh
git worktree add --detach ../baseline 7a76fcba4d9bcba885c04ed97b6d45a49a56bbe1
cp tests/{corpus,lab,probe}.mjs ../baseline/tests/
cp -R public/. ../baseline/public/
(cd ../baseline && npm ci && npm run build && CPU=1 SET=all TRACE_GENERATED=1 npm run benchmark:extended)
npm test
npm run build
npm run test:browser
CPU=1 SET=all TRACE_GENERATED=1 npm run benchmark:extended
node tests/paired.mjs ../baseline/test-results
CPU=1 PLAY_THROUGH=1 REPLAY=1 SECONDS_TO_TEST=30 npm run benchmark:endurance
CPU=1 LONG=1 CONTACT_SWEEP=1 npm run benchmark
COMPLETE=1 CLOCK_PROBE=1 npm run benchmark:frames
```

The paired checker uses the generated traces in the two ignored results directories. It fails on a newly lost same-pitch match or a higher false-positive count for any song, tolerance or part. Inspect `lost` and compare attacks from the two traces before accepting a change. The historical studies have been used in development. The new four-file partition is small and is now public. More independent recordings with verified performance MIDI are needed, especially for low octaves, masked chord tones and vocals. On older recordings reanalyze the original and save a separate version to keep edits and the original detections available.

## Sustains, chord names and piano scheduling · mixed v35 and direct v34

**Both strict targets remain open.** The fresh comparison is against [02cf856](https://github.com/404MigzNotFound/LuminaKeys/commit/02cf856c4e3b29915d9947208d413d5b2c8ac92a), using a separate copy of its production build. Historical full-score F1 rose from 93.42% to 93.80% at 90 ms and from 91.28% to 91.64% at 50 ms. There were three fewer false detections, all on one string study. Natural Piano recovered one correct attack. Melody and bass F1 did not change. On the five new files, the detector produced one fewer false positive and recognized two more chords. This is a small improvement on generated music. The tests cannot establish 99% accuracy on arbitrary recordings or a locked 60 Hz display.

A new analysis works from the original recording. In Practice, use **Older analysis** to identify a previous version, compare the revision, and save it separately. Existing library entries, edits and original detections remain available. All transcription, separation and rendering still run locally. No change to the bank, models, sound effects, rendering resolution, particle density, note detail or practice controls.

### Which musical changes survived testing

* A weak candidate partway through a sustained sound can follow a lower note's partial. Estimate the parent's tuning, compare the phase and amplitude ratio throughout the overlap, and look for a separate attack, release or higher partials. A brief repeat can also hide inside a broad spectral window. Check a shorter window alongside the phase slope across the seam. With stems, require agreement with the original mix. A bass onset moves only on evidence of silence followed by a stable entrance with another voice.
* A first trial with short phase comparisons left the 348 hits, 41 extras and 8 misses unchanged. Fitting the phase across the seam reduced the extra fragments on the 13 studies from 14 to 11. The chamber study still has six extras and a miss. A replay of already processed detector output had suggested that the bass miss could be recovered too. The complete pipeline did not reproduce that recovery. The 90 ms full-score onset error stayed at 8.27 ms. Mean duration error fell from 123.04 to 120.15 ms.
* Chord recognition checks whether a separate treble phrase crosses a short breath over held voices. A high passing tone can lose weight without removing the note from the score. Preserve quiet pitches needed to complete the triad. Tests include a held seventh, an open voicing and a short seventh. Historical labels improved from 24 to 26 of 31. Offbeat rock moved from one to three of three correct labels, but its tempo error is still 64 BPM. A similar half-time error appears on reserve pickup. Reserve keys missed all three labels.
* Natural Piano can move an interior voice to a free hand while respecting existing fingers, hand overrides and crossing checks. It still cannot guarantee playable stretches. No independent improvement was established for dynamics, bass F1 or lead F1.
* Alternative filters were screened on stored generated detections, separately from end-to-end scores. On three non-vocal development studies a weak-attack rise requirement retained 85 hits while removing one of five extras. On previously inspected held and transfer material it lost a hit. A coincident harmonic veto lost three and ten hits respectively. A minimum energy-share gate lost two and five. An unconditional proximity merge removed two and three extras in this diagnostic but would join explicit detached repeats. Requiring an upper partial also rejects an isolated fundamental. Neither is safe for the control cases. Retain the local Basic Pitch, Spleeter and CREPE Tiny chain. On the 20 synthetic vocal midpoints the local tracker alone matched 10, and adding the packaged pitch check matched 20. This does not test real singing. No outside model was benchmarked or substituted.

The per-event review distinguished likely upper partials, quiet inner voices, bass aliases, split releases, late entrances and repeated attacks. The main unresolved errors include sustained piano releases (428 ms duration MAE in rubato), stacked string partials (eight extra detections in bowed duet), late or masked piano harmony (three misses in broken sixths), and backing-vocal omissions (two misses in high vowels). The largest onset P95 in this group was 73.92 ms on modulating strings. Drum bleed, vibrato, separator artifacts, pedal tails and window boundaries can produce similar evidence. Their causal counts cannot be verified from note matching alone. The next experiments should compare alternative beat subdivisions against low-frequency accents and test source-specific release estimates against new, independently labeled pedal and multi-voice recordings. Do not tune on these published partitions.

The 13 historical studies, validation pair and four prior independent files are known regression material. The reserve contains five newly seeded melodic contours over the existing generators. It was evaluated after freezing the musical changes. Its common accompaniment and synthesis limit independence. The tests include sampled piano, synthetic guitar, strings, vowels and electronic parts, variable timing, key changes, swing, triplets, mono, stereo, polarity reversal, multiple sample rates and compressed streams. Additional checks exercise invalid files, silence, noise, repeated uploads and cancellation. CPU inference disables WebGL. The per-file heap samples omit native audio and worker memory. Processing overlapped other validation jobs, outside frame measurements. Some times and sampled heaps rose, especially on the new set. No inference speedup is established.

### Private recording and independent cover

Decoded the supplied stereo 44.1 kHz MP3 (192 kb/s, file duration 165.02 s, decoded 164.978 s) and the separate 1280 × 720 piano cover with stereo 44.1 kHz AAC (176.30 s). Each viewport started from the original MP3 in a new Chromium context on a loopback preview. The saved analysis versions were 33 and 35. Page load through transcription, before the playback throttle, took 91.25 s on desktop and 83.06 s on touch for the baseline. The release took 89.34 s and 82.37 s respectively. Material, scores, stems, frame samples and time-indexed diagnostic files stayed outside the repository and hosted tests.

A chroma comparison favored zero transposition. A locally warped path had mean similarity 0.651, median offset −0.10 s and central 80% from −0.20 to +0.10 s. The cover extends beyond the original. The visual check located 36 black keys and compared colored falling bars near the strike region at 8 frames/s with cover spectral energy. The strongest alignment used the same register and about 300 ms from sampled bar to sound. An octave up or down scored lower. The bar method has coarse timing and can confuse sustained tones, highlights and harmonics. For Natural Piano, same-register coincidences stayed at 451 and octave-only coincidences at 364 in the covered regions. The bass often differs in register. There is no matching reference MIDI, so these counts do not score correctness or justify transposing the arrangement.

Captured the actual post-limiter C5 output using an AudioWorklet for ten aligned 4.5-second windows per part and build. The windows span the opening, verses, returns, transitions, breaks and ending. The original mix and the renders were compared with 10 ms RMS envelopes. Mean old/new envelope correlations ranged from 0.977 to 0.996. Natural Piano's mean correlation with the mixed track moved from 0.374 to 0.375, and full piano from 0.388 to 0.387. A mix contains percussion and singing, so this is only a timing diagnostic. The decoded floating-point mix exceeded unity (peak 1.298). Across the 100 piano captures there were zero samples at or beyond unity, no missing samples and no fallback layers. Adjacent-sample changes can include hammer transients and capture boundaries. There was no perceptual listening test, acoustic loopback or continuous waveform capture of the entire song. Audible continuity is unverified.

| Part | Attacks | Simultaneous spans over an octave | Same-key attacks under 240 ms | Raw peak | Largest sample step |
| --- | --- | --- | --- | --- | --- |
| Natural | 990 → 991 | 32 → 30 | 45 | 0.536 → 0.530 | 0.223 → 0.220 |
| Full | 1167 → 1169 | 191 → 189 | 55 | 0.567 → 0.555 | 0.224 → 0.224 |
| Melody | 374 | 0 | 4 | 0.396 → 0.396 | 0.218 → 0.060 |
| Bass | 296 → 294 | 31 → 29 | 16 | 0.262 → 0.256 | 0.078 → 0.080 |
| Chords | 497 → 501 | 49 | 8 | 0.301 → 0.341 | 0.030 → 0.029 |

Spans count incoming keys against still-held notes with the same hand field, including unassigned groups. They flag voicings to review. No same-key score overlap longer than 2 ms was observed. The raw detector count remained 1,984. In the desktop full score, one old pitch/onset pair disappeared, three appeared and two shared pairs changed duration. These small edits and the hand moves do not establish an audible or universal improvement.

### Timing method and decisions

Node 24.24, Playwright 1.66.1, headless Chromium 158.0.8127.0 on Linux, Xeon Platinum 8573C, nine logical CPUs and 9.7 GiB RAM. The Playwright browser download was inaccessible here, so the local runner used a Chromium executable from the Sparticuz package without adding a project dependency. ANGLE used Vulkan SwiftShader. Desktop was 1280 × 800 at DPR 1. Touch emulation was 390 × 844 at DPR 2. The normal browser suite also exercised desktop at 1440 × 900 and high-DPR mobile. There was no physical handset or independent panel clock.

CDP set the page CPU rate to 6. A repeated four-million-iteration arithmetic control went from 35.2 to 254.5 ms on desktop and from 53.3 to 233.8 ms on touch. The corresponding dedicated-worker times were 35.7 to 38.3 ms and 73.7 to 48.4 ms. The throttle does not reliably slow the worker. GPU, audio rendering and compositor work are outside this guarantee. Empty 10-second animation loops had a 16.7 ms median interval on both viewports. Desktop averaged 59.50 Hz (P95 / P99 / max 16.8 / 16.8 / 50.1 ms, four intervals over 25 ms). Touch averaged 58.21 Hz (16.8 / 33.4 / 99.9 ms, ten over 25 ms). Even the empty control failed.

Frame measurements used isolated, sequential previews on this host, with no concurrent audio analyses, builds, other browsers, endurance tests or traces during timed plays. The baseline ran first for the worker comparison. The window-only comparison reversed that order. Service workers were blocked for timing, with offline reload exercised separately. An equivalent local hook on both production bundles captured the actual paint calls, animation timestamps, cursor, UI dispatch, long tasks and long-buffer source calls. An unchanged position cannot earn an extra frame. The next changed position retains the gap. Callback opportunities, changed-position draws, compositor trace markers and physical scanout are different measurements. Idle setup and the stationary end screen are outside the worker rate. Window timing starts on the play click. Click to requested first buffer includes opening rests and omits output latency. Lead samples cover buffers longer than three seconds. Other layers, worklet dropouts and speaker deadlines are not directly measured.

The dense MIDI trace implicated the compatibility wrapper around scheduled Web Audio sources. Keep one shared Tone context backed by a native browser graph when supported and retain the compatibility path otherwise. The graph still uses the compressor, limiter, sampler, room, pedal and release groups. Reconstruct sustained and pedal history before anchoring a seek. An immediate chord can receive 2.5 ms per additional key, capped at 20 ms over the normal 12 ms. Media, explicit epochs and single keys keep their prior timing. An experimental 120 ms scheduling cutoff registered seven late cold starts under tracing. Restore the 300 ms urgency boundary and reread the clock before yielding. When the first poll already reflects advancing audio after a seek or play, reset the worker trajectory at that audible position with the seek point as its lower bound. Pauses, suspended audio and media stalls retain their own stop rules.

The roll already caches artwork and key sprites, culls off-screen notes and uses an offscreen canvas where available. No additional geometry cache, gain pooling, reduced visual detail, skipped frames or longer prediction window was introduced. Trace observations include timer, layout, paint and application callbacks. They do not resolve individual React commits or attribute every long task to the application.

### Cost, presentation and audio contact

A separate pair of 7-second dense desktop captures with startup and DevTools tracing enabled recorded these costs. Times in the first columns are elapsed synchronous ms per call. Calls nest and counts vary with scheduling. Decoding and loading rows only measure work before returning a promise.

| Operation | Calls old / new | P95 old / new | Max old / new |
| --- | --- | --- | --- |
| Schedule a voice or release layer | 406 / 383 | 7.2 / 2.5 | 20.2 / 19.7 |
| Scheduler fill | 577 / 485 | 8.1 / 4.2 | 24.5 / 33.2 |
| Release | 148 / 143 | 11.7 / 4.2 | 24.4 / 19.7 |
| Attack | 156 / 151 | 8.2 / 2.8 | 20.2 / 12.8 |
| Play | 1 / 1 | 30.0 / 18.4 | 30.0 / 18.4 |
| Create gain | 1262 / 802 | 1.4 / 1.1 | 14.7 / 5.6 |
| Create buffer source | 415 / 391 | 1.2 / 1.2 | 3.3 / 19.5 |
| Decode dispatch | 55 / 55 | 1.3 / 1.5 | 1.7 / 1.8 |
| Load entry | 54 / 54 | 5.3 / 7.0 | 8.4 / 20.3 |
| Prefetch | 219 / 219 | 0.1 / 0.1 | 5.0 / 10.9 |
| Trim cache | 380 / 348 | <0.1 / <0.1 | 2.8 / 3.1 |
| Main draw dispatch | 591 / 563 | 1.3 / 1.0 | 9.2 / 12.2 |
| Position callback | 152 / 143 | 1.8 / 2.3 | 8.0 / 10.4 |

An earlier six-second trace under concurrent work also reduced queue P95 from 6.8 to 1.8 ms and fill P95 from 9.5 to 3.4 ms. In the final pair, minor GC went from 25 events totaling 66.0 ms to 21 totaling 21.3 ms. Ten layouts took 26.4 → 28.6 ms and 21 paint events took 32.0 → 43.2 ms. Trace-reported dropped frames were 32 → 31. Raw AnimationFrame::Presentation intervals had median / P95 / P99 / maximum of 16.45 / 33.76 / 80.32 / 215.45 ms before and 16.38 / 32.60 / 73.67 / 143.82 ms after. There were 88 → 74 over 25 ms and 4 → 5 under 1 ms. These browser-wide markers can overlap and cannot prove which canvas image reached a display. Lower scheduler costs alone did not resolve compositor or UI delays.

On the private track, main-thread long tasks fell from 248 to 218 and changed-position gaps over 25 ms from 380 to 361. The last touch replay went the other way, with 28 → 40 long tasks and 34 → 58 paint gaps. The two remaining motion flags were at the end. Across 6,902 measured release starts none was late. The baseline also had none. The paired dense worker study went from 29 to 3 motion flags, with none in the first second after the fix. Touch mean paint rate **fell** from 58.71 to 58.38, then measured 59.25 in the additional run. The separate 10-second command passed on the baseline (60.00 / 59.21) and failed on the release (59.02 / 58.81, desktop / touch). The window fallback was substantially slower than the worker on both builds. All complete frame checks failed their strict gate. Variability and the empty control preclude attributing each frame loss to a particular callback.

The C5 audit checked 84 attacks and 41 effects. Absolute tuned deviations were 5 / 15 / 23 cents at median / P95 / maximum. The stress chord peaked at 0.9354 without clipping or fallback. The cache pressure check kept all three opening keys within budget. At 90 ms tolerance the generated ballad, swing, 48 kb/s mono run and mixed ballad matched 27, 33, 33 and 27 notes respectively with no extras or misses. The longer study matched 414 of 414 with 4.78 ms mean onset error, 13.95 ms duration error and −0.20 ms/min signed onset slope. This slope concerns transcription, separate from playback clocks.

All 21 speeds from 0.25× through 1.25× in 0.05× steps ran normally and under the 6× page throttle. The audio worklet found an attack and no fallback at every speed. Median / P95 / maximum observed key contact minus recorded onset was 23.57 / 76.63 / 77.45 ms normally and 24.97 / 47.60 / 140.20 ms under throttle. Minimums were −42.13 and +1.32 ms. The 140.20 ms outlier occurred at 1.15×. This measures when a highlighted key became observable on the page, including message and polling delay. The sweep ran under contention, separately from the primary runs. It passes the waveform guard but exposes early and late contacts. A fixed visual lead would make early contacts worse.

### Complete playback under 6× page throttling

**The strict pacing target remains unmet.** Old is the untouched build of `02cf856`. Mix uses the full private arrangement in Natural Piano. MIDI uses the dense generated study. Repeat is an extra full run of the shipped probe. Local disables canvas transfer for the same dense input. The local paint and the window callback then share a thread. Means weight each run equally. Counts sum all three runs per viewport. The first pass uses a new browser context and the next two replay it.

| Input · build | View | Paint mean / min | Window mean / min | Gaps >25 paint / UI | Long tasks | Jumps | Starts / late | Smallest lead ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mix old | Desk | 59.27 / 59.00 | 57.83 / 56.96 | 195 / 415 | 143 | 5 | 3447 / 0 | 513.3 |
| Mix old | Touch | 59.38 / 59.16 | 58.46 / 58.02 | 185 / 361 | 105 | 1 | 3462 / 0 | 624.85 |
| Mix new | Desk | 59.38 / 59.22 | 58.28 / 57.90 | 177 / 357 | 119 | 1 | 3458 / 0 | 573.42 |
| Mix new | Touch | 59.38 / 59.30 | 58.45 / 58.25 | 184 / 363 | 99 | 1 | 3444 / 0 | 522.44 |
| MIDI old | Desk | 58.56 / 57.37 | 57.70 / 56.69 | 39 / 37 | 7 | 16 | 621 / 0 | 93.55 |
| MIDI old | Touch | 58.71 / 58.39 | 57.52 / 56.51 | 38 / 49 | 7 | 13 | 621 / 0 | 123.11 |
| MIDI new | Desk | 58.97 / 58.78 | 57.99 / 56.66 | 23 / 48 | 5 | 1 | 621 / 0 | 152.13 |
| MIDI new | Touch | 58.38 / 57.48 | 58.34 / 57.35 | 56 / 34 | 7 | 2 | 621 / 0 | 143.42 |
| Repeat new | Desk | 59.36 / 58.97 | 58.99 / 58.56 | 18 / 17 | 6 | 1 | 621 / 0 | 93.55 |
| Repeat new | Touch | 59.25 / 58.90 | 58.63 / 57.76 | 22 / 24 | 7 | 2 | 621 / 0 | 152.13 |
| Local old | Desk | 19.48 / 17.58 | 19.72 / 17.59 | 856 / 864 | 192 | 465 | 621 / 0 | 143.18 |
| Local old | Touch | 14.31 / 12.48 | 14.80 / 12.76 | 623 / 628 | 425 | 359 | 621 / 0 | 114.4 |
| Local new | Desk | 20.61 / 19.87 | 21.20 / 20.61 | 899 / 906 | 190 | 404 | 621 / 0 | 28.81 |
| Local new | Touch | 17.42 / 15.99 | 17.78 / 16.16 | 755 / 761 | 465 | 317 | 621 / 0 | 143.42 |

#### Timing within a run

For the paired worker runs, the three phase columns split each pass into first second, middle and last second. Each gap belongs to its ending phase. The middle includes musical transitions and rests. Maxima span all three runs. The slope fits the changing difference between the painted song position and elapsed animation time, separately for each pass. Deviation is the largest distance from its steady median. These measure visual clock consistency, without a hardware output clock.

| Build | View | Max paint gap ms | Max UI gap ms | Long tasks | Motion flags | Steady clock slope ms/min | Max steady deviation ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mix old | Desk | 50.1 / 116.7 / 133.4 | 199.9 / 283.3 / 33.4 | 8 / 135 / 0 | 4 / 0 / 1 | -410.74 / -287.79 / -281.33 | 869.6 |
| Mix old | Touch | 50.1 / 133.4 / 16.8 | 133.4 / 183.3 / 50.0 | 6 / 99 / 0 | 0 / 0 / 1 | -236.98 / -292.33 / -186.38 | 541.6 |
| Mix new | Desk | 33.4 / 133.3 / 16.8 | 166.7 / 316.6 / 33.3 | 6 / 113 / 0 | 0 / 0 / 1 | -359.08 / -278.56 / -235.96 | 780.2 |
| Mix new | Touch | 33.3 / 116.7 / 16.8 | 150.0 / 316.7 / 50.0 | 4 / 95 / 0 | 0 / 0 / 1 | -229.81 / -204.83 / -282.51 | 540.6 |
| MIDI old | Desk | 183.3 / 99.9 / 66.6 | 166.6 / 383.4 / 50.1 | 4 / 3 / 0 | 14 / 0 / 2 | -20.45 / -234.43 / -749.89 | 112.6 |
| MIDI old | Touch | 133.2 / 99.9 / 33.3 | 100.1 / 333.4 / 33.3 | 1 / 6 / 0 | 11 / 0 / 2 | -572.85 / -254.70 / -233.16 | 82.5 |
| MIDI new | Desk | 33.4 / 149.9 / 66.6 | 216.7 / 166.7 / 50.0 | 3 / 2 / 0 | 0 / 0 / 1 | -345.46 / -266.52 / -377.35 | 109.8 |
| MIDI new | Touch | 33.4 / 116.6 / 33.4 | 149.9 / 183.2 / 50.0 | 2 / 5 / 0 | 0 / 0 / 2 | -1076.53 / -196.13 / -366.94 | 133.8 |

<details>
<summary>All passes, including startup and the slowest intervals</summary>

D and T indicate desktop and touch. Pass 1 is cold, 2 and 3 are replays. Intervals, draw costs, first scheduled start and buffer leads are in ms. Repeat counts stationary positions. Jump counts position steps differing from elapsed time by over 8 ms, including the clipped last step. LT counts main-thread tasks of at least 50 ms. Heap change is an endpoint difference without forcing garbage collection. A negative change can mean a collection occurred during playback.

#### Private mix

| Build · run | Paint FPS · P95 / P99 / max · >25 | Window FPS · P95 / P99 / max · >25 | Draw P95 / max | Repeat / jump / LT | Start · lead min / median | Heap Δ MiB |
| --- | --- | --- | --- | --- | --- | --- |
| Mix old D1 | 59.00 · 16.8 / 16.8 / 133.4 · 88 | 56.96 · 16.8 / 50.0 / 233.3 · 183 | 0.8 / 35.6 | 2 / 3 / 63 | 1595 · 543.9 / 787.6 | -3.7 |
| Mix old D2 | 59.30 · 16.8 / 16.8 / 116.7 · 61 | 58.08 · 16.8 / 33.3 / 283.3 · 130 | 0.8 / 89.8 | 0 / 0 / 42 | 1594 · 513.3 / 783.4 | -1.9 |
| Mix old D3 | 59.52 · 16.8 / 16.8 / 116.6 · 46 | 58.44 · 16.8 / 33.3 / 216.6 · 102 | 0.6 / 17.4 | 2 / 2 / 38 | 1590 · 689.3 / 780.1 | -1.3 |
| Mix old T1 | 59.16 · 16.8 / 16.8 / 116.7 · 87 | 58.02 · 16.8 / 33.3 / 183.3 · 155 | 0.8 / 44.1 | 0 / 1 / 44 | 1586 · 640.1 / 781.5 | -5.1 |
| Mix old T2 | 59.40 · 16.8 / 16.8 / 116.7 · 64 | 58.54 · 16.8 / 33.3 / 183.2 · 119 | 0.7 / 20.4 | 0 / 0 / 33 | 1609 · 624.9 / 782.7 | -1.9 |
| Mix old T3 | 59.57 · 16.8 / 16.8 / 133.4 · 34 | 58.83 · 16.8 / 16.8 / 149.9 · 87 | 0.6 / 20.1 | 0 / 0 / 28 | 1595 · 673.8 / 779.8 | -2.6 |
| Mix new D1 | 59.22 · 16.8 / 16.8 / 133.3 · 78 | 57.90 · 16.8 / 33.4 / 316.6 · 146 | 1.0 / 64.8 | 0 / 1 / 45 | 1632 · 620.5 / 785.3 | -3.7 |
| Mix new D2 | 59.42 · 16.8 / 16.8 / 100.1 · 54 | 58.57 · 16.8 / 33.3 / 166.7 · 104 | 0.8 / 63.4 | 0 / 0 / 35 | 1590 · 662.9 / 783.2 | -3.0 |
| Mix new D3 | 59.49 · 16.8 / 16.8 / 116.7 · 45 | 58.38 · 16.8 / 33.3 / 200.0 · 107 | 0.7 / 81.9 | 0 / 0 / 39 | 1588 · 573.4 / 782.9 | -2.6 |
| Mix new T1 | 59.42 · 16.8 / 16.8 / 100.1 · 62 | 58.65 · 16.8 / 33.3 / 166.6 · 107 | 0.6 / 23.7 | 0 / 0 / 31 | 1591 · 674.9 / 783.8 | -8.0 |
| Mix new T2 | 59.43 · 16.8 / 16.8 / 116.7 · 64 | 58.46 · 16.8 / 33.3 / 316.7 · 117 | 0.6 / 29.6 | 0 / 1 / 28 | 1596 · 522.4 / 783.8 | -2.6 |
| Mix new T3 | 59.30 · 16.8 / 16.8 / 116.7 · 58 | 58.25 · 16.8 / 33.3 / 150.1 · 139 | 0.7 / 14.9 | 0 / 0 / 40 | 1599 · 654.4 / 780.8 | 0.2 |

#### Generated MIDI

| Build · run | Paint FPS · P95 / P99 / max · >25 | Window FPS · P95 / P99 / max · >25 | Draw P95 / max | Repeat / jump / LT | Start · lead min / median | Heap Δ MiB |
| --- | --- | --- | --- | --- | --- | --- |
| MIDI old D1 | 58.83 · 16.8 / 16.8 / 183.3 · 8 | 56.91 · 16.8 / 33.5 / 166.6 · 15 | 1.1 / 7.4 | 10 / 10 / 5 | 174 · 93.5 / 1172.8 | 5.3 |
| MIDI old D2 | 59.49 · 16.8 / 16.8 / 66.6 · 4 | 59.50 · 16.8 / 16.8 / 66.7 · 5 | 1.0 / 8.5 | 2 / 3 / 1 | 174 · 143.4 / 773.3 | 4.7 |
| MIDI old D3 | 57.37 · 16.8 / 33.4 / 99.9 · 27 | 56.69 · 16.8 / 33.4 / 383.4 · 17 | 2.4 / 12.0 | 2 / 3 / 1 | 170 · 152.1 / 776.6 | -3.1 |
| MIDI old T1 | 58.58 · 16.8 / 33.3 / 133.2 · 12 | 56.51 · 16.8 / 50.1 / 116.7 · 24 | 1.6 / 17.9 | 7 / 7 / 3 | 165 · 123.1 / 1013.2 | 6.9 |
| MIDI old T2 | 59.16 · 16.8 / 16.8 / 99.9 · 8 | 59.06 · 16.8 / 16.8 / 133.2 · 7 | 0.9 / 7.3 | 2 / 3 / 1 | 173 · 155.0 / 769.0 | 4.0 |
| MIDI old T3 | 58.39 · 16.8 / 33.4 / 83.4 · 18 | 56.99 · 16.8 / 33.3 / 333.4 · 18 | 1.2 / 64.1 | 2 / 3 / 3 | 167 · 152.1 / 770.0 | -3.7 |
| MIDI new D1 | 59.23 · 16.8 / 16.8 / 83.3 · 6 | 56.66 · 16.8 / 50.0 / 216.7 · 28 | 1.0 / 7.2 | 0 / 0 / 4 | 181 · 152.1 / 1020.4 | 0.9 |
| MIDI new D2 | 58.91 · 16.8 / 16.8 / 100.0 · 9 | 58.18 · 16.8 / 33.3 / 166.7 · 12 | 1.0 / 32.9 | 0 / 0 / 1 | 168 · 152.1 / 776.3 | -1.0 |
| MIDI new D3 | 58.78 · 16.8 / 16.8 / 149.9 · 8 | 59.12 · 16.7 / 16.8 / 100.1 · 8 | 0.9 / 42.0 | 0 / 1 / 0 | 162 · 152.1 / 780.6 | 0.2 |
| MIDI new T1 | 57.48 · 16.8 / 33.4 / 116.6 · 23 | 57.35 · 16.8 / 33.4 / 149.9 · 18 | 1.7 / 10.2 | 0 / 0 / 3 | 167 · 143.4 / 779.2 | 0.5 |
| MIDI new T2 | 58.12 · 16.8 / 33.4 / 50.0 · 28 | 58.36 · 16.8 / 33.3 / 183.2 · 11 | 1.4 / 23.6 | 0 / 1 / 1 | 162 · 155.0 / 777.5 | -1.7 |
| MIDI new T3 | 59.55 · 16.7 / 16.8 / 66.6 · 5 | 59.31 · 16.7 / 16.8 / 83.3 · 5 | 1.0 / 14.7 | 0 / 1 / 3 | 177 · 163.7 / 777.3 | -0.4 |
| Repeat new D1 | 59.68 · 16.8 / 16.8 / 33.4 · 5 | 58.73 · 16.7 / 16.8 / 166.6 · 6 | 0.8 / 11.2 | 0 / 1 / 4 | 177 · 93.5 / 773.1 | 0.4 |
| Repeat new D2 | 58.97 · 16.8 / 16.8 / 83.3 · 8 | 58.56 · 16.8 / 16.8 / 150.0 · 9 | 1.0 / 7.8 | 0 / 0 / 1 | 172 · 155.0 / 776.8 | -1.7 |
| Repeat new D3 | 59.42 · 16.8 / 16.8 / 83.3 · 5 | 59.69 · 16.7 / 16.8 / 83.3 · 2 | 0.9 / 12.3 | 0 / 0 / 1 | 171 · 152.1 / 779.3 | -0.5 |
| Repeat new T1 | 58.90 · 16.8 / 33.2 / 116.6 · 10 | 57.76 · 16.8 / 33.4 / 133.3 · 13 | 1.2 / 7.8 | 0 / 0 / 4 | 170 · 155.0 / 1027.8 | 0.5 |
| Repeat new T2 | 59.29 · 16.8 / 16.8 / 66.7 · 7 | 58.62 · 16.8 / 16.8 / 166.6 · 8 | 1.0 / 13.3 | 0 / 1 / 2 | 170 · 152.1 / 782.1 | -1.4 |
| Repeat new T3 | 59.55 · 16.7 / 16.8 / 66.7 · 5 | 59.50 · 16.7 / 16.8 / 133.4 · 3 | 0.8 / 10.8 | 0 / 1 / 1 | 169 · 163.7 / 779.0 | -0.4 |

#### Main-window fallback

| Build · run | Paint FPS · P95 / P99 / max · >25 | Window FPS · P95 / P99 / max · >25 | Draw P95 / max | Repeat / jump / LT | Start · lead min / median | Heap Δ MiB |
| --- | --- | --- | --- | --- | --- | --- |
| Local old D1 | 18.77 · 99.9 / 150.0 / 216.7 · 270 | 18.79 · 99.9 / 150.0 / 216.7 · 272 | 10.7 / 34.0 | 0 / 168 / 51 | 166 · 143.2 / 1265.9 | 10.7 |
| Local old D2 | 17.58 · 83.4 / 100.1 / 150.0 · 265 | 17.59 · 83.4 / 133.3 / 150.0 · 269 | 10.0 / 18.1 | 0 / 133 / 104 | 171 · 163.7 / 1146.2 | -5.7 |
| Local old D3 | 22.10 · 66.7 / 83.4 / 99.9 · 321 | 22.79 · 66.7 / 83.4 / 100.1 · 323 | 6.5 / 26.0 | 0 / 164 / 37 | 169 · 143.4 / 1246.1 | 10.7 |
| Local old T1 | 12.48 · 166.6 / 283.3 / 300.0 · 176 | 12.76 · 166.6 / 283.3 / 300.0 · 177 | 19.6 / 71.2 | 0 / 120 / 132 | 162 · 114.4 / 1009.8 | 5.1 |
| Local old T2 | 15.58 · 100.0 / 150.0 / 183.3 · 227 | 16.01 · 100.0 / 150.0 / 183.3 · 229 | 10.9 / 33.0 | 0 / 115 / 150 | 161 · 155.0 / 812.5 | -1.5 |
| Local old T3 | 14.87 · 100.1 / 200.0 / 266.7 · 220 | 15.63 · 100.1 / 200.0 / 266.7 · 222 | 10.2 / 37.8 | 2 / 124 / 143 | 170 · 152.9 / 990.6 | -1.6 |
| Local new D1 | 20.17 · 83.4 / 166.7 / 266.7 · 293 | 20.61 · 83.4 / 166.7 / 266.7 · 296 | 9.7 / 38.9 | 1 / 143 / 52 | 168 · 28.8 / 1275.7 | 1.0 |
| Local new D2 | 19.87 · 83.3 / 100.0 / 116.7 · 290 | 20.99 · 83.3 / 100.0 / 116.7 · 292 | 9.1 / 24.6 | 0 / 120 / 84 | 166 · 143.4 / 1295.1 | 0.7 |
| Local new D3 | 21.78 · 66.7 / 83.4 / 133.4 · 316 | 22.00 · 66.7 / 83.4 / 133.4 · 318 | 7.5 / 22.5 | 1 / 141 / 54 | 169 · 152.1 / 1291.8 | 0.6 |
| Local new T1 | 15.99 · 100.0 / 166.6 / 183.3 · 224 | 16.16 · 100.0 / 166.6 / 183.3 · 225 | 13.7 / 42.6 | 0 / 116 / 174 | 175 · 143.4 / 1246.6 | 0.4 |
| Local new T2 | 17.12 · 83.4 / 116.7 / 150.0 · 260 | 16.92 · 83.4 / 150.0 / 166.7 · 264 | 10.4 / 22.5 | 0 / 97 / 160 | 172 · 155.0 / 1260.4 | -1.7 |
| Local new T3 | 19.14 · 83.3 / 100.1 / 133.4 · 271 | 20.25 · 83.3 / 100.0 / 133.4 · 272 | 9.9 / 30.3 | 0 / 104 / 131 | 168 · 163.7 / 1286.3 | -0.4 |

</details>

The negative slopes in the phase table compare song progress with wall time. They include headless audio-clock slowdown. They cannot identify drift relative to the output device. In a separate high-contention diagnostic while endurance work was running, a temporary observer sampled the actual scheduler presentation position on each transport tick and paired that with the worker paint on the same time origin. For the interior of each dense study, the following comparison uses polls within 5 ms, accounting for their timestamp difference at 1×. The release ran first. All stalls remain in the unfiltered frame results.

| Build / viewport | Close pairs of interior paints | Median signed lead range | Absolute P95 range | Absolute max | Largest change between first and last 80 close pairs |
| --- | --- | --- | --- | --- | --- |
| Old desktop | 1,776 of 2,342 | 7.8–8.6 | 12.2–20.7 | 63.2 | 1.3 |
| New desktop | 1,872 of 2,301 | 8.0 | 19.2–29.9 | 133.7 | 0.7 |
| Old touch | 1,584 of 2,182 | 7.7–8.0 | 12.9–16.6 | 137.9 | 0.5 |
| New touch | 2,043 of 2,380 | 8.0 | 8.6–10.3 | 38.3 | 0.1 |

All values after the pair count are ms. The approximately half-frame lead is intentional. The endpoint measure compares medians and does not certify zero drift. Desktop P95 worsened under this load. Nearest-poll gaps reached 421 ms before and 104 ms after. The six runs per build had 37 → 1 motion flags and zero measured late starts. Old worker rates ranged from 43.61 to 58.97, new from 54.43 to 59.09. All these diagnostic passes also failed strict pacing. Host contention varied. Future work should measure audio render-quantum loss and actual presentation together on a stable hardware display, profile main-window raster and compositor time independently, then test a bounded recovery after late clock updates. Reducing visual fidelity or moving the global cursor ahead would obscure the failure.

The packaged optional clock probe was then run on another six generated performances under load. Rates were 57.31–59.48, median lead 8.0 ms on every pass, absolute P95 9.0–23.2 ms, maximum 100.3 ms and endpoint change at most 0.6 ms in magnitude. No late starts were observed. All six failed strict pacing. The probe reports both the eligible and the paired population, never replacing missed paints with extra clock samples.

### Processing and continuous playback

Generated ballads at 22,050 Hz. Each duration used a new Chromium profile, tested a broken file and silence, canceled a first analysis, then processed the complete fixture and played Natural Piano twice in real time. The replay reuses the score, model state and sample cache. The first play has an empty piano cache. The operating system could still cache files. The longer jobs ran concurrently after the primary timing suite. These are transport and Web Audio endurance runs with a 100 ms poll, without a full studio render or 6× page throttle. The memory hint was overridden to 2 GiB. Chromium received a 384 MiB V8 old-space setting and reported a 480 MiB JS heap limit. Neither applies a process-wide memory cap.

| Input s | Detected | Analysis s / sampled MiB | Pass | Audio s | Wall s | Peak sampled JS MiB | Final PCM MiB | Max voices at checkpoints | Pending / queued at end · active / scheduled after fade |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | 135 | 6.47 / 14.2 | First | 30.49 | 30.81 | 19.4 | 83.9 | 22 | 0 / 0 / 0 / 0 |
| 30 | 135 | 6.47 / 14.2 | Replay | 30.45 | 30.71 | 10.1 | 83.9 | 22 | 0 / 0 / 0 / 0 |
| 180 | 811 | 38.21 / 51.8 | First | 180.45 | 181.95 | 24.6 | 83.9 | 32 | 0 / 0 / 0 / 0 |
| 180 | 811 | 38.21 / 51.8 | Replay | 180.41 | 181.59 | 12.4 | 83.9 | 32 | 0 / 0 / 0 / 0 |
| 300 | 1353 | 52.45 / 80.7 | First | 300.41 | 301.44 | 14.7 | 83.9 | 33 | 0 / 0 / 0 / 0 |
| 300 | 1353 | 52.45 / 80.7 | Replay | 300.44 | 302.18 | 13.3 | 83.9 | 33 | 0 / 0 / 0 / 0 |
| 600 | 2709 | 110.26 / 104.3 | First | 600.49 | 604.22 | 19.1 | 83.9 | 33 | 0 / 0 / 0 / 0 |
| 600 | 2709 | 110.26 / 104.3 | Replay | 600.42 | 603.55 | 15.1 | 83.9 | 33 | 0 / 0 / 0 / 0 |
| 1800 | 8129 | 352.72 / 305.8 | First | 1800.47 | 1810.37 | 24.4 | 83.9 | 33 | 0 / 0 / 0 / 0 |
| 1800 | 8129 | 352.72 / 305.8 | Replay | 1800.44 | 1809.16 | 27.7 | 83.9 | 33 | 0 / 0 / 0 / 0 |

All ten plays finished with zero backwards polls and no missing samples. Queues emptied and scheduled and active voices drained. PCM remained near 84 MiB. The half-hour runs took 9.90 and 8.72 seconds more wall time than the audio clock reported. This is a real timing gap. These observations do not rule out short interruptions, retained native graphs or growth over more repeats. Processing ran once per duration, so the second pass measures warm playback rather than reanalysis.

### Generated audio results

Each file has a verified MIDI reference. A hit consumes one detection of the same pitch within the specified onset tolerance. Wrong-pitch substitutions count on both sides. Micro scores pool events. Macro scores average individual file scores equally. In the tables, an arrow runs from the fresh baseline to this release. A single value in a comparison column means both agreed. All P / R / F1 triples are percentages.

| Partition | Files / notes | Correct chord labels | Beat MAE ms | Tempo MAE BPM | Processing s | Peak sampled JS MiB |
| --- | --- | --- | --- | --- | --- | --- |
| historical | 13 / 356 | 24 → 26 of 31 | 26.8 | 4.23 | 43.17 → 42.41 | 24.6 → 31.8 |
| validation | 2 / 59 | 3 of 6 | 29.82 | 0.0 | 11.24 → 13.87 | 16.5 → 16.6 |
| independent | 4 / 115 | 9 → 11 of 12 | 69.2 | 17.0 | 13.51 → 14.92 | 16.7 → 16.9 |
| reserve | 5 / 143 | 7 → 9 of 15 | 77.7 → 77.52 | 14.6 → 14.0 | 15.05 → 17.14 | 19.3 → 20.2 |

The flags below count octave substitutions, extra fragments inside sustained keys and extras within 230 ms of a same-key attack. They can overlap. Timing columns give mean absolute onset, duration and release errors in ms for matches. Timing, flags, macro and minimum scores are for the release.

#### Historical partition

| Part · ms | P / R / F1 | Macro P / R / F1 | TP / FP / FN | Oct / frag / repeat | On / dur / off | Lowest F1 |
| --- | --- | --- | --- | --- | --- | --- |
| full · 90 | 89.46 / 97.75 / 93.42 → 90.16 / 97.75 / 93.80 | 90.20 / 97.60 / 93.57 | 348 / 41 / 8 → 348 / 38 / 8 | 0 / 11 / 5 | 8.3 / 120.1 / 118.3 | bowed-duet 85.25 |
| natural · 90 | 92.16 / 92.42 / 92.29 → 92.96 / 92.70 / 92.83 | 93.04 / 92.33 / 92.36 | 329 / 28 / 27 → 330 / 25 / 26 | 0 / 10 / 5 | 8.3 / 109.4 / 106.8 | pedal-study 85.71 |
| melody · 90 | 99.39 / 93.71 / 96.47 | 99.36 / 95.89 / 97.46 | 164 / 1 / 11 | 0 / 0 / 1 | 5.8 / 13.8 / 12.8 | syncopated 85.71 |
| bass · 90 | 86.25 / 98.57 / 92.00 | 89.18 / 99.04 / 92.85 | 69 / 11 / 1 | 0 / 0 / 2 | 12.0 / 62.9 / 57.2 | triplets 61.54 |
| full · 50 | 87.40 / 95.51 / 91.28 → 88.08 / 95.51 / 91.64 | 88.08 / 95.08 / 91.27 | 340 / 49 / 16 → 340 / 46 / 16 | 3 / 17 / 13 | 7.0 / 120.9 / 119.7 | chamber 67.92 |
| natural · 50 | 89.92 / 90.17 / 90.04 → 90.70 / 90.45 / 90.58 | 90.75 / 89.81 / 89.96 | 321 / 36 / 35 → 322 / 33 / 34 | 2 / 16 / 13 | 7.0 / 108.1 / 106.5 | chamber 70.59 |
| melody · 50 | 98.79 / 93.14 / 95.88 | 98.50 / 95.03 / 96.60 | 163 / 2 / 12 | 0 / 0 / 2 | 5.5 / 13.7 / 12.8 | syncopated 85.71 |
| bass · 50 | 80.00 / 91.43 / 85.33 | 84.05 / 92.95 / 87.33 | 64 / 16 / 6 | 2 / 4 / 7 | 8.5 / 59.5 / 57.2 | chamber 50.00 |

#### Validation partition

| Part · ms | P / R / F1 | Macro P / R / F1 | TP / FP / FN | Oct / frag / repeat | On / dur / off | Lowest F1 |
| --- | --- | --- | --- | --- | --- | --- |
| full · 90 | 81.54 / 89.83 / 85.48 | 81.67 / 89.80 / 85.53 | 53 / 12 / 6 | 0 / 4 / 0 | 8.0 / 109.5 / 107.5 | low-vowels 84.85 |
| natural · 90 | 85.48 / 89.83 / 87.60 | 85.53 / 89.80 / 87.61 | 53 / 9 / 6 | 0 / 3 / 0 | 8.0 / 111.1 / 109.2 | low-vowels 87.50 |
| melody · 90 | 100.00 / 100.00 / 100.00 | 100.00 / 100.00 / 100.00 | 26 / 0 / 0 | 0 / 0 / 0 | 7.6 / 15.7 / 13.5 | broken-sixths 100.00 |
| bass · 90 | 63.16 / 100.00 / 77.42 | 64.77 / 100.00 / 78.15 | 12 / 7 / 0 | 0 / 1 / 0 | 7.2 / 73.3 / 70.1 | low-vowels 70.59 |
| full · 50 | 81.54 / 89.83 / 85.48 | 81.67 / 89.80 / 85.53 | 53 / 12 / 6 | 0 / 4 / 0 | 8.0 / 109.5 / 107.5 | low-vowels 84.85 |
| natural · 50 | 85.48 / 89.83 / 87.60 | 85.53 / 89.80 / 87.61 | 53 / 9 / 6 | 0 / 3 / 0 | 8.0 / 111.1 / 109.2 | low-vowels 87.50 |
| melody · 50 | 100.00 / 100.00 / 100.00 | 100.00 / 100.00 / 100.00 | 26 / 0 / 0 | 0 / 0 / 0 | 7.6 / 15.7 / 13.5 | broken-sixths 100.00 |
| bass · 50 | 63.16 / 100.00 / 77.42 | 64.77 / 100.00 / 78.15 | 12 / 7 / 0 | 0 / 1 / 0 | 7.2 / 73.3 / 70.1 | low-vowels 70.59 |

#### Independent partition

| Part · ms | P / R / F1 | Macro P / R / F1 | TP / FP / FN | Oct / frag / repeat | On / dur / off | Lowest F1 |
| --- | --- | --- | --- | --- | --- | --- |
| full · 90 | 84.33 / 98.26 / 90.76 | 85.24 / 98.39 / 91.18 | 113 / 21 / 2 | 0 / 4 / 0 | 15.9 / 59.4 / 59.7 | high-vowels 84.06 |
| natural · 90 | 87.90 / 94.78 / 91.21 | 88.34 / 95.07 / 91.46 | 109 / 15 / 6 | 0 / 4 / 0 | 16.0 / 55.7 / 55.8 | high-vowels 82.54 |
| melody · 90 | 100.00 / 100.00 / 100.00 | 100.00 / 100.00 / 100.00 | 52 / 0 / 0 | 0 / 0 / 0 | 16.6 / 20.0 / 27.2 | modulating-strings 100.00 |
| bass · 90 | 75.00 / 100.00 / 85.71 | 78.81 / 100.00 / 87.15 | 24 / 8 / 0 | 0 / 2 / 0 | 14.1 / 110.9 / 113.2 | high-vowels 70.59 |
| full · 50 | 82.09 / 95.65 / 88.35 | 82.99 / 95.71 / 88.74 | 110 / 24 / 5 | 1 / 7 / 3 | 14.1 / 53.4 / 54.6 | modulating-strings 81.25 |
| natural · 50 | 85.48 / 92.17 / 88.70 | 85.98 / 92.40 / 88.95 | 106 / 18 / 9 | 1 / 7 / 3 | 14.1 / 49.3 / 50.5 | high-vowels 82.54 |
| melody · 50 | 98.08 / 98.08 / 98.08 | 98.08 / 98.08 / 98.08 | 51 / 1 / 1 | 0 / 1 / 1 | 15.3 / 20.0 / 26.5 | modulating-strings 92.31 |
| bass · 50 | 75.00 / 100.00 / 85.71 | 78.81 / 100.00 / 87.15 | 24 / 8 / 0 | 0 / 2 / 0 | 14.1 / 110.9 / 113.2 | high-vowels 70.59 |

#### Reserve partition

| Part · ms | P / R / F1 | Macro P / R / F1 | TP / FP / FN | Oct / frag / repeat | On / dur / off | Lowest F1 |
| --- | --- | --- | --- | --- | --- | --- |
| full · 90 | 84.24 / 97.20 / 90.26 → 84.76 / 97.20 / 90.55 | 85.15 / 97.21 / 90.66 | 139 / 26 / 4 → 139 / 25 / 4 | 0 / 3 / 1 | 15.3 / 82.0 / 84.0 | reserve-pulse 87.50 |
| natural · 90 | 86.18 / 91.61 / 88.81 → 86.75 / 91.61 / 89.12 | 87.44 / 91.77 / 89.19 | 131 / 21 / 12 → 131 / 20 / 12 | 0 / 3 / 1 | 15.3 / 72.8 / 74.9 | reserve-keys 86.21 |
| melody · 90 | 100.00 / 100.00 / 100.00 | 100.00 / 100.00 / 100.00 | 65 / 0 / 0 | 0 / 0 / 0 | 14.7 / 19.7 / 24.8 | reserve-keys 100.00 |
| bass · 90 | 68.18 / 100.00 / 81.08 | 72.05 / 100.00 / 82.58 | 30 / 14 / 0 | 0 / 0 / 0 | 16.3 / 96.1 / 101.6 | reserve-pulse 70.59 |
| full · 50 | 83.64 / 96.50 / 89.61 → 84.15 / 96.50 / 89.90 | 84.54 / 96.50 / 90.01 | 138 / 27 / 5 → 138 / 26 / 5 | 0 / 4 / 2 | 15.0 / 82.2 / 84.6 | reserve-strings 85.25 |
| natural · 50 | 85.53 / 90.91 / 88.14 → 86.09 / 90.91 / 88.44 | 86.81 / 91.06 / 88.53 | 130 / 22 / 13 → 130 / 21 / 13 | 0 / 4 / 2 | 15.0 / 72.9 / 75.5 | reserve-strings 83.33 |
| melody · 50 | 100.00 / 100.00 / 100.00 | 100.00 / 100.00 / 100.00 | 65 / 0 / 0 | 0 / 0 / 0 | 14.7 / 19.7 / 24.8 | reserve-keys 100.00 |
| bass · 50 | 68.18 / 100.00 / 81.08 | 72.05 / 100.00 / 82.58 | 30 / 14 / 0 | 0 / 0 / 0 | 16.3 / 96.1 / 101.6 | reserve-pulse 70.59 |

<details>
<summary>Instrument families and individual files</summary>


Each cell gives pooled F1 for 90 / 50 ms. Family rows use files in the indicated partition only. The file table also reports label hits, mean absolute beat and tempo errors, processing seconds and sampled heap in MiB for the release. The generated JSON retains the underlying per-file and per-family precision, recall and error counts for each part.

| Partition | Family | Full | Natural | Melody | Bass |
| --- | --- | --- | --- | --- | --- |
| historical | Piano | 88.73 / 85.92 | 89.55 / 86.57 | 100.00 / 100.00 | 87.50 / 75.00 |
| historical | Guitar | 97.48 / 97.48 | 95.73 / 95.73 | 98.18 / 98.18 | 100.00 / 100.00 |
| historical | Electronic | 97.12 / 96.15 | 97.56 / 96.59 | 92.68 / 92.68 | 84.85 / 84.85 |
| historical | Vocals | 96.86 / 96.86 | 89.04 / 89.04 | 100.00 / 100.00 | 100.00 / 100.00 |
| historical | Strings | 83.76 / 75.21 → 85.96 / 77.19 | 86.49 / 77.48 → 89.91 / 80.73 | 95.24 / 90.48 | 89.66 / 68.97 |
| validation | Piano | 86.21 / 86.21 | 87.72 / 87.72 | 100.00 / 100.00 | 85.71 / 85.71 |
| validation | Vocals | 84.85 / 84.85 | 87.50 / 87.50 | 100.00 / 100.00 | 70.59 / 70.59 |
| independent | Strings | 87.50 / 81.25 | 90.32 / 83.87 | 100.00 / 92.31 | 100.00 / 100.00 |
| independent | Guitar | 98.25 / 94.74 | 96.43 / 92.86 | 100.00 / 100.00 | 92.31 / 92.31 |
| independent | Vocals | 84.06 / 84.06 | 82.54 / 82.54 | 100.00 / 100.00 | 70.59 / 70.59 |
| independent | Electronic | 94.92 / 94.92 | 96.55 / 96.55 | 100.00 / 100.00 | 85.71 / 85.71 |
| reserve | Piano | 88.14 / 88.14 | 86.21 / 86.21 | 100.00 / 100.00 | 75.00 / 75.00 |
| reserve | Strings | 87.10 / 83.87 → 88.52 / 85.25 | 85.25 / 81.97 → 86.67 / 83.33 | 100.00 / 100.00 | 100.00 / 100.00 |
| reserve | Vocals | 90.91 / 90.91 | 89.66 / 89.66 | 100.00 / 100.00 | 75.00 / 75.00 |
| reserve | Guitar | 98.25 / 98.25 | 94.55 / 94.55 | 100.00 / 100.00 | 92.31 / 92.31 |
| reserve | Electronic | 87.50 / 87.50 | 88.89 / 88.89 | 100.00 / 100.00 | 70.59 / 70.59 |

| Partition | Study | Full | Natural | Melody | Bass | Chords | Beat ms / BPM error | s / MiB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| development | rubato | 92.68 / 92.68 | 97.44 / 97.44 | 100.00 / 100.00 | 100.00 / 100.00 | 1 of 2 | 95.5 / 6.0 | 2.2 / 9.2 |
| development | swing-jazz | 100.00 / 100.00 | 96.77 / 96.77 | 96.77 / 96.77 | 100.00 / 100.00 | 2 of 2 | 4.5 / 3.0 | 2.4 / 8.8 |
| development | triplets | 97.14 / 94.29 | 95.65 / 92.75 | 95.65 / 95.65 | 61.54 / 61.54 | 2 of 2 | 6.1 / 3.0 | 2.1 / 9.6 |
| development | quiet-pop | 100.00 / 100.00 | 88.89 / 88.89 | 100.00 / 100.00 | 100.00 / 100.00 | 2 of 2 | 7.5 / 2.0 | 8.0 / 14.6 |
| held | concert | 87.80 / 82.93 | 87.18 / 82.05 | 100.00 / 100.00 | 80.00 / 60.00 | 1 of 2 | 8.3 / 0.0 | 1.3 / 15.8 |
| held | soul | 97.96 / 97.96 | 86.36 / 86.36 | 100.00 / 100.00 | 100.00 / 100.00 | 2 of 2 | 5.7 / 2.0 | 8.0 / 20.6 |
| held | chamber | 82.14 / 64.29 → 86.79 / 67.92 | 83.02 / 64.15 → 90.20 / 70.59 | 100.00 / 88.89 | 87.50 / 50.00 | 2 of 2 | 14.2 / 7.0 | 1.7 / 20.7 |
| held | syncopated | 100.00 / 100.00 | 100.00 / 100.00 | 85.71 / 85.71 | 100.00 / 100.00 | 2 of 2 | 5.2 / 5.0 | 1.4 / 22.0 |
| transfer | pedal-study | 86.67 / 83.33 | 85.71 / 82.14 | 100.00 / 100.00 | 85.71 / 71.43 | 2 of 3 | 4.1 / 1.0 | 2.4 / 23.8 |
| transfer | bowed-duet | 85.25 / 85.25 | 89.66 / 89.66 | 91.67 / 91.67 | 92.31 / 92.31 | 1 of 3 | 30.5 / 9.0 | 1.7 / 24.7 |
| transfer | plucked | 94.55 / 94.55 | 94.55 / 94.55 | 100.00 / 100.00 | 100.00 / 100.00 | 3 of 3 | 2.5 / 1.0 | 1.8 / 25.1 |
| transfer | vowel-pairs | 93.33 / 93.33 | 91.23 / 91.23 | 100.00 / 100.00 | 100.00 / 100.00 | 3 of 3 | 157.2 / 8.0 | 8.0 / 31.3 |
| transfer | broken-beat | 94.29 / 94.29 | 97.06 / 97.06 | 97.14 / 97.14 | 100.00 / 100.00 | 1 → 3 of 3 | 7.1 / 8.0 | 1.4 / 31.8 |
| validation | broken-sixths | 86.21 / 86.21 | 87.72 / 87.72 | 100.00 / 100.00 | 85.71 / 85.71 | 1 of 3 | 6.2 / 0.0 | 2.9 / 8.1 |
| validation | low-vowels | 84.85 / 84.85 | 87.50 / 87.50 | 100.00 / 100.00 | 70.59 / 70.59 | 2 of 3 | 53.4 / 0.0 | 11.0 / 16.6 |
| independent | modulating-strings | 87.50 / 81.25 | 90.32 / 83.87 | 100.00 / 92.31 | 100.00 / 100.00 | 2 of 3 | 19.6 / 2.0 | 2.3 / 9.1 |
| independent | offbeat-rock | 98.25 / 94.74 | 96.43 / 92.86 | 100.00 / 100.00 | 92.31 / 92.31 | 1 → 3 of 3 | 213.9 / 64.0 | 1.7 / 9.8 |
| independent | high-vowels | 84.06 / 84.06 | 82.54 / 82.54 | 100.00 / 100.00 | 70.59 / 70.59 | 3 of 3 | 8.6 / 0.0 | 8.9 / 15.3 |
| independent | electric-pickup | 94.92 / 94.92 | 96.55 / 96.55 | 100.00 / 100.00 | 85.71 / 85.71 | 3 of 3 | 34.7 / 2.0 | 2.1 / 16.9 |
| reserve | reserve-keys | 88.14 / 88.14 | 86.21 / 86.21 | 100.00 / 100.00 | 75.00 / 75.00 | 0 of 3 | 5.8 / 0.0 | 2.9 / 9.9 |
| reserve | reserve-strings | 87.10 / 83.87 → 88.52 / 85.25 | 85.25 / 81.97 → 86.67 / 83.33 | 100.00 / 100.00 | 100.00 / 100.00 | 1 → 2 of 3 | 47.6 / 2.0 | 2.2 / 11.4 |
| reserve | reserve-vocal | 90.91 / 90.91 | 89.66 / 89.66 | 100.00 / 100.00 | 75.00 / 75.00 | 3 of 3 | 8.3 / 1.0 | 7.6 / 17.3 |
| reserve | reserve-pickup | 98.25 / 98.25 | 94.55 / 94.55 | 100.00 / 100.00 | 92.31 / 92.31 | 1 → 2 of 3 | 219.4 / 63.0 | 2.7 / 17.1 |
| reserve | reserve-pulse | 87.50 / 87.50 | 88.89 / 88.89 | 100.00 / 100.00 | 70.59 / 70.59 | 2 of 3 | 106.5 / 4.0 | 1.8 / 20.2 |

</details>

### Reproduction and release checks

TypeScript, the Vite production build and all 223 unit tests passed locally. All 212 baseline unit tests passed on the untouched build. Browser integration, the long generated benchmark, all four extended partitions and the endurance suite also passed. Seven new regression cases failed when applied to the old engine. The browser suite exercised Yamaha stereo playback, repeated uploads and reanalysis, MIDI round trip, keyboard, touch, microphone simulation, Wait Mode, coaching, editor, undo and redo, saved arrangements, restoration, loops, rapid seeks, pause and resume, simulated background recovery, separation, offline reload and offline transcription. Voice attenuation in the generated speech and accompaniment test was 39.76 dB, with bass change −0.015 dB. The short and complete frame gates failed as documented above. A successful ordinary workflow does not clear either strict target.

Use Node 24, FFmpeg and Playwright Chromium. Prepare the Yamaha bank, stem and vocal weights as described in the [setup instructions](README.md) and the [build workflow](.github/workflows/check.yml). Use a fresh checkout and run the frame commands individually, with no other test process. The complete command reports all six passes before failing. The clock observer and trace runs belong in separate sessions. With a user recording, keep the preview on loopback, the file outside the checkout and the temporary results private. Never pass private files to hosted checks.

```sh
npm ci
npx playwright install --with-deps chromium
npm test
npm run build
npm run test:browser
npm run benchmark:frames
COMPLETE=1 npm run benchmark:frames
COMPLETE=1 LOCAL_ROLL=1 npm run benchmark:frames
COMPLETE=1 CLOCK_PROBE=1 npm run benchmark:frames
COMPLETE=1 PROBE_AUDIO="/absolute/path/to/local-recording.mp3" npm run benchmark:frames
unset PROBE_AUDIO PROBE_MIDI
CPU=1 LONG=1 CONTACT_SWEEP=1 npm run benchmark
for partition in historical validation independent reserve
do
  CPU=1 SET="$partition" npm run benchmark:extended
done
for seconds in 30 180 300 600 1800
do
  CPU=1 PLAY_THROUGH=1 REPLAY=1 HEAP_MIB=384 SECONDS_TO_TEST="$seconds" npm run benchmark:endurance
done
```

The first deployment [66ffc74](https://github.com/404MigzNotFound/LuminaKeys/commit/66ffc7455a48221d9cbef5b852ee46a332409208) passed [verification, Pages and the live tests](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52259007006) and [all eight extended jobs](https://github.com/404MigzNotFound/LuminaKeys/actions/runs/52259007017). The post-deploy comparison exposed an extra unused Tailwind rule generated from one word in the audit. A rebuild including the documentation reproduced the live HTML hash. Rewording the audio file description removes the extra rule so that the published bundle can match the original performance build byte for byte.

The production entry SHA-256 for this revision is `7ec1f52714187f4bebea8e4d956737ec30da60bf24c5b13c96b2a8e72e730ce7`. Use the matching commit in [Studio checks and Pages](https://github.com/404MigzNotFound/LuminaKeys/actions/workflows/check.yml?query=branch%3Amain) for the deployed entry comparison and the live browser result. [Extended audio regression](https://github.com/404MigzNotFound/LuminaKeys/actions/workflows/audio-lab.yml?query=branch%3Amain) runs eight jobs when the commit message contains `[audio-lab]`. The public browser suite uses generated input and a public speech fixture only.

[![Studio checks and Pages on main](https://github.com/404MigzNotFound/LuminaKeys/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/404MigzNotFound/LuminaKeys/actions/workflows/check.yml)
[![Extended audio regression on main](https://github.com/404MigzNotFound/LuminaKeys/actions/workflows/audio-lab.yml/badge.svg?branch=main)](https://github.com/404MigzNotFound/LuminaKeys/actions/workflows/audio-lab.yml)

---

## Earlier measurements

The entries below describe their original builds, test conditions and engine versions.

## Rechecking held notes, bass and backing voices · mixed v33 and direct v32

The reference for this round is [1e4eec0](https://github.com/404MigzNotFound/LuminaKeys/commit/1e4eec0720cb46592de4b0c8d1c6e46ebc22a1f0). A fresh Chromium run of that version gave 47 extra detections on the 13 historical studies, one fewer than the published 48. All comparisons in this section use the fresh result. The archived measurements below retain their original numbers.

### What changed between runs

| Problem | Evidence and intervention | Result and remaining risk |
| --- | --- | --- |
| Missing harmonized attacks | The vocal guide followed one pitch while separation removed a moving second voice. Require two rising partials, consistent phase movement, a measured release and no overlapping key in the original mix. | On the quiet pop study, 23 matches became 25 with one extra, then 25 with none after the bass checks. Alternating or straight-toned singers can still be missed. |
| Artificial bass, delayed repeats and tails | Compare the original and analysis signals for an actual low fundamental, a competing sustained bass and two upper tones. For a new bass attack require a valley, phase reset and stable tone on both sides. Require phase and envelope agreement before rejecting harmonics or joining a decay. | The triplet study went from 33 hits, five extras and one miss to 34 hits, four extras and no misses. An independent octave release or a fresh short attack can veto suppression. |
| A correct vocal note changed a chord name | Including the new harmony before chord analysis reduced correct labels from 24 to 23 of 31. Analyze the instrumental bed first. | 24 of 31 labels correct again. The initial combined build reached 348 matches, 43 extras and eight misses. |
| A bass entrance split a held inner voice | Energy at the shared frequency changed abruptly. A second or third upper partial sometimes continued at a steady tuning and falling level. Check for another key that could supply it, a real gap and a reset in either signal. | The triplet study kept all 34 hits and fell to two extras. An early version added a spurious attack to a syncopated study. Restricting the extra check on already continuous fundamentals to separated audio restored the original result. |
| Natural Piano cut off a pedal tone or put a held stretch in one hand | Check sustained support against the full voicing, retain the lower key under a passing upper voice and move eligible inner attacks between hands. Keep manual choices and original detections. | 321 to 329 matches and 30 to 28 extras on the historical set. The reach check is local. Some stretches remain. |
| Range control caused layout on playback | A 50-update test triggered 50 layouts. Removing the native thumb broke seeking, so that experiment was discarded. Containing the invisible native control between gestures kept the pointer mapping and required one layout in that test. | In the full desktop run the layout count fell from 2,410 to 167. The roll reuses its lane geometry with the existing artwork. No change to canvas resolution, animation density or effects. |
| Audio and video stalled under contention | A 6× desktop pass with other workloads active recorded a 1,049.9 ms window gap and ten nonpositive sample leads. A burst of slow polls now retains the instrument's existing maximum scheduling reserve for four seconds. Expensive chord dispatch yields only with more than 300 ms available and after making progress. | A deterministic 1.05 s stall after two slower polls previously caught both keys unqueued. Both now have over 900 ms lead in that test. Actual browser results follow below. |
| Timing probe saw a key from the preceding slow trial | At 0.30× an already lit key produced a false −500.63 ms contact. Start from a paused redraw and require the old key to clear. | A stuck key still fails. This measures highlight notification on the window clock and can include worker message latency. |
| Concurrent benchmarks replaced worker assets | A second build cleared the first study’s output mid-run. Give each benchmark its own temporary directory. Stream long generated WAVs over loopback to avoid expanding a half-hour fixture into a single browser automation message. | Check the per-study JSON in the ignored results directory. Only generated media goes through the fixture server. |

### MIDI-verified material

Each generated study round-trips its score through MIDI and verifies pitch, channel, count, onset and release within 2 ms. Audio processing used headless Chromium with WebGL disabled. Each detection can satisfy one reference note of the same pitch within 90 ms or, separately, 50 ms. Substitutions contribute one false positive and one false negative. TP, FP, FN, precision, recall, macro and worst use 90 ms. Pooled F1 uses event totals, macro F1 weights studies equally and worst F1 is the minimum per study. The melody and bass rows use their own reference subsets.

| Voice | TP | FP | FN | Precision | Recall | F1 | 50 ms F1 | Macro F1 | Worst F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full before | 341 | 47 | 15 | 87.89% | 95.79% | 91.67% | 89.52% | 91.39% | 82.14% |
| Full after | 348 | 41 | 8 | 89.46% | 97.75% | 93.42% | 91.28% | 93.22% | 82.14% |
| Natural before | 321 | 30 | 35 | 91.45% | 90.17% | 90.81% | 88.54% | 90.21% | 80.95% |
| Natural after | 329 | 28 | 27 | 92.16% | 92.42% | 92.29% | 90.04% | 91.81% | 83.02% |
| Melody before | 164 | 1 | 11 | 99.39% | 93.71% | 96.47% | 95.88% | 97.46% | 85.71% |
| Melody after | 164 | 1 | 11 | 99.39% | 93.71% | 96.47% | 95.88% | 97.46% | 85.71% |
| Bass before | 68 | 13 | 2 | 83.95% | 97.14% | 90.07% | 83.44% | 90.25% | 50.00% |
| Bass after | 69 | 11 | 1 | 86.25% | 98.57% | 92.00% | 85.33% | 92.85% | 61.54% |

The genre column groups fixtures by sound source. Each row uses the same MIDI verification and timing windows.

| Genre | TP | FP | FN | Precision | Recall | F1 | 50 ms F1 | Macro F1 | Worst F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Piano | 63 | 14 | 2 | 81.82% | 96.92% | 88.73% | 85.92% | 89.05% | 86.67% |
| Guitar | 58 | 2 | 1 | 96.67% | 98.31% | 97.48% | 97.48% | 97.27% | 94.55% |
| Electronic | 101 | 6 | 0 | 94.39% | 100.00% | 97.12% | 96.15% | 97.14% | 94.29% |
| Vocals | 77 | 2 | 3 | 97.47% | 96.25% | 96.86% | 96.86% | 97.10% | 93.33% |
| Strings | 49 | 17 | 2 | 74.24% | 96.08% | 83.76% | 75.21% | 83.69% | 82.14% |

| Study | 90 ms F1 | 50 ms F1 | FP | FN | Onset ms | Duration ms | Beat ms | Tempo error BPM | Runtime s | Heap MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| rubato | 92.68% | 92.68% | 3 | 0 | 7.87 | 427.89 | 95.51 | 6.00 | 3.27 | 8 |
| swing-jazz | 100.00% | 100.00% | 0 | 0 | 4.12 | 239.51 | 4.52 | 3.00 | 3.28 | 9.7 |
| triplets | 97.14% | 94.29% | 2 | 0 | 5.06 | 52.76 | 6.13 | 3.00 | 3.13 | 10.2 |
| quiet-pop | 100.00% | 100.00% | 0 | 0 | 7.69 | 79.46 | 7.51 | 2.00 | 16.55 | 15.1 |
| concert | 87.80% | 82.93% | 4 | 1 | 10.58 | 391.27 | 8.34 | 0.00 | 2.37 | 15.4 |
| soul | 97.96% | 97.96% | 0 | 1 | 6.57 | 29.96 | 5.7 | 2.00 | 11.53 | 21.2 |
| chamber | 82.14% | 64.29% | 9 | 1 | 23.69 | 76.47 | 14.17 | 7.00 | 3.09 | 20.5 |
| syncopated | 100.00% | 100.00% | 0 | 0 | 4.79 | 23.42 | 5.16 | 5.00 | 2.89 | 22 |
| pedal-study | 86.67% | 83.33% | 7 | 1 | 8.35 | 230.03 | 4.14 | 1.00 | 4.28 | 23.8 |
| bowed-duet | 85.25% | 85.25% | 8 | 1 | 18.67 | 92.53 | 30.47 | 9.00 | 2.85 | 24.7 |
| plucked | 94.55% | 94.55% | 2 | 1 | 5.12 | 91.13 | 2.47 | 1.00 | 2.75 | 25.1 |
| vowel-pairs | 93.33% | 93.33% | 2 | 2 | 7.23 | 35.74 | 157.15 | 8.00 | 12.33 | 28.8 |
| broken-beat | 94.29% | 94.29% | 4 | 0 | 4.23 | 35.45 | 7.11 | 8.00 | 1.75 | 9.4 |
| broken-sixths | 86.21% | 86.21% | 5 | 3 | 8.11 | 115.4 | 6.21 | 0.00 | 7.15 | 8.3 |
| low-vowels | 84.85% | 84.85% | 7 | 3 | 7.89 | 104.31 | 53.42 | 0.00 | 18.68 | 13.6 |
| modulating-strings | 87.50% | 81.25% | 8 | 0 | 23.05 | 33.3 | 19.6 | 2.00 | 5.71 | 8.7 |
| offbeat-rock | 98.25% | 94.74% | 1 | 0 | 28.05 | 104.25 | 213.91 | 64.00 | 6.50 | 9.3 |
| high-vowels | 84.06% | 84.06% | 9 | 2 | 6.83 | 44.46 | 8.58 | 0.00 | 18.20 | 15.8 |
| electric-pickup | 94.92% | 94.92% | 3 | 0 | 6.09 | 56.11 | 34.71 | 2.00 | 4.44 | 17.1 |

| Voice | TP | FP | FN | Precision | Recall | F1 | 50 ms F1 | Macro F1 | Worst F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Validation full | 53 | 12 | 6 | 81.54% | 89.83% | 85.48% | 85.48% | 85.53% | 84.85% |
| Validation Natural | 53 | 9 | 6 | 85.48% | 89.83% | 87.60% | 87.60% | 87.61% | 87.50% |
| Validation melody | 26 | 0 | 0 | 100.00% | 100.00% | 100.00% | 100.00% | 100.00% | 100.00% |
| Validation bass | 12 | 7 | 0 | 63.16% | 100.00% | 77.42% | 77.42% | 78.15% | 70.59% |
| Independent full | 113 | 21 | 2 | 84.33% | 98.26% | 90.76% | 88.35% | 91.18% | 84.06% |
| Independent Natural | 109 | 15 | 6 | 87.90% | 94.78% | 91.21% | 88.70% | 91.46% | 82.54% |
| Independent melody | 52 | 0 | 0 | 100.00% | 100.00% | 100.00% | 98.08% | 100.00% | 100.00% |
| Independent bass | 24 | 8 | 0 | 75.00% | 100.00% | 85.71% | 85.71% | 87.15% | 70.59% |

The first 13 titles are the published regression material, with 356 reference notes. The next two form the new validation set. The last four form a separate independent partition with new phrases. Its first evaluation was kept out of parameter selection. These sets share synthesis and decoding code. A final confirmation run on the independent set reproduced 113 matches, 21 extras and two misses. They are a limited check on generalization. The high and low voices are synthetic. No claim is made for every genre, live singer, microphone, recording or mix.

Historical full-score onset MAE changed from 8.31 to 8.27 ms and duration MAE from 130.57 to 123.04 ms. Natural duration MAE fell from 124.09 to 113.01 ms and bass duration MAE from 75.76 to 62.93 ms. The full score had 14 fragmentation flags and five near-repeat flags, previously 15 and seven. At 90 ms there were no octave substitutions on this material. At 50 ms there were three. The chamber study remained the weakest full score at both tolerances. Long piano releases, beat tracking and dense upper voices remain open problems.

Beat error is mean distance to the closest detected beat. Tempo error compares global BPM. Runtime sums per-file analysis times. Sampled JS heap excludes unobserved peaks, native audio, GPU and worker allocations. The historical run measured 49.46 seconds and 22 MiB before, 70.09 seconds and 28.8 MiB after, with different concurrent workloads. This is insufficient to attribute a processing-speed change. Validation labels were correct for three of six chords. Independent labels were correct for nine of 12. The independent set had 115 reference notes and scored 90.76% full F1, with 21 false positives and two misses. Its average beat error was 69.2 ms and its mean absolute tempo error was 17 BPM.

The engine still uses local Basic Pitch, CREPE Tiny and Spleeter. The tested alternatives were signal checks at multiple time scales and cross-checking recovered pitches in the original audio. [Harmonic summation](https://labrosa.ee.columbia.edu/~dpwe/papers/Klap06-multif0.pdf) and [TranskunWeb](https://github.com/manh9011/TranskunWeb) were considered. No replacement neural model completed a matched on-device comparison, so none was adopted. Instrument families in the table identify test sounds. They do not imply a separate trained model for every instrument.

### Playback, timing and private comparison

The software checks ran in Playwright on Linux using headless Chromium, CPU throttling through the page CDP session and software rendering. Desktop used 1280 × 800 at DPR 1. Mobile used touch emulation at 390 × 844 and DPR 2. These runs cannot establish native phone, GPU or physical speaker performance. A page throttle does not guarantee exactly 6× slower execution on every browser thread.

Elapsed time from navigation to a ready score, including fresh analysis before the 6× playback throttle, was 137.13 s on desktop and 170.03 s in mobile emulation for the revised engine. These are end-to-end observations under load. They do not isolate cold model initialization.

The frame recorder sampled only callbacks that reached the production worker paint call, excluded stationary preparation and the end screen, and skipped consecutive duplicate positions for the worker rate and intervals. Window rows measure requestAnimationFrame opportunities. Neither series represents confirmed display scanout. Interval columns use milliseconds. Over 25 counts intervals longer than 25 ms. Jumps count cursor steps that differed from the callback interval by over 8 ms. Long tasks include the play interaction. The observer cannot attribute all of them to app code. Late counts instrumented long-buffer starts with nonpositive lead, including startup. This proxy cannot detect every short source, wrong layer or audible dropout.

**Baseline** on the same private MP3 with both viewport sessions running concurrently

| Run | Hz | P95 | P99 | Max | Over 25 | Jumps | Tasks | Late |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop 1 roll | 56.184 | 16.8 | 50.0 | 166.7 | 408 | 9 | – | – |
| Desktop 1 window | 53.9 | 16.8 | 66.7 | 433.4 | 441 | – | 86 | 0 |
| Mobile 1 roll | 54.942 | 33.3 | 50.0 | 200.0 | 526 | 19 | – | – |
| Mobile 1 window | 52.928 | 33.3 | 83.2 | 383.4 | 500 | – | 100 | 0 |

**Intermediate build** on [4bcc9ae](https://github.com/404MigzNotFound/LuminaKeys/commit/4bcc9ae26c2b22c8c13f3333e2bd042d846c7fca)

Three full passes per viewport with other workloads running averaged 46.17 worker paints and 43.20 window callbacks per second on desktop, 39.55 and 39.80 on mobile. The worst worker interval was 1,083.3 ms and the worst window interval was 2,300 ms. Ten late sample calls occurred in a desktop pass and ten in a mobile pass.

**Revised scheduler** on [23a60b0](https://github.com/404MigzNotFound/LuminaKeys/commit/23a60b0923fc00c8bbd174356b1e053a4d5dd46e)

Pass 1 used a fresh profile and a new transcription, followed by two replays per viewport. The sample bank can prefetch before pressing Play. Several analyses and endurance checks overlapped these runs. The different levels of contention prevent a causal before-and-after FPS comparison. The clock and audio graph can run behind wall time on this host. The 59.9 Hz target and zero-stutter requirements remain unmet.

| Run | Hz | P95 | P99 | Max | Over 25 | Jumps | Tasks | Late |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop 1 roll | 36.018 | 66.7 | 200.1 | 1233.2 | 1639 | 111 | – | – |
| Desktop 1 window | 36.072 | 66.7 | 216.7 | 1283.2 | 1294 | – | 305 | 0 |
| Desktop 2 roll | 45.334 | 49.9 | 116.6 | 966.6 | 1106 | 30 | – | – |
| Desktop 2 window | 43.045 | 50.0 | 133.3 | 816.7 | 1054 | – | 207 | 0 |
| Desktop 3 roll | 49.407 | 33.4 | 83.3 | 483.3 | 1009 | 5 | – | – |
| Desktop 3 window | 44.623 | 50.0 | 133.2 | 700.0 | 1052 | – | 166 | 0 |
| Mobile 1 roll | 40.83 | 50.0 | 166.7 | 899.9 | 1336 | 87 | – | – |
| Mobile 1 window | 37.504 | 66.7 | 216.6 | 1016.7 | 1143 | – | 282 | 0 |
| Mobile 2 roll | 41.218 | 50.0 | 150.0 | 1933.3 | 1332 | 50 | – | – |
| Mobile 2 window | 40.24 | 50.0 | 199.9 | 3016.5 | 1046 | – | 237 | 0 |
| Mobile 3 roll | 42.75 | 50 | 100 | 616.8 | 1652 | 21 | – | – |
| Mobile 3 window | 42.145 | 50.0 | 133.3 | 583.3 | 1305 | – | 196 | 0 |

Across three passes the desktop roll averaged 43.59 moving paints per second and the window averaged 41.25 callbacks per second. Mobile averaged 41.60 and 39.96 respectively. All six reached the end, with zero nonpositive long-buffer leads. The smallest observed lead was 120.59 ms. That does not establish uninterrupted sound. The worker timestamps for the 164.98 s score spanned 173.19–195.54 s. Concurrent load affected audio progress as well as frame intervals.

The second mobile run included a 3,016.5 ms window gap, a 1,933.3 ms roll gap and a 1,501 ms long task. The cursor advanced only 334 ms across that roll gap. In other gaps the worker had predicted ahead and then moved back toward the audio clock. Forcing a monotonic cursor on the recorded second mobile pass would have held at least 188 more positions. That approach was rejected. Duplicate positions are excluded from moving-paint rates. Raw per-interval traces stayed local.

**Separate generated MIDI test without concurrent transcription**

Three complete 6× passes per viewport used the same 10.43 s generated MIDI study and recorder on both builds. Use `COMPLETE=1 PROBE_SECONDS=4 npm run benchmark:frames` to reproduce the fixture. Values are the mean and minimum rates across passes, the worst per-pass percentiles, maximum interval in ms and total intervals over 25 ms. The two builds were run sequentially. This check is sensitive to host load.

| Baseline | Mean Hz | Min Hz | P95 | P99 | Max | Over 25 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop roll | 44.01 | 37.41 | 83.3 | 166.6 | 316.7 | 242 |
| Desktop window | 33.54 | 21.82 | 150 | 400 | 799.9 | 274 |
| Mobile roll | 45.66 | 41.63 | 50 | 100 | 200 | 314 |
| Mobile window | 38.96 | 37.11 | 83.2 | 133.3 | 250.1 | 294 |

| Revised | Mean Hz | Min Hz | P95 | P99 | Max | Over 25 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop roll | 48.13 | 46.85 | 33.4 | 83.3 | 183.3 | 257 |
| Desktop window | 38.33 | 35.62 | 66.7 | 150 | 666.7 | 304 |
| Mobile roll | 45.12 | 38.81 | 50 | 83.4 | 216.6 | 340 |
| Mobile window | 41.88 | 34.62 | 99.9 | 133.4 | 250.1 | 252 |

Across the six generated passes, observed long tasks fell from 131 to 77, layouts from 810 to 74 and motion jumps from 43 to 21. Desktop averages improved. The mobile roll mean fell by 0.54 Hz and the longest mobile window interval was nearly unchanged. Three passes are too few to distinguish this small rate change from run-to-run variation. The first revised mobile pass had one nonpositive sample lead. The other five had none. The baseline had none. The first mobile run included a 419 ms long task during setup or playback. The original counters could not establish whether that task overlapped the late source. The complete recorder now saves the window time, source index, scheduled time, audio clock and sample offset when a source starts late.

A follow-up with that recorder caught a different cold-start miss on desktop. The ninth long-buffer source started 14.51 ms late, 355 ms into the window trace during a 71 ms task. No late starts were observed on its two replays. The mobile runs in that repeat had none. A prototype that pooled 32 disconnected gain pairs had no late starts in its six passes, but desktop roll throughput changed from 51.29 to 47.33 Hz and mobile from 50.57 to 47.58 Hz. The longest desktop roll interval increased from 200 to 550 ms. That tradeoff did not justify shipping the pool. The scheduling deadline remains a risk on a cold dense score.

A separate 12-second desktop trace recorded 12 layouts and 24 paints, down from 156 and 310 respectively in the initial trace. The traces had different background load. The revised trace still had 23 minor GC events, the longest 21.53 ms. It also had 249 Chromium dropped-frame markers and 156 compositor draw markers. The trace did not provide a reliable physical presentation series. Do not convert these markers to a display frame rate. There were 63 scheduler fill calls over 8 ms. The longest occupied 196.76 ms. Dispatching new audio nodes and managing samples remain costly. An audio scheduling reserve can cover some of these gaps without solving the main-thread stall.

### Private recording and piano-cover check

The local MP3 decoded to 164.98 s. Each tested build used fresh analysis with no saved score as input. The separate 176.30 s cover has different voicings and timing. I aligned pitch-class energy across the recordings and followed falling bars toward the keyboard in the supplied video. Some corresponding phrases use different octaves. The opening bass also differs in register. The video guided the review of voicing and sustained notes. It is not verified reference MIDI. No score was inferred from note count or visual overlap, and no audio, score, stems or pitch traces are included here.

Fresh desktop and mobile transcriptions agreed on the sequence of attacks. Against the old saved output, one extra full-score bass-register event coincided with a lower attack. Its independence is ambiguous in the mix. Natural Piano retained 990 notes in both versions. Forty hand assignments changed. Same-hand pairs spanning over an octave and overlapping by at least 25 ms fell from 64 to 33. This is a reach diagnostic. It cannot certify fingering or note accuracy. Twenty same-key intervals below 130 ms still warrant review. A short interval alone does not establish a false repeated attack.

The local [capture fix](https://github.com/404MigzNotFound/LuminaKeys/commit/8bce9f314b158033e21c36f4fef84dffe0aae9d5) changes the comparison worklet and its deadline. It leaves the playback engine and analysis versions unchanged. At identical offsets, the local comparison tool rendered full, Natural, melody, bass and chord parts alongside the original audio in adjoining windows of up to eight seconds. An empty final chord window was a rest. Forty-four captures timed out during the intermediate five-way stress run. The worklet now reports progress after each second of real PCM. Only new samples can renew the remaining time and four-second margin. All 44 affected windows completed on retry. The comparison exports normalize each side, so they cannot establish the original peak headroom. The comparison used waveform and note analysis. No speaker listening test was available.

All three versions produced 104 non-silent comparisons each across the 21 time windows. The note accuracy figures above use only the MIDI studies. No song-specific rules were added.

### Yamaha C5 and software timing

All 84 strike layers were checked. The sampled stress mix peaked at 0.9354 with zero clipped samples and zero fallbacks. The speed test steps from 0.25× to 1.25× in 0.05× increments. The worklet measures a threshold crossing in the actual piano signal downstream of the compressor. Contact compares the first observed active key with that crossing. Negative values mean early. The signed ranges and mean absolute errors below are milliseconds. The loaded run overlapped other studies. The separate run repeated the sweep after the endurance jobs finished.

| Run | Throttle | Attack range | Attack MAE | Contact range | Contact MAE | Fallbacks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Loaded | 1× | 1.09 to 4.00 | 1.26 | -118.93 to 90.20 | 39.86 | 0 |
| Loaded | 6× | -7.61 to 1.12 | 1.42 | -117.51 to 191.79 | 52.76 | 0 |
| Separate | 1× | 1.10 to 4.02 | 1.26 | -48.82 to 59.86 | 27.63 | 0 |
| Separate | 6× | 1.10 to 4.01 | 1.25 | 6.42 to 70.84 | 31.06 | 0 |

### Endurance and application checks

The long study transcribes generated audio, then runs the actual piano and transport for the complete score. Its 100 ms control polling is independent of rendering. The generated score includes 350 ms of padding. Playback time uses the audio clock. The device memory hint was 2 GiB, which does not impose a physical memory limit. The combined heap of all processes and native buffers is unknown.

| Seconds | Analysis s | Last onset s | Analysis heap MiB | Playback clock s | Playback heap MiB | Checkpoints | Missing samples | Reversals |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 30 | 9.57 | 29.67 | 14.5 | 30.41 | 21.4 | 1 | 0 | 0 |
| 180 | 58.11 | 179.66 | 51.2 | 180.42 | 24.4 | 6 | 0 | 0 |
| 300 | 106.70 | 299.66 | 81.4 | 300.47 | 16.4 | 10 | 0 | 0 |
| 600 | 220.35 | 599.66 | 103.8 | 600.45 | 18.5 | 20 | 0 | 0 |
| 1800 | 608.01 | 1799.66 | 305.8 | 1800.43 | 29.1 | 60 | 0 | 0 |

On the 30-minute run the sampled page heap ranged from 17.51 to 21.45 MiB at the checkpoints. Decoded audio in the cache ranged from 84.22 to 85.24 MiB. Audio-clock elapsed time minus transport position was 33.6 ms at the first checkpoint and 33.6 ms at the last. These samples cannot rule out all memory leaks, output gaps or device latency. The 30-minute check took about 34 minutes 49 seconds of wall time after analysis with concurrent workloads. A concurrent five-minute run exceeded the playback watchdog. The table reports the repeat with the original deadline unchanged.

The local test run passed 212 automated unit tests and the browser suite. The browser suite exercises real sampled output and model loads, offline reload and local transcription, version comparison and restoration, manual edits, undo and redo, MIDI round trips and simulated input, Wait Mode, practice controls, keyboard and touch. Added checks drive 24 quick seeks and an actual loop wrap. Headless tabs stayed visible, so the background pause test simulates the visibility notification and checks the real pause and resume. Physical MIDI, speakers, microphones and display latency remain unverified.

### Reproduction

The local production build matched all 161 deployed files at [8bce9f3](https://github.com/404MigzNotFound/LuminaKeys/commit/8bce9f314b158033e21c36f4fef84dffe0aae9d5), including the offline worker, model files and Yamaha bank. GitHub Actions passed the studio checks, live checks and all eight extended audio jobs for that revision.

Use Node 24, FFmpeg, the model and C5 preparation steps in the [README](README.md#verification) and a production build. Set `CHROMIUM_PATH` for a local Chromium binary if needed. Run the same commands on the baseline and candidate with the same browser and hardware. The old baseline needs the current scoring harness for the additional 50 ms column. Store each run’s JSON separately before the next one.

```sh
npm test
npm run build
npm run test:browser
CPU=1 SET=historical npm run benchmark:extended
CPU=1 SET=validation npm run benchmark:extended
CPU=1 SET=independent npm run benchmark:extended
CPU=1 LONG=1 CONTACT_SWEEP=1 npm run benchmark
for seconds in 30 180 300 600 1800
do
  CPU=1 PLAY_THROUGH=1 SECONDS_TO_TEST=$seconds npm run benchmark:endurance
done
PROBE_SECONDS=12 npm run benchmark:frames
COMPLETE=1 PROBE_AUDIO="/path/to/private.mp3" npm run benchmark:frames
```

Both the short frame regression and the complete test missed their existing pacing gates on this host. The last command records all three passes for both viewports before checking the strict targets. No private file is required for the generated studies. Omit `PROBE_AUDIO` to run a complete generated MIDI performance. Keep private recordings, excerpts, analysis, MIDI and diagnostic traces outside Git.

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
