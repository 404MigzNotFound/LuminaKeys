import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, FileMusic,
  Gauge, Hand, Keyboard, LoaderCircle, Maximize, Mic, Minimize, Music2, Pause, Piano as Keys,
  Play, Plus, Repeat2, RotateCcw, SlidersHorizontal, Square, Type, Upload, Volume2, VolumeX, X, ZoomIn, ZoomOut } from 'lucide-react'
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

type Panel = 'Choose a song' | 'Keyboard controls' | 'Audio mixer' | 'How to play' | 'Upload audio'
const studio = new Transport()
const converter = new AudioTranscriber()
const listener = new Listener()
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
  return <div className="timeline flex items-center">
    <time>{clock(time)}</time>
    <div className="wave relative min-w-0 flex-1" style={{ '--level': progress + '%' } as CSSProperties}>
      <svg viewBox="0 0 800 44" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="played">
          <stop offset={progress + '%'} stopColor="#bd9bff"/><stop offset={progress + '%'} stopColor="#4d5064"/>
        </linearGradient></defs>
        <path stroke="url(#played)" strokeLinecap="round" strokeWidth="2.6" fill="none"
          d={Array.from({ length: 160 }, (_, i) => {
            const height = 1 + 18 * Math.max(song.peaks[i * 2], song.peaks[i * 2 + 1])
            return 'M' + (i * 5 + 2.5) + ' ' + (22 - height) + 'v' + height * 2
          }).join(' ')} />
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
  const [library, setLibrary] = useState<Song[]>(demos)
  const [octave, setOctave] = useState(4)
  const currentOctave = useRef(4)
  const [labels, setLabels] = useState(true)
  const [mic, setMic] = useState<'off' | 'asking' | 'on'>('off')
  const [task, setTask] = useState('')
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
    t.onError = setError
    const warm = window.setTimeout(() => {
      try { converter.warm() } catch { /* Upload will retry in the foreground. */ }
    }, 800)
    const visibility = () => {
      if (!document.hidden) return
      t.pause()
      t.clearHands()
      if (t.listening) stopMic()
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
      t.dispose()
      instrument?.dispose()
      instrument = undefined
    }
  }, [t, update])

  function select(next: Song) {
    t.load(next)
    setSong(next)
    setError('')
    setPanel(null)
    setPan(40)
    if (next.kind !== 'Demo')
      setLibrary(all => [next, ...all.filter(s => s !== next && s.kind !== 'Demo').slice(0, 4), ...demos])
    update()
  }
  function cancelUpload() {
    ++uploadId.current
    converter.cancel()
    setTask('')
  }
  async function upload(file?: File) {
    if (!file) return
    if (live) stopMic()
    if (task) cancelUpload()
    const job = ++uploadId.current
    setPanel(null)
    setError('')
    try {
      const next = await converter.transcribe(file, message => {
        if (job === uploadId.current) setTask(message)
      })
      if (job === uploadId.current) select(next)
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
    if (song) select(song)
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

  function setVolume(piano: number, original = t.trackVolume) {
    if (piano > 0) previousVolume.current = piano
    t.setVolume(piano, original)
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
  const waiting = t.playing && t.pending.size > 0
  const activeNames = [...t.live.keys()].sort((a, b) => a - b).map(nameOf).join('  ·  ')
  const zoomPan = (step: number) => setPan(x => clamp(x + step, 0, 100))
  const switchButton = (text: string, icon: ReactNode, active: boolean, action: () => void, title: string) =>
    <button type="button" className="mode" title={title} aria-pressed={active}
      disabled={live && text !== 'Labels'} onClick={() => { action(); update() }}>{icon}{text}</button>

  return <main className={'studio' + (expanded ? ' expanded' : '')}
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
    <input hidden ref={input} type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" aria-label="Audio file"
      onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />

    <header className="topbar">
      <div className="shell flex h-full items-center justify-between gap-3">
        <h1 className="flex shrink-0 items-center"><img src={logo} alt=""/>Lumina Keys</h1>
        <div className="header-tools flex items-center">
          <button className="primary" disabled={live || !!task} onClick={() => setPanel('Upload audio')}>
            <Upload /><span>Upload<span className="long"> audio</span></span>
          </button>
          <button className={'mic-button' + (live ? ' recording' : '')} disabled={!!task}
            onClick={() => live ? stopMic() : void startMic()}>
            {live ? <Square size={15} fill="currentColor" /> : <Mic />}
            {live ? mic === 'on' ? 'Stop' : 'Cancel' : <span><span className="long">Live </span>mic</span>}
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
          <button className="song flex min-w-0 items-center text-left" onClick={() => setPanel('Choose a song')}
            aria-label={'Choose a song, current song ' + song.title}>
            <Art song={song}/>
            <div className="min-w-0">
              <div className="flex items-center gap-2"><h2 className="truncate">{song.title}</h2><ChevronDown size={17} /></div>
              <div className="song-meta flex items-center"><span className="truncate">{song.artist}</span><span className="tag">{song.kind}</span></div>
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
              onClick={() => setPanel('Audio mixer')}><SlidersHorizontal /></button>
          </div>
        </>}
      </section>

      <section className="instrument" aria-label="Piano roll">
        <div className="viewport" style={zoom ? { width: '200%', left: -pan + '%' } : undefined}>
          <PianoCanvas transport={t} labels={labels} unlock={unlock} onUpdate={update} />
        </div>
        <div className="stage-tools flex items-center justify-between">
          <div className="legend flex items-center">
            <span><i/>Left hand</span><span><i/>Right hand</span>
          </div>
          <div className="flex gap-2">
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
        {(error || task) && <div className="toast" role={error ? 'alert' : 'status'}>
          {task && <LoaderCircle className="animate-spin" size={17} />}
          {error || task}
          <button aria-label={task ? 'Cancel transcription' : 'Dismiss'} onClick={() => { cancelUpload(); setError('') }}><X size={17} /></button>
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
            aria-pressed={t.loop} onClick={() => { t.loop = !t.loop; update() }}><Repeat2 /></button>
        </div>
        <div className="modes flex items-center justify-end">
          {switchButton('Wait mode', <Hand />, t.wait, () => t.setWait(!t.wait), 'Wait for you to play each note or chord')}
          {switchButton('Auto-play', <Keys />, t.auto, () => t.setAuto(!t.auto), 'Play the piano part automatically')}
          {switchButton('Labels', <Type />, labels, () => setLabels(!labels), 'Show note names on the bars and piano')}
        </div>
      </section>
    </div>

    {dragging && <div className="drop-overlay"><Upload size={32}/>Drop an MP3 or WAV to transcribe</div>}
    {panel && <Dialog title={panel} close={() => setPanel(null)}>
      {panel === 'Upload audio' && <>
        <button className="dropzone" onClick={() => input.current?.click()}>
          <Upload size={28}/><strong>Drop an MP3 or WAV here</strong>
          <span>or choose a file from your device</span>
        </button>
        <p>Basic Pitch finds the notes in your browser. Clear recordings of one instrument work best.</p>
      </>}
      {panel === 'Choose a song' && <>
        {library.map((s, i) => <button key={i} className="song-choice" onClick={() => select(s)}>
          <Art song={s}/><div className="min-w-0 flex-1 text-left"><strong className="block truncate">{s.title}</strong>
            <p className="truncate">{s.artist} · {clock(s.duration)}</p></div>
          {s === song && <Check size={19} color="#c3a6ff" />}
        </button>)}
        <button className="secondary mt-4 w-full" disabled={!!task} onClick={() => setPanel('Upload audio')}><Plus/>Upload audio</button>
      </>}
      {panel === 'Audio mixer' && <div className="mixer">
        {['Piano synth', 'Original track'].map((label, i) => {
          const value = i ? t.trackVolume : t.pianoVolume
          return <div key={label}>
            <div className="flex justify-between"><span>{label}</span><span>{Math.round(value * 100)}%</span></div>
            <Slider name={label} value={value} change={v => i ? setVolume(t.pianoVolume, v) : setVolume(v)} />
          </div>
        })}
        {!song.source && <p>The original track plays when you load an audio file.</p>}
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
        <p>Use [ and ] to shift octaves. Press Space to play or pause. In Wait mode you can enter chord notes one at a time.</p>
        <button className="secondary mt-5 w-full" onClick={() => void midi.midi()}><Keys/>{midi.connected ? 'Disconnect MIDI' : 'Connect MIDI keyboard'}</button>
        <p role="status">{midi.message || (midi.connected && (midi.devices.join(', ') || 'Waiting for a MIDI device…'))}</p>
      </>}
      {panel === 'How to play' && <div className="guide">
        <h3>Choose your music</h3><p>Select the song title for demos or upload an MP3 or WAV. Live mic captures detected notes until you press Stop.</p>
        <h3>Follow the falling notes</h3><p>Play as each bar meets the piano and hold for its length. Purple is the left hand. Cyan begins at middle C. Tap the keys or use a keyboard.</p>
        <h3>Practice at your pace</h3><p>Turn on Wait mode to stop for every chord. You play the piano part while this is on. Auto-play takes over when Wait mode is off. Use the mixer to lower the original recording.</p>
        <button className="secondary mt-5 w-full" onClick={() => setPanel('Keyboard controls')}><Keyboard />Keyboard controls</button>
      </div>}
    </Dialog>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App />)
