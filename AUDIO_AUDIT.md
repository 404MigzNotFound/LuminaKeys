# Lumina Keys audio audit

## Mixed v17 and direct v18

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
