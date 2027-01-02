# Lumina Keys player guide

[Open the studio ↗](https://404migznotfound.github.io/LuminaKeys/) · [Back to the gallery](../README.md)

[Controls](#start-playing) · [Piano sound](#yamaha-c5-acoustic-piano) · [Import and edit](#learn-and-correct-music) · [Arrangements](#choose-an-arrangement) · [Progress](#practice-and-progress) · [Offline use](#local-storage-and-offline-use)

## What’s new in v41 and v40

Mixed recordings use v41 after vocal separation. Solo piano recordings go directly to v40. Both check whether a high note belongs to a ringing string and whether a brief sound has a pitch of its own. Direct recordings also get a closer check for notes that fade in gradually. You can still review filtered notes in **Original detections**.

Balanced keeps a ringing bass under a passing note when the recording supports the sustain. Try **Practice → Note density → Minimal** to hear the tune and bass with fewer inner notes.

For a saved song, use [Reanalyze from Original](#refresh-a-saved-recording) to compare the new performance with your previous score before saving a separate revision. See the [audio audit](../AUDIO_AUDIT.md) for the measurements and their limits.

A lesson or adaptive practice can change the speed for that performance. Opening another song restores the speed you selected. Listening to a loop without playing along leaves the speed alone.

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

The [Salamander Grand Piano v3](https://archive.org/details/SalamanderGrandPianoV3) was recorded by Alexander Holm. We use the [FLAC edition remapped by kinwie](https://github.com/sfzinstruments/SalamanderGrandPiano) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Lumina Keys selects pitches and dynamic layers, trims silence and tails, fades and peak-matches them and encodes stereo MP3s. See [recording credits](../public/credits.txt).

The bank has 84 sustained recordings (21 roots at four strengths), 21 key releases, 18 resonance recordings and two pedal sounds. Manual keys use Tone.js Sampler. Scheduled playback shares the decoded recordings and uses individually cancellable Web Audio sources. In piano-only playback the scheduler queues 800–1,400 ms of audio on larger devices. It warms future samples from the audio clock even when the canvas stalls. It respects playback speed and the end of a selected loop. Playback with a backing track uses a shorter queue to follow the media clock. Each scheduled key compensates for its remaining hammer lead, pitch shift and the browser’s measured compressor delay. On constrained devices piano-only playback queues 760 ms of audio and adapts up to 1,140 ms after a long rendering delay. Live key presses still sound immediately. The engine preloads middle C, keeps upcoming layers in playing order and rechecks the next three when a key sounds. It blends nearby velocity layers when both are cached and capacity permits. A failed fetch gets one immediate retry after a short delay, then a cooldown. Nearby samples or a lightweight synth cover cold starts and unavailable samples. A compressor and a smooth peak ceiling protect the piano bus. The ceiling leaves normal levels unchanged. The bank is about 19.5 MiB compressed. To avoid repeatedly fetching evicted layers, the player keeps up to 12 MiB of encoded samples (6 MiB on constrained devices). The decoded sample cache targets 128 MiB or 88 MiB on constrained devices. Active voices can temporarily exceed the target. Scheduled notes use buffer offsets to skip leading silence without duplicating stereo samples.

Scheduled playback blends adjacent velocities smoothly when both layers are available. Bass and treble releases decay at different rates. A new strike damps a lifted key still sounding under pedal on the same channel. Repeated notes can still share a take because the bank has four recorded strengths per root and no alternate strikes.

## Learn and correct music

- **Upload audio** or drop an MP3, WAV, MID or MIDI file. The [Basic Pitch](https://github.com/spotify/basic-pitch-ts) model runs in a worker on 22,050 Hz mono audio. It checks for stereo cancellation, combines overlapping analysis windows, refines attacks from local energy and filters weak harmonics and duplicate tails. A local WebAssembly backend runs first, with WebGL and JavaScript fallbacks. The verifier follows the level and phase of individual pitches, checks short low notes for swept drum energy and looks for releases on either side of the model estimate. It compares phase and amplitude to distinguish overtones from separately played high notes and checks the original mix for quiet bass fundamentals. MIDI import skips percussion channel 10.
- **Live mic** captures pitch events for a new score. Press Stop to keep the notes. Raw microphone audio is never saved. Mic Wait mode listens for your playing during an existing lesson without echoing the detected keys. Use headphones and play each note again for repeated pitches.
- **Natural Piano** opens by default for newly analyzed MP3 and WAV files. In **Practice → Original**, switch between Minimal, Balanced and Detailed. Each density uses the same detected notes. Disable Natural Piano or press **Full score** to play every interpreted note. Use **Original detections** for the earlier detector output. **Melody** follows the sung part, including short syllables, and uses the instrumental line during breaks. For just the two outer parts, choose **Intermediate** in Practice and enable **Bass + lead** when chords are available. Switching preserves the playback position. Choose **Solo piano** to skip vocal separation. **Mixed recording** creates a separate instrumental backing that can be played alone or with the piano. The [Spleeter](https://github.com/deezer/spleeter) two-stem model runs locally before pitch detection. Basic Pitch transcribes the instruments. A separate pitch tracker follows the sung tune and plays it on piano. Turn off **Sung melody on piano** in Practice to keep just the accompaniment. Some vocals can bleed through and some instruments can lose detail.
- The detector checks changes in bass energy and phase before splitting a sustained note. Older mixed scores with a saved backing get this check in memory when opened, along with melody recovery if the original file is available. The saved score and manual edits stay unchanged. The version label distinguishes this review from a new analysis. New imports use **v41** for mixed recordings and **v40** for direct recordings. They check whether a suspected high key follows the tuning and decay of a lower string. On direct recordings, a rejected early fragment can help locate a quiet attack when phase and harmonics support the earlier start. Look for **Older analysis** in Practice to see when a full refresh is available. The numbers identify different analysis paths. Older scores remain playable.
- On a fresh mixed recording, [CREPE Tiny](https://github.com/marl/crepe) checks three points inside each detected vocal note. Three short checks of the original vocal signal guard against spurious low pitches when voices overlap. If the model is unavailable, the local tracker still works. The model runs in a worker and is included in **Save offline**. To apply V3 to a saved track, reanalyze the original and save the revision separately.
- For MP3s, the studio checks the encoder metadata against the length returned by the browser before removing padding. It preserves musical rests. The verifier measures the rise and decay of individual pitches, checks overlapping bass notes together and follows quiet chord tones under louder instruments. The sung line uses pitch stability and brief closures between syllables to separate repeated notes from vibrato.

A moving backing voice needs a matching pair of harmonics and its own attack and release in the original mix. Bass reattacks need a quiet gap and a change of phase. When a new bass stroke masks a sustained key, the detector checks the upper partials before adding another hammer. Balanced Natural Piano also checks the keys still held by each hand before moving an inner voice. These checks leave the original detections available for editing.

### Refresh a saved recording

1. Select the song in Library. Open **Practice** and choose **Full Mix / Vocals** for a mixed recording, or **Solo Piano** for piano alone.
2. Choose **Reanalyze from Original**. The studio decodes the saved file and starts new workers. You can cancel during processing. To fix one passage, set **From** and **To** and choose **Reanalyze selected section**. It uses up to four seconds of audio on each side, keeps the existing backing and tempo map, and replaces only attacks in the range.
3. Switch between **Saved** and **Revised**. Use **Capture piano** for each version at the same time. **Loop comparison** repeats one side until you switch or stop. A notice identifies nearby Yamaha layers used at the correct pitch. If a sampled voice was unavailable, retry capture after it loads.
4. Choose **Keep saved score** to discard the preview. To keep both, select **Revised**, set the level, hands, lead, interpretation and density, then choose **Save as new version**. The new entry opens with those settings and retains them when selected again. **Restore previous version** opens the earlier library item. Each saved score keeps its own practice history. Versions share the source recording. Each new separation can still use storage for a new backing track. To apply updated MP3 timing across an older song, refresh the whole recording. A section keeps the surrounding score’s timing.

### Timing and practice

- In **Audio mixer**, choose **Calibrate** and tap along with at least five clicks. A positive input adjustment compensates for late taps. Use **Reset timing** to return to zero. This preference changes practice timing only. The studio uses the browser’s output timestamp or its reported device latency for the roll. During steady piano auto-play it draws the roll and lit keys at the midpoint of the display frame. This leaves audio and practice timestamps unchanged. Speakers, Bluetooth and display timing can still vary.
- Open **Practice** to inspect the estimated key, tempo, meter and subdivision. Select a chord change to jump to it. A weak accent pattern may leave the meter uncertain. For a tracked voice, **Natural** smooths slides and vibrato, **Faithful** retains more of the measured detail and **Simplified** reduces weak, fast embellishments.
- Under **Solo a part**, choose Melody, Bass or Chords and press **Practice … notes**. These are piano parts inferred from the full score. Use **Both** hands to hear the entire part. **All** restores the arrangement choices.
- Amber edges flag lower-confidence notes. For new audio analyses, apply **Original detections** to inspect the pitch candidates before the final cleanup and arrangement. This view can contain duplicate or overlapping notes. It includes the tracked vocal line on mixed recordings.
- **Edit Notes** in the piano toolbar edits the falling bars. Click a bar, then press `Delete` or `Backspace` to remove it, `↑` or `↓` to move it a semitone, or `M` (or double-click) to merge it with the next note of the same pitch. The same actions appear as buttons. Changes save to the song as you make them; **Undo** or `Ctrl/Cmd+Z` reverses them while editing. Editing a built-in score creates your own copy.
- **Edit notes** in Practice opens the full interpreted score or the applied detection view. Adjust pitch, hand, fingering, onset, length and velocity. Audition, add or delete notes, then use **Undo** and **Redo** for up to 150 changes per editing session. Save a new song to keep the original. **Export MIDI** uses the applied arrangement, grouped by hand and channel. MIDI import preserves tempo changes, meter and CC64 sustain. Other controllers and pitch bends are omitted.
- Pitch detection, hand selection, tempo, key and finger suggestions are estimates. Solo instruments work best. Noise, octave doublings and dense mixes can confuse the microphone. For audio uploads the piano plays the original pitches from A0 to C8. The visual keyboard and practice targets fold notes outside C2 to C7 by octaves. Simultaneous octaves that land on the same compact key share one bar and one practice target. Turn on **Full-range MIDI** to practice the original octaves with an external keyboard. Original pitches remain available for editing and export.

### Natural Piano performance

New audio opens in **Natural Piano → Balanced**. The sung line follows the measured level of each syllable, including quiet phrase endings. The player shapes melody and backing separately, leaves space before a repeated key and preserves short connections between steps. The player never randomizes timing or forces a beat grid.

When a low harmony is still decaying, Natural Piano can catch it with a short half or full pedal. The pedal clears for a new bass, conflicting key or change of harmony. Explicit pedal events take priority. Switch to **Full score** to check the underlying attacks and to **Original detections** to review ambiguous pitches. Use **Reanalyze from Original** and save a new revision to apply the performance changes to an older recording. Existing edits keep their score.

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

Use **Library → Save offline** on the published HTTPS site to cache all velocities, effects and vocal separation assets. Wait for **Saved offline** before disconnecting. The service worker caches the app, model and worker assets, and saves other samples on demand. The studio checks for updates when you return, reconnect, and every five minutes while visible. It verifies the full download before switching releases. An idle tab refreshes automatically. A tab with an open panel, active or paused take, unsaved arrangement, recording, import or offline download waits until it is safe. Finish the song or use Restart while paused to return to the beginning. You can leave the other tabs open. Updates keep your local library, progress and downloaded sounds. Browser storage restrictions or eviction can remove these files. Offline mode requires a first online visit. A supported browser can install the site as a web app. Microphone and Web MIDI require permission on localhost or HTTPS.
