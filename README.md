# Lumina Keys

[Open the piano studio](https://404migznotfound.github.io/LuminaKeys/)

Learn from an MP3, WAV, MIDI file, microphone performance, or a built-in score. All transcription and playback run on your device. The public GitHub Pages build uses no paid API, account, external sample service or application backend.

## Start playing

Select **Library** to choose a song. The demos are beginner arrangements of Moonlight Sonata, Ode to Joy and Twinkle, Twinkle, Little Star. The first is a study transposed to A minor. On your first visit, tap **Play my first note** to start at middle C. Open **Progress → First five notes** to return. On a phone the lesson zooms in on the keys you need. The zoom button restores the full keyboard.

Play when a bar reaches its matching key. The default colors are purple for left hand and cyan for right hand. Imported recordings use an estimated hand split that can cross middle C. Tap the keys, play a MIDI keyboard or use the two chromatic computer rows.

| Input | Action |
| --- | --- |
| `Z S X D C V G B H N J M` | Lower octave starting at C3 |
| `Q 2 W 3 E R 5 T 6 Y 7 U` | Upper octave starting at C4 |
| `[` and `]` | Shift both rows. The keyboard covers C2 to C7 |
| `P` | Play or pause |
| Hold Space or MIDI CC64 | Sustain. Release to damp the strings |
| Waveform | Drag to seek or use the arrow keys for one-second steps |
| Speed | Choose 0.25× to 1.25×. Press the number to restore 1.00× |
| Keyboard icon | See current mappings or enable Web MIDI |
| Zoom and arrow buttons | Enlarge and move across the keyboard |
| Sparkles | Customize both hand colors or toggle reactive effects |

## Yamaha C5 acoustic piano

Open **Audio mixer** for Grand Piano, Soft Piano, Bright Piano or Cinematic Piano. The presets change how touch selects recorded dynamics and how much room reverb you hear. For mixed recordings, choose **Piano**, **Instruments** or **Both**. The main volume and mute controls follow the instruments when they play alone. The mixer keeps separate levels for the piano and the backing. Normal playback never plays the original upload. In **Practice → Compare by ear**, set the From and To times and select **Capture piano**. The studio records up to eight seconds from the piano output at normal speed. Use **Hear original** and **Hear piano** to switch at the same offset in the phrase, or download the local WAV. Recapture after changing the time range, part or interpretation. The comparison includes vocals from the original. The two excerpts are peak-normalized separately. MIDI velocity, pen pressure and where you touch a key affect how hard it plays. The upper end of a white key gives a softer strike.

The [Salamander Grand Piano v3](https://archive.org/details/SalamanderGrandPianoV3) was recorded by Alexander Holm. We use the [FLAC edition remapped by kinwie](https://github.com/sfzinstruments/SalamanderGrandPiano) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Lumina Keys selects pitches and dynamic layers, trims silence and tails, fades and peak-matches them and encodes stereo MP3s. See [recording credits](public/credits.txt).

The bank has 84 sustained recordings (21 roots at four strengths), 21 key releases, 18 resonance recordings and two pedal sounds. Manual keys use Tone.js Sampler. Scheduled playback shares the decoded recordings and uses individually cancellable Web Audio sources. The scheduler queues 150–420 ms of audio independently of canvas updates. The queue fills while playback runs. Each scheduled key compensates for its remaining hammer lead, pitch shift and the browser’s measured compressor delay. On constrained devices piano-only playback queues 360 ms of audio and adapts up to 700 ms after a long rendering delay. Live key presses still sound immediately. The engine preloads middle C, keeps upcoming layers in playing order and rechecks the next three when a key sounds. It blends nearby velocity layers when both are cached and capacity permits. A failed fetch gets one immediate retry after a short delay, then a cooldown. Nearby samples or a lightweight synth cover cold starts and unavailable samples. A compressor and a smooth peak ceiling protect the piano bus. The ceiling leaves normal levels unchanged. The bank is about 19.5 MiB compressed. Decoded audio uses a larger working set with eviction of idle samples and lower memory targets on devices reporting 4 GB of RAM or less.

## Learn and correct music

- **Upload audio** or drop an MP3, WAV, MID or MIDI file. The [Basic Pitch](https://github.com/spotify/basic-pitch-ts) model runs in a worker on 22,050 Hz mono audio. It checks for stereo cancellation, combines overlapping analysis windows, refines attacks from local energy and filters weak harmonics and duplicate tails. MIDI import skips percussion channel 10.
- **Live mic** captures pitch events for a new score. Press Stop to keep the notes. Raw microphone audio is never saved. Mic Wait mode listens for your playing during an existing lesson without echoing the detected keys. Use headphones and play each note again for repeated pitches.
- **Natural Piano** opens by default for newly analyzed MP3 and WAV files. In **Practice → Original**, switch between Minimal, Balanced and Detailed. Each density uses the same detected notes. Disable Natural Piano or press **Full score** to play every interpreted note. Use **Original detections** for the earlier detector output. **Melody** follows the sung part, including short syllables, and uses the instrumental line during breaks. For just the two outer parts, choose **Intermediate** in Practice and enable **Bass + lead** when chords are available. Switching preserves the playback position. Choose **Solo piano** to skip vocal separation. **Mixed recording** creates a separate instrumental backing that can be played alone or with the piano. The [Spleeter](https://github.com/deezer/spleeter) two-stem model runs locally before pitch detection. Basic Pitch transcribes the instruments. A separate pitch tracker follows the sung tune and plays it on piano. Turn off **Sung melody on piano** in Practice to keep just the accompaniment. Some vocals can bleed through and some instruments can lose detail.
- The detector checks changes in bass energy and phase before splitting a sustained note. Older mixed scores with a saved backing get this check in memory when opened, along with melody recovery if the original file is available. The saved score and manual edits stay unchanged. The version label distinguishes this review from a new analysis. New mixed recordings use **v17**. Direct recordings use **v18**. The numbers identify different analysis paths. Older scores remain playable.
- For MP3s, the studio checks the encoder metadata against the length returned by the browser before removing padding. It preserves musical rests. The verifier measures the rise and decay of individual pitches, checks overlapping bass notes together and follows quiet chord tones under louder instruments. The sung line uses pitch stability and brief closures between syllables to separate repeated notes from vibrato.

### Refresh a saved recording

1. Select the song in Library. Open **Practice** and choose **Separate vocals** for a mixed recording. Leave it off for solo piano.
2. Choose **Reanalyze from Original**. The studio decodes the saved file and starts new workers. You can cancel during processing. To fix one passage, set **From** and **To** and choose **Reanalyze selected section**. It uses up to four seconds of audio on each side, keeps the existing backing and tempo map, and replaces only attacks in the range.
3. Switch between **Saved** and **Revised**. Use **Capture piano** for each version at the same time. **Loop comparison** repeats one side until you switch or stop. A notice identifies nearby Yamaha layers used at the correct pitch. If a sampled voice was unavailable, retry capture after it loads.
4. Choose **Keep saved score** to discard the preview or **Save as new version** to keep both. **Restore previous version** opens the earlier library item. Each saved score keeps its own practice history. Versions share the source recording. Each new separation can still use storage for a new backing track. To apply updated MP3 timing across an older song, refresh the whole recording. A section keeps the surrounding score’s timing.

### Timing and practice

- In **Audio mixer**, choose **Calibrate** and tap along with at least five clicks. A positive input adjustment compensates for late taps. Use **Reset timing** to return to zero. This preference changes practice timing only. The studio uses the browser’s output timestamp or its reported device latency for the roll. Speakers, Bluetooth and display timing can still vary.
- Open **Practice** to inspect the estimated key, tempo, meter and subdivision. Select a chord change to jump to it. A weak accent pattern may leave the meter uncertain. For a tracked voice, **Natural** smooths slides and vibrato, **Faithful** retains more of the measured detail and **Simplified** reduces weak, fast embellishments.
- Under **Solo a part**, choose Melody, Bass or Chords and press **Practice … notes**. These are piano parts inferred from the full score. Use **Both** hands to hear the entire part. **All** restores the arrangement choices.
- Amber edges flag lower-confidence notes. For new audio analyses, apply **Original detections** to inspect the pitch candidates before the final cleanup and arrangement. This view can contain duplicate or overlapping notes. It includes the tracked vocal line on mixed recordings.
- **Edit notes** opens the full interpreted score or the applied detection view. Adjust pitch, hand, fingering, onset, length and velocity. Audition, add or delete notes, then use **Undo** and **Redo** for up to 150 changes per editing session. Save a new song to keep the original. **Export MIDI** uses the applied arrangement, grouped by hand and channel. MIDI import preserves tempo changes, meter and CC64 sustain. Other controllers and pitch bends are omitted.
- Pitch detection, hand selection, tempo, key and finger suggestions are estimates. Solo instruments work best. Noise, octave doublings and dense mixes can confuse the microphone. For audio uploads the piano plays the original pitches from A0 to C8. The visual keyboard and practice targets fold notes outside C2 to C7 by octaves. Simultaneous octaves that land on the same compact key share one bar and one practice target. Turn on **Full-range MIDI** to practice the original octaves with an external keyboard. Original pitches remain available for editing and export.

### Choose an arrangement

| Level | What you play |
| --- | --- |
| Beginner | One melodic line. Choose Both and turn on Basic bass for spaced left-hand notes. |
| Intermediate | Melody and moving bass, with light chord support when recognized. Bass + lead keeps one line per hand. |
| Advanced | Fuller chords and recorded broken-chord patterns, with a target of five keys and one octave per hand including held notes. |
| Original | All interpreted notes with suggested hands. Dense passages can exceed a player's reach. |

Finger numbers run from 1 for the thumb to 5 for the little finger. Adjust them to fit your reach. Try one hand at a time before combining the parts.

## Practice and progress

Wait mode pauses for the required pitches. You can enter a chord one note at a time. In free-time scoring, Perfect is within 45 ms, Good within 105 ms, and Early or Late within 230 ms. Misses include wrong or skipped notes. Wait mode credits each target once, including a strike up to 110 ms before the prompt, and pauses auto-play. For timed practice choose **Try in time** after a lesson. A two-beat count-in leads into the exercise at 0.70×. Auto-play never earns hits.

Choose a suggested loop such as **Hardest** for a dense passage or set times in seconds and press **Set loop**. **Adaptive speed** slows a timed take by 0.05× below 70% accuracy or 60% timing with at least three targets. It also increases speed after two strong takes. Enable automatic speed increases to gain 0.05× after two consecutive timed takes with at least three targets, 90% pitch accuracy and 85% Perfect or Good timing on each take, capped at 1.25×. A scored song or loop with a hit saves a take when it finishes. Seeking starts a new attempt. Progress shows separate assisted and timed bests for complete original arrangements with both hands, alongside historical mastery.

Earn two XP per hit, one extra for Perfect and 50 more for reaching 25 correct notes in a local calendar day. Every 250 XP adds a level. **Progress** includes streaks, achievements, five progressive lessons, personal bests and the latest 100 takes.

## Local storage and offline use

The Library keeps recent selections, favorites and ordered playlists. Imported files, their notes, edits and mic scores are saved in IndexedDB on the current browser. Progress and lists use local storage. Removing a song removes its local library entry and playlist references. Clearing site data can delete all local work. Export MIDI before moving devices.

Use **Library → Save offline** on the published HTTPS site to cache all velocities, effects and vocal separation assets. Wait for **Saved offline** before disconnecting. The service worker caches the app, model and worker assets, and saves other samples on demand. Browser storage restrictions or eviction can remove these files. Offline mode requires a first online visit. A supported browser can install the site as a web app. Microphone and Web MIDI require permission on localhost or HTTPS.

## Build and deploy

Use Node.js 22.18+ and npm. The setup script copies the bundled Basic Pitch model and prepares the piano bank. With FFmpeg and libmp3lame installed, it converts a pinned revision of the FLAC recordings. Without FFmpeg, local builds reuse the compressed bank from the deployed site. The first build needs internet access.

| Location | Purpose |
| --- | --- |
| `src/App.tsx`, `src/StudioPanels.tsx`, `src/styles.css`, `src/studio.css` | React studio, controls and responsive layout |
| `src/piano.ts`, `src/timing.ts`, `src/Calibration.tsx`, `src/scheduler.ts`, `src/transport.ts`, `src/inputs.ts` | Sampled instrument, playback clock and keyboard controllers |
| `src/recording.ts`, `src/audioTranscriber.ts`, `src/pitch.worker.ts`, `src/transcription.ts`, `src/analysis.ts`, `src/versions.ts`, `src/listener.ts` | File and microphone analysis |
| `src/review.ts`, `src/review.worker.ts`, `src/evidence.ts`, `src/partials.ts`, `src/rhythm.ts`, `src/harmony.ts` | Saved-score review, transient evidence, pulse and chord tracking |
| `src/lead.ts`, `src/lead.worker.ts` | Sung pitch tracking and piano melody recovery |
| `src/comparison.ts`, `src/capture.js`, `src/trim.ts` | Local A/B playback and sample alignment |
| `src/stems.ts`, `src/stems.worker.ts`, `scripts/separator.py` | Stereo vocal separation and model conversion |
| `src/music.ts`, `src/arrange.ts`, `src/natural.ts`, `src/voicing.ts`, `src/midi.ts`, `src/practice.ts` | Demos, arrangements, file interchange and scoring |
| `src/PianoCanvas.tsx`, `src/roll.ts` | Touch controls, cached keyboard and animation |
| `src/library.ts`, `scripts/`, `public/` | Local data, sample packaging, attribution and offline caching |

See the [audio audit](AUDIO_AUDIT.md) for before-and-after measurements, the held-out studies and known limitations. In the 92-second synthetic study, the revised engine found all 414 attacks and removed the last extra fragment. Median onset error fell from 5.90 to 4.08 ms. The fast 48 kbps MP3 improved from 41.59 to 2.88 ms in matched CPU tests. Dense mixes remain harder. A separate syncopated stream retained all 34 target notes but produced three more extras than the previous release. Inspect **Original detections** and check the bass and chord parts before exporting.

GitHub Actions runs unit tests, browser tests and the generated audio benchmark, publishes the tested `dist` directory from `main` to GitHub Pages, checks the deployed HTML against the build and runs browser checks again on the public URL. Browser checks use real sampled voices, a generated stereo WAV with known pitches and onsets, a speech and instrumental mixture with a measured bass and voice level, both inference models, and simulated microphone and MIDI inputs. Physical devices and room acoustics can vary.

### Verification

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
SECONDS_TO_TEST=30 npm run benchmark:endurance
```

Run `npm run benchmark` with FFmpeg on the path for the four generated audio cases. The test verifies the MIDI reference, runs the real models in Chromium and writes local analysis to ignored `test-results/`. Set `AUDITION=1` for paired WAV comparisons or `LONG=1` for the extended study. Use **Actions → Extended audio regression → Run workflow** or include `[audio-lab]` in the tip commit to run all seven jobs. The endurance studies use 30, 180, 300 and 600 seconds of generated audio with an emulated mobile viewport and memory hint. They test cancellation and recovery before transcription. Keep personal recordings and listening exports outside version control.

### Run locally

```sh
git clone https://github.com/404MigzNotFound/LuminaKeys.git
cd LuminaKeys
npm ci
npm run dev
```
