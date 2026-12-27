import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, BookOpen, LibraryBig, Trophy, Sparkles, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, FileMusic,
  Gauge, Hand, Keyboard, LoaderCircle, Maximize, Mic, Minimize, Music2, Pause, Piano as Keys,
  Play, Repeat2, RotateCcw, SlidersHorizontal, Square, Type, Upload, Volume2, VolumeX, X, ZoomIn, ZoomOut } from 'lucide-react'
import '@fontsource-variable/geist'
import './styles.css'
import logo from './mark.svg'
import moon from './moon.svg'
import { AudioTranscriber } from './audioTranscriber.ts'
import { useInputs } from './inputs.ts'
import { Listener } from './listener.ts'
import { clamp, clock, demos, nameOf, rows } from './music.ts'
import type { Song } from './music.ts'
import { Piano } from './piano.ts'
import { PianoCanvas } from './PianoCanvas.tsx'
import { Transport } from './transport.ts'
import { arrange, beatOf, type Difficulty, type Hands } from './arrange.ts'
import { useLibrary } from './library.ts'
import { Effects, Editor, LibraryPanel, Practice, Progress, Sound } from './StudioPanels.tsx'
import { pianoPitch } from './music.ts'
import './studio.css'

type Panel = 'Practice' | 'Progress' | 'Edit notes' | 'Visuals' | 'Choose a song' | 'Keyboard controls' | 'Audio mixer' | 'How to play' | 'Upload audio'
const studio = new Transport()
const converter = new AudioTranscriber()
const listener = new Listener()
const coachMic = new Listener()
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
    console.warn('Offline cache unavailable in this browser.')
  })
}
let instrument: Piano | undefined

function Slider({ name, value, min = 0, max = 1, step = .01, change }: {
  name: string, value: number, min?: number, max?: number, step?: number, change: (v: number) => void
}) {
  return <input className="slider" type="range" min={min} max={max} step={step} value={value}
    aria-label={name} aria-valuetext={max === 1 ? Math.round(value * 100) + '%' : value.toFixed(2) + ' times'}
    style={{ '--level': (value - min) / (max - min) * 100 + '%' } as CSSProperties}
    onChange={e => change(e.currentTarget.valueAsNumber)} />
}

function Art({ song }: { song: Song }) {
  if (song === demos[0]) return <img className="cover" src={moon} alt="" />
  const Icon = song.kind === 'Audio' ? FileMusic : song.kind === 'Live' ? Mic : Music2
  return <span className={'cover cover-icon ' + (song === demos[2] ? 'sky' : '')}><Icon size={23} /></span>
}

function Timeline({ song, time, seek }: { song: Song, time: number, seek: (s: number) => void }) {
  const progress = time / song.duration * 100
  const bars = useMemo(() => Array.from({ length: 160 }, (_, i) => {
    const height = 1 + 18 * Math.max(song.peaks[i*2], song.peaks[i*2+1])
    return 'M' + (i*5+2.5) + ' ' + (22-height) + 'v' + height*2
  }).join(''), [song])
  return <div className="timeline flex items-center">
    <time>{clock(time)}</time>
    <div className="wave relative min-w-0 flex-1" style={{ '--level': progress + '%' } as CSSProperties}>
      <svg viewBox="0 0 800 44" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="played">
          <stop offset={progress + '%'} stopColor="#bd9bff"/><stop offset={progress + '%'} stopColor="#4d5064"/>
        </linearGradient></defs>
        <path stroke="url(#played)" strokeLinecap="round" strokeWidth="2.6" fill="none"
          d={bars} />
      </svg>
      <span className="playhead" />
      <input type="range" className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label="Song position" min={0} max={song.duration} value={time} step="any"
        aria-valuetext={clock(time) + ' of ' + clock(song.duration)}
        onKeyDown={e => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            seek(time + (e.key === 'ArrowRight' ? 1 : -1))
          }
        }}
        onChange={e => seek(e.currentTarget.valueAsNumber)} />
    </div>
    <time>{clock(song.duration)}</time>
  </div>
}

function Dialog({ title, close, children }: { title: string, close: () => void, children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} onCancel={close} aria-labelledby="dialog-heading"
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="dialog-inner">
      <div className="mb-5 flex items-center justify-between">
        <h2 id="dialog-heading">{title}</h2>
        <button className="icon-button" aria-label="Close" onClick={close}><X /></button>
      </div>
      {children}
    </div>
  </dialog>
}

function App() {
  const t = studio
  const [panel, setPanel] = useState<Panel | null>(null)
  const [song, setSong] = useState(t.song)
  const lib = useLibrary()
  const [hands, setHands] = useState<Hands>('Both')
  const [difficulty, setDifficulty] = useState<Difficulty>('Original')
  const [earPending, askEar] = useState(false)
  const [result, setResult] = useState('')
  const queue = useRef<Song[]>([])
  const earRequest = useRef(0)
  const [octave, setOctave] = useState(4)
  const currentOctave = useRef(4)
  const [labels, setLabels] = useState(true)
  const [mic, setMic] = useState<'off' | 'asking' | 'on'>('off')
  const [task, setTask] = useState('')
  const [removeVocals, setRemoveVocals] = useState(true)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [pan, setPan] = useState(40)
  const [, force] = useState(0)
  const update = useCallback(() => force(i => i + 1), [])
  const input = useRef<HTMLInputElement>(null)
  const previousVolume = useRef(.78)
  const dragDepth = useRef(0)
  const session = useRef(0)
  const uploadId = useRef(0)
  const live = mic !== 'off'

  const unlock = useCallback(() => {
    try {
      if (!instrument) {
        instrument = new Piano()
        t.connect(instrument)
      }
      void instrument.unlock().catch(() => setError('Enable audio playback in your browser to hear the piano.'))
    } catch { setError('Web Audio could not start in this browser.') }
  }, [t])

  const toggle = useCallback(() => {
    if (t.listening || mic === 'asking') return
    if (t.playing) t.pause()
    else { unlock(); t.play() }
    update()
  }, [t, mic, unlock, update])
  const shift = useCallback((step: number) => {
    currentOctave.current = clamp(currentOctave.current + step, 3, 7)
    setOctave(currentOctave.current)
  }, [])
  const midi = useInputs(t, currentOctave, shift, unlock, toggle, !!panel)

  useEffect(() => {
    // Prime the first acoustic notes without starting speaker playback.
    try {
      instrument ??= new Piano()
      instrument.onStatus = update
      t.connect(instrument)
    } catch { setError('Web Audio is unavailable in this browser.') }
    const warm = window.setTimeout(() => {
      try { converter.warm() } catch { /* Upload will retry in the foreground. */ }
    }, 800)
    const visibility = () => {
      if (!document.hidden) return
      t.pause()
      t.clearHands()
      if (t.listening) stopMic()
      stopEar()
      update()
    }
    const fullscreen = () => setExpanded(!!document.fullscreenElement)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement && !document.querySelector('dialog[open]'))
        setExpanded(false)
    }
    window.addEventListener('keydown', escape)
    document.addEventListener('fullscreenchange', fullscreen)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.clearTimeout(warm)
      document.removeEventListener('fullscreenchange', fullscreen)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('keydown', escape)
      converter.cancel()
      listener.stop()
      coachMic.stop()
      t.dispose()
      instrument?.dispose()
      instrument = undefined
    }
  }, [t, update])

  function show(next: Panel) {
    if (next !== 'Visuals' && next !== 'Audio mixer') t.pause()
    setPanel(next)
  }

  function select(next: Song, fromList = false) {
    if (!fromList) queue.current = []
    stopEar()
    t.loop = false
    t.load(arrange(next, 'Original', 'Both'))
    t.setWait(next.kind === 'Lesson')
    t.setCoach(next.kind === 'Lesson')
    setHands('Both')
    setDifficulty('Original')
    setSong(next)
    setResult('')
    setError('')
    setPanel(null)
    setPan(40)
    lib.played(next)
    update()
  }
  function runList(songs: Song[]) {
    if (!songs.length) return
    queue.current = songs.slice(1)
    select(songs[0],true)
    unlock()
    t.play()
  }

  useEffect(() => {
    t.onError = setError
    t.onTake = (score, take) => {
      if (!take.correct) return
      lib.record(score,take,difficulty + ' · ' + hands,difficulty==='Original' && hands==='Both')
      setResult(take.accuracy + '% accuracy · ' + take.correct + ' hits')
    }
    t.onEnd = () => { if (queue.current.length) runList(queue.current) }
  })

  function apply(level:Difficulty, side:Hands, inPlace=false) {
    const position = t.time, resume = inPlace && t.playing, coaching = t.coaching
    const range = t.loopRegion, active = t.loop
    const arrangement = arrange(song,level,side)
    if (!arrangement.notes.length) return
    t.load(arrangement)
    t.loopRegion = range
    t.loop = active
    t.seek(inPlace ? position : range && active ? range[0] : 0)
    t.setCoach(inPlace ? coaching : true)
    if (resume) t.play()
    setDifficulty(level)
    setHands(side)
    setPanel(null)
    setResult('')
  }

  function stopEar() {
    ++earRequest.current
    coachMic.stop()
    t.setEar(false)
    askEar(false)
    update()
  }
  async function listen(on: boolean) {
    if (!on || earPending) { stopEar(); return }
    t.pause()
    setPanel(null)
    setError('')
    askEar(true)
    const serial = ++earRequest.current
    let previous = new Set<number>()
    try {
      const ready = await coachMic.start(held => {
        if (serial !== earRequest.current || !t.ear) return
        for (const p of previous) if (!held.has(p)) t.release('ear:' + p)
        for (const p of held.keys()) if (!previous.has(p)) t.press('ear:' + p, p)
        previous = new Set(held.keys())
      }, stopEar, false)
      if (!ready || serial !== earRequest.current) return
      t.setEar(true)
      t.setWait(true)
      askEar(false)
      if (document.hidden) stopEar()
      update()
    } catch {
      if (serial === earRequest.current) {
        stopEar()
        setError('Microphone unavailable. Check your site permission and input device.')
      }
    }
  }

  function cancelUpload() {
    ++uploadId.current
    converter.cancel()
    setTask('')
  }
  async function upload(file?: File, separate = panel === 'Upload audio' ? removeVocals : true) {
    if (!file) return
    if (live) stopMic()
    if (t.ear || earPending) stopEar()
    if (task) cancelUpload()
    t.pause()
    setRemoveVocals(true)
    const job = ++uploadId.current
    setPanel(null)
    setError('')
    try {
      const next = /\.midi?$/i.test(file.name) ? await (await import('./midi.ts')).readMidi(file) :
        await converter.transcribe(file, message => {
          if (job === uploadId.current) setTask(message)
        }, separate)
      if (job === uploadId.current) select(lib.save(next))
    } catch (err) {
      if (job === uploadId.current)
        setError(err instanceof Error ? err.message : 'Cannot transcribe this recording.')
    } finally {
      if (job === uploadId.current) setTask('')
    }
  }
  function stopMic() {
    ++session.current
    const song = listener.stop()
    t.listening = false
    t.live.clear()
    setMic('off')
    if (song) select(lib.save({ ...song, beat: beatOf(song.notes) }))
    else if (t.liveStart) setError('No clear notes detected. Try playing closer to the mic.')
    t.liveStart = 0
    update()
  }
  async function startMic() {
    t.pause()
    setError('')
    setMic('asking')
    const id = ++session.current
    try {
      const ok = await listener.start(held => { t.live = held }, stopMic)
      if (!ok || id !== session.current) return
      t.listening = true
      t.liveStart = performance.now()
      setMic('on')
      if (document.hidden) stopMic()
    } catch (err) {
      if (id !== session.current) return
      stopMic()
      setError(err instanceof DOMException ? 'Microphone unavailable. Check the device and site permission.' :
        err instanceof Error ? err.message : 'Could not start microphone.')
    }
  }

  function setVolume(piano: number) {
    if (piano > 0) previousVolume.current = piano
    t.setVolume(piano)
    update()
  }
  async function fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (expanded) setExpanded(false)
    else {
      setExpanded(true)
      try { await document.documentElement.requestFullscreen?.() }
      catch { /* The in-page focus layout remains available on iOS and in embeds. */ }
    }
  }
  const feedback = t.coach.grade && performance.now()-t.coach.changedAt < 1000 ? t.coach.grade : ''
  const waiting = t.playing && t.pending.size > 0
  const activeNames = [...t.live.keys()].sort((a, b) => a - b).map(nameOf).join('  ·  ')
  const zoomPan = (step: number) => setPan(x => clamp(x + step, 0, 100))
  const switchButton = (text: string, icon: ReactNode, active: boolean, action: () => void, title: string) =>
    <button type="button" className="mode" title={title} aria-pressed={active}
      disabled={live && text !== 'Labels'} onClick={() => { action(); update() }}>{icon}{text}</button>

  return <main style={{ '--left':t.colors[0], '--right':t.colors[1] } as CSSProperties} className={'studio' + (expanded ? ' expanded' : '')}
    onDragEnter={e => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        dragDepth.current++
        setDragging(true)
      }
    }}
    onDragOver={e => e.preventDefault()}
    onDragLeave={() => { if (--dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false) } }}
    onDrop={e => {
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      void upload(e.dataTransfer.files[0])
    }}>
    <input hidden ref={input} type="file" accept=".mp3,.wav,.mid,.midi,audio/mpeg,audio/wav,audio/midi" aria-label="Audio file"
      onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />

    <header className="topbar">
      <div className="shell flex h-full items-center justify-between gap-3">
        <h1 className="flex shrink-0 items-center"><img src={logo} alt=""/>Lumina Keys</h1>
        <nav className="studio-nav" aria-label="Studio">
          <button disabled={live} aria-label="Library" title="Library" onClick={()=>show('Choose a song')}><LibraryBig/><span>Library</span></button>
          <button disabled={live} aria-label="Practice" title="Practice" onClick={()=>show('Practice')}><BookOpen/><span>Practice</span></button>
          <button disabled={live} aria-label="Progress" title="Progress" onClick={()=>show('Progress')}><Trophy/><span>Progress</span></button>
        </nav>
        <div className="header-tools flex items-center">
          <button className="primary" disabled={live || !!task} onClick={() => setPanel('Upload audio')}>
            <Upload /><span>Upload<span className="long"> audio</span></span>
          </button>
          <button className={'mic-button' + (live || t.ear || earPending ? ' recording' : '')} disabled={!!task}
            onClick={() => t.ear || earPending ? stopEar() : live ? stopMic() : void startMic()}>
            {live ? <Square size={15} fill="currentColor" /> : <Mic />}
            {t.ear ? 'Stop mic' : earPending ? 'Cancel' : live ? mic === 'on' ? 'Stop' : 'Cancel' : <span><span className="long">Live </span>mic</span>}
          </button>
          <span className="divider" />
          <button className="icon-button" title="Keyboard controls & MIDI" aria-label="Keyboard controls"
            onClick={() => setPanel('Keyboard controls')}><Keyboard size={22}/></button>
          <button className="icon-button help" title="How to play" aria-label="How to play"
            onClick={() => setPanel('How to play')}><CircleHelp /></button>
        </div>
      </div>
    </header>

    <div className="shell workspace">
      <section className="songbar" aria-label="Lesson">
        {live ? <>
          <div className="song flex items-center"><span className="cover cover-icon"><Mic /></span>
            <div><h2>{mic === 'on' ? 'Listening' : 'Waiting for permission'}</h2>
              <p>Play a melody, then stop to practice.</p></div>
          </div>
          <div className="live-pitches">{activeNames || <AudioLines />}</div>
          <time>{t.liveStart ? clock((performance.now() - t.liveStart) / 1000) : '0:00'}</time>
        </> : <>
          <button className="song flex min-w-0 items-center text-left" onClick={() => show('Choose a song')}
            aria-label={'Choose a song, current song ' + song.title}>
            <Art song={song}/>
            <div className="min-w-0">
              <div className="flex items-center gap-2"><h2 className="truncate">{song.title}</h2><ChevronDown size={17} /></div>
              <div className="song-meta flex items-center"><span className="truncate">{song.backing ? t.mix + ' · Vocals removed' : song.artist}</span><span className="tag">{song.kind}</span></div>
            </div>
          </button>
          <Timeline time={t.time} song={song} seek={s => { t.seek(s); update() }} />
          <div className="mix flex items-center justify-end">
            <button className="icon-button mute" title="Mute or restore piano" aria-label={t.pianoVolume ? 'Mute piano' : 'Unmute piano'}
              onClick={() => setVolume(t.pianoVolume ? 0 : previousVolume.current)}>
              {t.pianoVolume ? <Volume2 /> : <VolumeX />}
            </button>
            <Slider name="Piano volume" value={t.pianoVolume} change={v => setVolume(v)} />
            <span className="divider" />
            <button className="icon-button" title="Audio mixer" aria-label="Audio mixer"
              onClick={() => setPanel('Audio mixer')}><SlidersHorizontal /><span className="preset-name">{instrument?.preset ?? 'Grand Piano'}</span></button>
          </div>
        </>}
      </section>

      <section className="instrument" aria-label="Piano roll">
        <div className="viewport" style={zoom ? { width: '200%', left: -pan + '%' } : undefined}>
          <PianoCanvas transport={t} labels={labels} unlock={unlock} onUpdate={update} />
        </div>
        <div className="stage-tools flex items-center justify-between">
          <div className="roll-options">
            {!live && song.kind === 'Audio' && <div className="part-switch" role="group" aria-label="Piano arrangement">
              <button aria-pressed={difficulty==='Original' && hands==='Both'} onClick={()=>apply('Original','Both',true)}>Full score</button>
              <button aria-pressed={difficulty==='Beginner' && hands==='Both'} onClick={()=>apply('Beginner','Both',true)}>Melody</button>
            </div>}
            {!live && song.backing && <button className="listen-part" aria-label="Instrumental playback"
              title="Listen to the instruments with vocals removed" disabled={t.ear}
              aria-pressed={t.mix!=='Piano'} onClick={()=>{
                unlock()
                t.setMix(t.mix==='Piano' ? 'Instruments' : 'Piano')
                update()
              }}><AudioLines size={16}/><span>Instruments</span></button>}
            <div className="legend flex items-center">
              <span><i/>Left hand</span><span><i/>Right hand</span>
            </div>
          </div>
          <div className="flex gap-2">
            <button className="stage-button" title="Visuals" aria-label="Visuals" onClick={()=>show('Visuals')}><Sparkles/></button>
            {zoom && <>
              <button className="stage-button" disabled={pan === 0} aria-label="Show lower keys" onClick={() => zoomPan(-25)}><ChevronLeft /></button>
              <button className="stage-button" disabled={pan === 100} aria-label="Show higher keys" onClick={() => zoomPan(25)}><ChevronRight /></button>
            </>}
            <button className="stage-button" title={zoom ? 'Show all keys' : 'Zoom keyboard'}
              aria-label={zoom ? 'Show all keys' : 'Zoom keyboard'} onClick={() => setZoom(!zoom)}>
              {zoom ? <ZoomOut/> : <ZoomIn/>}
            </button>
            <button className="stage-button" title={expanded ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => void fullscreen()}>
              {expanded ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
        {waiting && <div className="waiting" role="status"><Hand size={17} />Play {[...t.pending].map(nameOf).join(' + ')}</div>}
        {!live && (t.coaching || t.sustain || t.ear || t.loopRegion) &&
          <button className="score-strip" onClick={()=>show('Practice')} aria-label="Practice settings">
            {t.ear && <span>Mic on</span>}{t.sustain && <span>Pedal</span>}
            {t.loopRegion && t.loop && <span>{clock(t.loopRegion[0])}–{clock(t.loopRegion[1])}</span>}
            {t.coaching && <><span>{hands} · {song.kind === 'Audio' && difficulty === 'Beginner' ? 'Melody' : difficulty}</span>
              <strong>{feedback || (t.coach.correct + t.coach.errors ? t.coach.accuracy + '%' : 'Ready')}</strong></>}
          </button>}
        {result && !t.playing && t.time >= t.song.duration && !live &&
          <button className="waiting take-result" onClick={()=>show('Progress')}>{result} · Progress</button>}
        {(error || task || lib.warning) && <div className="toast" role={error ? 'alert' : 'status'}>
          {task && <LoaderCircle className="animate-spin" size={17} />}
          {error || task || lib.warning}
          <button aria-label={task ? 'Cancel transcription' : 'Dismiss'} onClick={() => { if (task) cancelUpload(); setError(''); lib.warn('') }}><X size={17} /></button>
        </div>}
      </section>

      <section className="controls" aria-label="Practice controls">
        <div className="speed flex items-center">
          <Gauge size={19} /><span>Speed</span>
          <Slider name="Practice speed" min={.25} max={1.25} step={.05} value={t.speed} change={v => { t.setSpeed(v); update() }} />
          <button onClick={() => { t.setSpeed(1); update() }} title="Reset speed" aria-label="Reset speed">{t.speed.toFixed(2)}×</button>
        </div>
        <div className="transport flex items-center justify-center">
          <button className="icon-button" title="Restart" aria-label="Restart" disabled={live} onClick={() => { t.seek(0); update() }}><RotateCcw /></button>
          <button className="play" title={t.playing ? 'Pause' : 'Play'} aria-label={t.playing ? 'Pause' : 'Play'}
            disabled={live} onClick={toggle}>{t.playing ? <Pause fill="currentColor"/> : <Play fill="currentColor" />}</button>
          <button className="icon-button" title="Repeat song" aria-label="Repeat song" disabled={live}
            aria-pressed={t.loop} onClick={() => { t.loop = !t.loop; if (t.loop && t.loopRegion) t.seek(t.loopRegion[0]); update() }}><Repeat2 /></button>
        </div>
        <div className="modes flex items-center justify-end">
          {switchButton('Wait mode', <Hand />, t.wait, () => { if (t.ear) stopEar(); t.setWait(!t.wait) }, 'Wait for you to play each note or chord')}
          {switchButton('Auto-play', <Keys />, t.auto, () => t.setAuto(!t.auto), 'Play the piano part automatically')}
          {switchButton('Labels', <Type />, labels, () => setLabels(!labels), 'Show note names on the bars and piano')}
        </div>
      </section>
    </div>

    {dragging && <div className="drop-overlay"><Upload size={32}/>Drop an MP3, WAV or MIDI file</div>}
    {panel && <Dialog title={panel} close={() => setPanel(null)}>
      {panel === 'Upload audio' && <>
        <button className="dropzone" onClick={() => input.current?.click()}>
          <Upload size={28}/><strong>Drop an MP3, WAV or MIDI file here</strong>
          <span>or choose a file from your device</span>
        </button>
        <button className="setting" role="switch" aria-label="Remove vocals" aria-checked={removeVocals}
          onClick={()=>setRemoveVocals(v=>!v)}>
          <span>Remove vocals<small>Turn off for a solo piano recording or an instrumental track.</small></span><i/>
        </button>
        <p>MP3 and WAV files open with bass, chords and lead together. Vocal removal runs on this device and can take a few minutes. MIDI files keep their original notes.</p>
      </>}
      {panel === 'Choose a song' && <LibraryPanel song={song} lib={lib} art={s=><Art song={s}/>} select={s=>select(s)}
        playlist={runList} busy={!!task} upload={()=>setPanel('Upload audio')}/>}
      {panel === 'Practice' && <Practice reanalyze={()=>void upload(song.source,true)} song={song} t={t} hands={hands} difficulty={difficulty} apply={apply}
        update={update} listen={v=>void listen(v)} select={s=>select(s)} edit={()=>setPanel('Edit notes')}
        download={()=>void import('./midi.ts').then(m=>m.exportMidi(t.song))}/>}
      {panel === 'Progress' && <Progress song={song} lib={lib} select={s=>select(s)}/>}
      {panel === 'Edit notes' && <Editor song={song} time={t.time} save={s=>select(lib.save(s))}
        audition={m=>{unlock();t.press('preview',pianoPitch(m));window.setTimeout(()=>t.release('preview'),500)}}/>}
      {panel === 'Visuals' && <Effects t={t} update={update}/>}
      {panel === 'Audio mixer' && <div className="mixer">
        <div>
          <div className="flex justify-between"><span>Piano</span><span>{Math.round(t.pianoVolume * 100)}%</span></div>
          <Slider name="Piano" value={t.pianoVolume} change={v => setVolume(v)} />
        </div>
        {song.backing ? <>
          <div className="segments" aria-label="Playback sound" role="group">
            {(['Piano','Instruments','Both'] as const).map(m=>
              <button key={m} disabled={t.ear && m!=='Piano'} aria-pressed={t.mix===m}
                onClick={()=>{ unlock(); t.setMix(m); update() }}>{m}</button>)}
          </div>
          <div>
            <div className="flex justify-between"><span>Instrumental volume</span><span>{Math.round(t.instrumentVolume*100)}%</span></div>
            <Slider name="Instrumental volume" value={t.instrumentVolume} change={v=>{t.setInstrumentVolume(v);update()}}/>
          </div>
          <p>Instruments plays the separated backing, including the bass and drums. Some vocals may remain. Mic Wait mode silences the backing.</p>
        </> : song.source ? <p>Choose Practice → Remove vocals to create an instrumental backing for this song.</p> :
          <p>Upload an MP3 or WAV with Remove vocals enabled to listen to the instruments.</p>}
        {instrument && <Sound piano={instrument} update={update}/>}
      </div>}
      {panel === 'Keyboard controls' && <>
        <div className="flex items-center justify-between">
          <button className="icon-button" aria-label="Lower octave" disabled={octave <= 3} onClick={() => shift(-1)}><ChevronLeft/></button>
          <span>{nameOf(12 * octave)} – {nameOf(Math.min(96, 12 * octave + 23))}</span>
          <button className="icon-button" aria-label="Higher octave" disabled={octave >= 7} onClick={() => shift(1)}><ChevronRight/></button>
        </div>
        {rows.map((row, i) => <div key={row} className="mapping">{[...row].map((key, j) => {
          const p = (octave + i) * 12 + j
          return p <= 96 && <div key={key}><kbd>{key}</kbd><small>{nameOf(p)}</small></div>
        })}</div>)}
        <p>Use [ and ] to shift octaves. Press P to play or pause. Hold Space for sustain. In Wait mode you can enter chord notes one at a time.</p>
        <button className="secondary mt-5 w-full" onClick={() => void midi.midi()}><Keys/>{midi.connected ? 'Disconnect MIDI' : 'Connect MIDI keyboard'}</button>
        <p role="status">{midi.message || (midi.connected && (midi.devices.join(', ') || 'Waiting for a MIDI device…'))}</p>
      </>}
      {panel === 'How to play' && <div className="guide">
        <h3>Choose your music</h3><p>Select the song title for demos or upload an MP3 or WAV. Live mic captures detected notes until you press Stop.</p>
        <h3>Follow the falling notes</h3><p>Play as each bar meets the piano and hold for its length. The legend shows each hand’s color. Use Practice to isolate one hand. Tap the keys or use a keyboard.</p>
        <h3>Practice at your pace</h3><p>Turn on Wait mode to stop for every chord. You play the piano part while this is on. Auto-play takes over when Wait mode is off. Full score plays bass, chords and lead together. Melody simplifies the notes for one-hand practice. Choose Instruments to hear the separated backing.</p>
        <button className="secondary mt-5 w-full" onClick={() => setPanel('Keyboard controls')}><Keyboard />Keyboard controls</button>
      </div>}
    </Dialog>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
