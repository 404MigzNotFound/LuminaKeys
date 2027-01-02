import { engine } from './versions.ts'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, BookOpen, LibraryBig, Trophy, Sparkles, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, FileMusic,
  Gauge, Hand, Keyboard, LoaderCircle, Maximize, Mic, Minimize, Music2, Pause, Piano as Keys,
  Play, Repeat2, RotateCcw, SlidersHorizontal, Square, Type, Upload, Download, PencilLine, Volume2, VolumeX, X, ZoomIn, ZoomOut } from 'lucide-react'
import '@fontsource-variable/geist'
import './styles.css'
import logo from './mark.svg'
import moon from './moon.svg'
import { AudioTranscriber, needsReview } from './audioTranscriber.ts'
import { useInputs } from './inputs.ts'
import { Listener } from './listener.ts'
import { editNote, audioScore, chordEnd, clamp, clock, demos, isBlack, nameOf, pianoPitch, rows } from './music.ts'
import type { Note, NoteEdit, Song } from './music.ts'
import { Piano } from './piano.ts'
import { PianoCanvas } from './PianoCanvas.tsx'
import { Transport } from './transport.ts'
import { beatOf, lessons, interpreted, defaults, arrangement as arrangePart, type Difficulty, type Hands } from './arrange.ts'
import { useLibrary } from './library.ts'
import { keepOpen, watchUpdates } from './updates.ts'
import { Calibration } from './Calibration.tsx'
import { Effects, Editor, LibraryPanel, Practice, Progress, Sound, SourceChoice, ThemeChoice } from './StudioPanels.tsx'
import { SaveMedia } from './SaveMedia.tsx'
import './studio.css'

type Panel = 'Practice' | 'Progress' | 'Edit notes' | 'Visuals' | 'Choose a song' | 'Keyboard controls' | 'Audio mixer' | 'How to play' | 'Upload audio' | 'Export'
const studio = new Transport()
const converter = new AudioTranscriber()
const listener = new Listener()
const coachMic = new Listener()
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
  const Icon = audioScore(song) ? FileMusic : song.kind === 'Live' ? Mic : Music2
  return <span className={'cover cover-icon ' + (song === demos[2] ? 'sky' : '')}><Icon size={23} /></span>
}

function Timeline({ song, transport, seek }: { song: Song, transport: Transport, seek: (s: number) => void }) {
  // Keep the range accessible while moving its indicator. No React
  // render or SVG path reconciliation is needed for a clock update.
  const wave=useRef<HTMLDivElement>(null)
  const elapsed=useRef<HTMLTimeElement>(null)
  const range=useRef<HTMLInputElement>(null)
  useLayoutEffect(()=>{
    // Keep both waveforms static. Move the clip and its contents by
    // opposite amounts so the peaks never change phase or scale.
    const track=wave.current!, input=range.current!, label=elapsed.current!
    const head=track.querySelector<HTMLElement>('.playhead')!
    const clip=track.querySelector<HTMLElement>('.played')!
    const peaks=clip.querySelector('svg')!
    transport.onPosition=()=>{
      const t=transport.time, percent=t/song.duration*100
      head.style.transform='translateX('+percent+'%)'
      clip.style.transform='translateX('+(percent-100)+'%)'
      peaks.style.transform='translateX('+(100-percent)+'%)'
      input.value=String(t)
      const text=clock(t)
      if(label.textContent!==text){
        label.textContent=text
        input.setAttribute('aria-valuetext',text+' of '+clock(song.duration))
      }
    }
    return () => { transport.onPosition = () => {} }
  },[transport,song])
  useLayoutEffect(()=>{ transport.onPosition() })
  const time = transport.time
  const bars = useMemo(() => Array.from({ length: 160 }, (_, i) => {
    const height = 1 + 18 * Math.max(song.peaks[i*2], song.peaks[i*2+1])
    return 'M' + (i*5+2.5) + ' ' + (22-height) + 'v' + height*2
  }).join(''), [song])
  return <div className="timeline flex items-center">
    <time ref={elapsed}>{clock(time)}</time>
    <div ref={wave} className="wave relative min-w-0 flex-1">
      <svg viewBox="0 0 800 44" preserveAspectRatio="none" aria-hidden="true">
        <path stroke="#4d5064" strokeLinecap="round" strokeWidth="2.6" fill="none" d={bars}/>
      </svg>
      <span className="played" aria-hidden="true">
        <svg viewBox="0 0 800 44" preserveAspectRatio="none">
          <path stroke="#bd9bff" strokeLinecap="round" strokeWidth="2.6" fill="none" d={bars}/>
        </svg>
      </span>
      <span className="playhead" />
      <input ref={range} type="range" className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label="Song position" min={0} max={song.duration} value={time} step="any"
        aria-valuetext={clock(time) + ' of ' + clock(song.duration)}
        onKeyDown={e => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            seek(transport.time + (e.key === 'ArrowRight' ? 1 : -1))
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

const steps = [
  'Right thumb on middle C, just left of two black keys.',
  'Left little finger on C3. Move toward your thumb.',
  'Alternate hands. Keep both in position.',
  'Try each hand separately, then play together.',
  'Move your right hand as a unit. Use fingers 1, 3 and 5.'
]
const whites=Array.from({length:61},(_,i)=>i+36).filter(p=>!isBlack(p))
const whiteAt=(p:number)=>whites.findIndex(x=>x>=pianoPitch(p))
function lessonRange(song:Song) {
  const i=lessons.findIndex(l=>l.id===song.id)
  return [[8,13],[8,6],[14,6],[14,6],[11,9]][i] ??
    [8,clamp(whiteAt(song.notes[0]?.pitchMidi ?? 60)-3,0,28)]
}

function App() {
  const t = studio
  const [panel, setPanel] = useState<Panel | null>(null)
  const [song, setSong] = useState(t.song)
  const [draft,setDraft]=useState<Song>()
  const lib = useLibrary()
  const [editing,setEditing]=useState(false)
  const [picked,pick]=useState<Note>()
  const edits=useRef<Song[]>([])
  useState(()=>{
    try { if(localStorage.getItem('lumina-keys:theme')==='clean') t.theme='clean' } catch { /* default */ }
  })
  const [includeLead, setIncludeLead] = useState(true)
  const [options,setOptions]=useState(defaults)
  const [hands, setHands] = useState<Hands>('Both')
  const [difficulty, setDifficulty] = useState<Difficulty>('Original')
  const [earPending, askEar] = useState(false)
  const [calibrating, calibrate] = useState(false)
  const savedAuto = useRef<boolean | undefined>(undefined)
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
  const [pan, setPan] = useState(7)
  const [intro,setIntro]=useState(()=>{
    try { return !localStorage.getItem('lumina-keys:intro') && !lib.profile.count && !lib.profile.recent.length }
    catch { return true }
  })
  const [countIn,count]=useState(0)
  const [dropped,setDropped]=useState<File>()
  const [narrow,setNarrow]=useState(()=>window.innerWidth<=700)
  const showIntro=useRef(intro)
  const hideIntro=useCallback(()=>{
    if(!showIntro.current)return
    showIntro.current=false
    setIntro(false)
    try {localStorage.setItem('lumina-keys:intro','1')} catch { /* tab only */ }
  },[])
  const lesson=lessons.findIndex(l=>l.id===song.id)
  const focus=lesson>=0 || difficulty==='Beginner'
  const visible=zoom ? (narrow && focus ? lessonRange(song)[0] : 18) : 36
  const first=zoom ? clamp(pan,0,36-visible):0
  const target=t.gateNotes[0]?.pitchMidi
  const shortcut=target===undefined ? '' : rows.join('')[target-octave*12]
  const incorrect=t.wrongPitch
  const direction=incorrect!==undefined && target!==undefined && !isBlack(incorrect) && !isBlack(target)
    && Math.abs(whiteAt(incorrect)-whiteAt(target))===1 ? 'Move one white key '+(incorrect>target?'left':'right') : ''
  useEffect(()=>{
    const media=matchMedia('(max-width:700px)')
    const change=()=>setNarrow(media.matches)
    media.addEventListener('change',change)
    return ()=>media.removeEventListener('change',change)
  },[])
  const holding=t.held.size>0
  useEffect(()=>{
    if (!zoom || !focus || target===undefined || holding) return
    const key=whiteAt(target)
    setPan(x=>key<x || key>=x+visible ? clamp(key-Math.floor(visible/2),0,36-visible):x)
  },[target,visible,holding,zoom,focus])
  useEffect(()=>{
    if (!countIn) return
    const timer=window.setTimeout(()=>{
      if (countIn===1 && !document.hidden) t.play()
      count(countIn-1)
    },clamp(t.song.beat/t.speed*1000,450,1200))
    return ()=>window.clearTimeout(timer)
  },[countIn,t])
  const [, force] = useState(0)
  const update = useCallback(() => force(i => i + 1), [])
  const input = useRef<HTMLInputElement>(null)
  const previousVolume = useRef(.78)
  const previousBacking = useRef(.7)
  const dragDepth = useRef(0)
  const session = useRef(0)
  const uploadId = useRef(0)
  const live = mic !== 'off'

  // The worker may update in the background. Preserve live and paused takes,
  // a staged arrangement, MIDI input and any in-memory-only library changes.
  const safeToRefresh = useRef<() => boolean>(() => false)
  useLayoutEffect(() => {
    safeToRefresh.current = () => !panel && !draft && !task && !dragging && !expanded &&
      !countIn && !live && !earPending && !calibrating && !t.ear && !t.listening &&
      !t.playing && !t.pending.size && !t.held.size && !t.sustain && !queue.current.length &&
      !(t.time > 0 && t.time < t.song.duration) && lib.canReload()
  })
  useEffect(() => watchUpdates(() => safeToRefresh.current()), [])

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
    if (t.listening || mic === 'asking' || task) return
    if (countIn) {count(0);return}
    hideIntro()
    if (t.playing) t.pause()
    else { unlock(); t.play() }
    update()
  }, [t,mic,unlock,update,countIn,hideIntro,task])
  const shift = useCallback((step: number) => {
    currentOctave.current = clamp(currentOctave.current + step, 3, 7)
    setOctave(currentOctave.current)
  }, [])
  const midi = useInputs(t, currentOctave, shift, unlock, toggle, !!panel)

  useEffect(() => {
    // Prime the first acoustic notes without starting speaker playback.
    try {
      instrument ??= new Piano()
      t.connect(instrument)
    } catch { setError('Web Audio is unavailable in this browser.') }

    const visibility = () => {
      if (!document.hidden) return
      count(0)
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
      document.removeEventListener('fullscreenchange', fullscreen)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('keydown', escape)
      ++uploadId.current
      converter.cancel()
      listener.stop()
      coachMic.stop()
      t.dispose()
      instrument?.dispose()
      instrument = undefined
    }
  }, [t, update])

  useEffect(()=>{
    const piano=instrument
    if (!piano || panel!=='Audio mixer') return
    piano.onStatus=update
    return ()=>{ piano.onStatus=()=>{} }
  },[panel,update])

  function show(next: Panel) {
    count(0)
    if (next !== 'Visuals' && next !== 'Audio mixer') t.pause()
    setPanel(next)
  }

  function select(next: Song, fromList = false) {
    setDraft(undefined)
    if (task) cancelUpload()
    hideIntro()
    count(0)
    if (!fromList) queue.current = []
    stopEar()
    if (needsReview(next)) {
      t.pause()
      setPanel(null)
      setError('')
      setTask('Checking bass and melody')
      const job = ++uploadId.current
      void converter.reviewSaved(next).then(
        reviewed => {
          if (job !== uploadId.current) return
          setTask('')
          activate(reviewed,fromList)
        },
        () => {
          if (job !== uploadId.current) return
          setTask('')
          activate(next,fromList)
          setError('Could not check the backing. Loaded the saved notes unchanged.')
        }
      )
      return
    }
    activate(next,fromList)
  }
  function activate(next:Song, fromList:boolean) {
    setEditing(false)
    pick(undefined)
    edits.current=[]
    if (savedAuto.current !== undefined) {
      t.setAuto(savedAuto.current)
      savedAuto.current = undefined
    }
    t.loop = false
    const {level,side,lead,settings}=next.selection ?? {
      level:'Original',side:'Both',lead:true,settings:{...defaults,natural:next.kind==='Audio' && !!next.analysisVersion}
    }
    t.load(arrangePart(next,level,side,lead,settings))
    t.setWait(next.kind === 'Lesson')
    t.setCoach(next.kind === 'Lesson')
    setIncludeLead(lead)
    setOptions(settings)
    setHands(side)
    setDifficulty(level)
    setSong(next)
    setResult('')
    setError('')
    setPanel(null)
    setZoom(next.kind==='Lesson' && narrow)
    setPan(next.kind==='Lesson' && narrow ? lessonRange(next)[1]:7)
    if (next.kind==='Lesson') { t.fingers=true; t.visualRevision++ }
    lib.played(next)
    if (fromList && !document.hidden) t.play()
    update()
  }
  function startLesson(index:number) {
    unlock()
    select(lessons[index])
    currentOctave.current=4
    setOctave(4)
    t.setSpeed(1,true)
    t.play()
  }
  function retry(timed:boolean) {
    unlock()
    setResult('')
    t.loop=false
    t.setSection(undefined)
    if (timed) {
      stopEar()
      savedAuto.current ??= t.auto
      t.setAuto(false)
    }
    t.setWait(!timed)
    t.setCoach(true)
    t.seek(0)
    if (timed) { t.setSpeed(.7,true); count(2) }
    else t.play()
    update()
  }
  function tricky(at:number) {
    const notes=t.song.notes
    const starts:number[]=[]
    for (let i=0;i<notes.length;i=chordEnd(notes,i)) starts.push(notes[i].startTimeSeconds)
    const next=starts.findIndex(start=>start>at+.001)
    const i=(next<0 ? starts.length : next)-1
    const from=starts[Math.max(0,i-1)]
    const to=starts[i+2] ?? t.song.duration
    unlock()
    t.setWait(true)
    t.setSection([from,Math.max(from+.001,to)])
    setResult('')
    t.play()
    update()
  }

  function runList(songs: Song[]) {
    if (!songs.length) return
    queue.current = songs.slice(1)
    unlock()
    select(songs[0],true)
  }

  useEffect(() => {
    t.onError = setError
    t.onTake = (score, take) => {
      if (take.correct) lib.record(score,take,difficulty + ' · ' + hands,difficulty==='Original' && hands==='Both' && options.part==='All' && !options.raw && !options.natural)
      setResult(take.accuracy+'% accuracy · '+(take.assisted ? take.correct+' hits' : take.timing+'% on time'))
    }
    t.onEnd = () => { if (queue.current.length) runList(queue.current) }
  })

  function apply(level:Difficulty, side:Hands, inPlace=false, lead=includeLead, settings={...options,part:defaults.part,raw:false,basicBass:false}) {
    const resume = inPlace && t.playing, coaching = t.coaching
    const range = t.loopRegion, active = t.loop
    const arrangement = arrangePart(song,level,side,lead,settings)
    if (!arrangement.notes.length) return
    if (resume) t.pause()
    const position = t.time
    setEditing(false)
    pick(undefined)
    t.load(arrangement,true)
    t.loopRegion = range
    t.loop = active
    t.seek(inPlace ? position : range && active ? range[0] : 0)
    t.setCoach(inPlace ? coaching : true)
    if (resume) t.play()
    hideIntro()
    if (narrow && level==='Beginner') {
      setZoom(true)
      setPan(lessonRange(arrangement)[1])
    } else if (difficulty==='Beginner' && lesson<0) setZoom(false)
    setDifficulty(level)
    setIncludeLead(lead)
    setOptions(settings)
    setHands(side)
    setPanel(null)
    setResult('')
  }

  // Editing shows the stored full score, so each bar is exactly one saved note.
  function showScore(next:Song) {
    const at=t.time
    t.load(arrangePart(next,'Original','Both',true,defaults),true)
    t.seek(at)
    t.setCoach(false)
    setSong(next)
    update()
  }
  function toggleEditing() {
    count(0)
    t.pause()
    pick(undefined)
    if(editing) {
      const at=t.time
      t.load(arrangePart(song,difficulty,hands,includeLead,options),true)
      t.seek(at)
      update()
    } else {
      if(t.ear) stopEar()
      showScore(song)
    }
    setEditing(!editing)
  }
  function changeNote(kind:NoteEdit,note:Note) {
    t.pause()
    const next=editNote(song,note,kind)
    if(!next) { setError(kind==='merge' ? 'No later note of the same pitch to merge.' : 'That pitch is outside the piano.'); return }
    if(!next.notes.length) { setError('A song needs at least one note.'); return }
    // Built-in scores stay intact: the first correction creates a saved copy.
    const own=lib.custom.some(s=>s.id===song.id)
    const saved=own ? next : lib.save({...next,title:song.title+' \u00b7 edit',kind:'Edit',originKind:song.originKind ?? song.kind})
    if(own) { edits.current.push(song); lib.revise(saved) }
    else { edits.current=[{...song,id:saved.id,title:saved.title,kind:saved.kind,originKind:saved.originKind}]; lib.played(saved) }
    setError('')
    showScore(saved)
    const pitch=note.pitchMidi+(kind==='up'?1:kind==='down'?-1:0)
    pick(kind==='delete' ? undefined : t.song.notes.find(n=>n.pitchMidi===pitch &&
      Math.abs(n.startTimeSeconds-note.startTimeSeconds)<.001))
  }
  function undoNote() {
    const prior=edits.current.pop()
    if(!prior) return
    pick(undefined)
    lib.revise(prior)
    showScore(prior)
  }

  function stopEar() {
    ++earRequest.current
    coachMic.stop()
    t.setEar(false)
    t.heard=''
    calibrate(false)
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
    let previous = new Map<number,number>()
    try {
      const ready = await coachMic.start(held => {
        if (serial !== earRequest.current || !t.ear) return
        const heard=[...held.keys()].map(nameOf).join(' + ')
        if (t.heard!==heard) { t.heard=heard; t.wake() }
        for (const [p,at] of previous) if (held.get(p)!==at) t.release('ear:'+p)
        // Grade the requested pitches of a single acoustic attack together.
        // Secondary FFT peaks from that attack are not extra key presses.
        const attacks=[...held].filter(([p,at])=>previous.get(p)!==at)
        const matching=attacks.filter(([p])=>t.pending.has(p))
        const now=performance.now()
        for (const [p,at] of matching.length ? matching : attacks)
          t.press('ear:'+p,p,.75,at,now)
        previous=held
      },stopEar,false,()=>t.pending)
      if (!ready || serial !== earRequest.current) return
      t.setEar(true)
      calibrate(true)
      window.setTimeout(()=>{ if (serial===earRequest.current) calibrate(false) },1250)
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
  function upload(file?: File, separate = removeVocals, prior?:Song,section?:[number,number]) {
    if (file) return keepOpen(importSong(file, separate, prior, section))
  }
  async function importSong(file: File, separate: boolean, prior?:Song, section?:[number,number]) {
    hideIntro()
    count(0)
    setDropped(undefined)
    if (live) stopMic()
    if (t.ear || earPending) stopEar()
    if (task) cancelUpload()
    t.pause()
    setRemoveVocals(true)
    const job = ++uploadId.current
    setPanel(null)
    setError('')
    try {
      const next = prior ? await converter.reanalyze(prior,message=>{
        if(job===uploadId.current) setTask(message)
      },separate,section) : /\.midi?$/i.test(file.name) ? await (await import('./midi.ts')).readMidi(file) :
        await converter.transcribe(file, message => {
          if (job === uploadId.current) setTask(message)
        }, separate)
      if(job!==uploadId.current) return
      if(prior) {
        setDraft(next)
        setPanel('Practice')
      } else select(lib.save(next))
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

  const soloBacking = t.mix === 'Instruments'
  const outputVolume = soloBacking ? t.instrumentVolume : t.pianoVolume
  const outputName = soloBacking ? 'instruments' : 'piano'
  function setBackingVolume(value:number) {
    if (value > 0) previousBacking.current = value
    t.setInstrumentVolume(value)
    update()
  }
  const setOutputVolume = soloBacking ? setBackingVolume : setVolume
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
  const zoomPan=(step:number)=>setPan(x=>clamp(x+step*Math.floor(visible/2),0,36-visible))
  const openUpload=(file?:File)=>{
    setDropped(file)
    show('Upload audio')
  }
  const switchButton = (text: string, icon: ReactNode, active: boolean, action: () => void, title: string) =>
    <button type="button" className="mode" title={title} aria-pressed={active}
      disabled={(live && text !== 'Labels') || (text==='Auto-play' && (t.wait || soloBacking))} onClick={() => { action(); update() }}>{icon}{text}</button>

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
      const file=e.dataTransfer.files[0]
      if (file && /\.(wav|mp3)$/i.test(file.name) && panel!=='Upload audio') openUpload(file)
      else void upload(file)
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
          <button className="primary" disabled={live || !!task} onClick={() => openUpload()}>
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
      <small className="build-tag">v{__APP_VERSION__} · Engine v{engine(false)}/{engine(true)}</small>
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
              <div className="song-meta flex items-center"><span className="truncate">{options.natural && difficulty==='Original' && options.part==='All' && !options.raw && t.mix==='Piano' ?
                'Natural Piano · '+(options.density??'Balanced') : audioScore(song) && t.mix==='Piano' ?
                  options.raw ? 'Original detections' : options.part!=='All' ? options.part :
                    difficulty==='Original' ? 'Full score' : difficulty==='Beginner' && !options.basicBass ? 'Melody' : difficulty
                  : song.backing ? t.mix + ' · Vocals removed' : song.artist}</span><span className="tag">{song.kind}</span></div>
            </div>
          </button>
          <Timeline transport={t} song={song} seek={s => { t.seek(s); update() }} />
          <div className="mix flex items-center justify-end">
            <button className="icon-button mute" title={'Mute or restore '+outputName}
              aria-label={(outputVolume ? 'Mute ' : 'Unmute ')+outputName}
              onClick={() => setOutputVolume(outputVolume ? 0 : (soloBacking ? previousBacking : previousVolume).current)}>
              {outputVolume ? <Volume2 /> : <VolumeX />}
            </button>
            <Slider name={soloBacking ? 'Instrumental volume' : 'Piano volume'} value={outputVolume} change={setOutputVolume} />
            <span className="divider" />
            <button className="icon-button" title="Audio mixer" aria-label="Audio mixer"
              onClick={() => setPanel('Audio mixer')}><SlidersHorizontal /><span className="preset-name">{instrument?.preset ?? 'Grand Piano'}</span></button>
          </div>
        </>}
      </section>

      <section className="instrument" aria-label="Piano roll">
        <div className="viewport">
          <PianoCanvas visible={visible} first={first} transport={t} labels={labels} unlock={unlock} onUpdate={update}
            editing={editing && !live ? {selected:picked,canUndo:!!edits.current.length,select:pick,edit:changeNote,undo:undoNote} : undefined} />
        </div>
        <div className="stage-tools flex items-center justify-between">
          <div className="roll-options">
            {!live && audioScore(song) && <div className="part-switch" role="group" aria-label="Piano arrangement">
              <button aria-pressed={difficulty==='Original' && hands==='Both' && options.part==='All' && !options.raw && !options.natural} onClick={()=>apply('Original','Both',true,includeLead,{...options,part:'All',raw:false,natural:false})}>Full score</button>
              <button aria-pressed={difficulty==='Beginner' && hands==='Both' && options.part==='All' && !options.raw && !options.basicBass} onClick={()=>apply('Beginner','Both',true)}>Melody</button>
            </div>}
            {!live && song.backing && <button className="listen-part" aria-label="Instrumental playback"
              title="Listen to the instruments with vocals removed" disabled={t.ear}
              aria-pressed={t.mix!=='Piano'} onClick={()=>{
                unlock()
                if (t.mix!=='Piano' && !t.wait) savedAuto.current=undefined
                t.setMix(t.mix==='Piano' ? 'Instruments' : 'Piano')
                update()
              }}><AudioLines size={16}/><span>Instruments</span></button>}
            <div className="legend flex items-center">
              <span><i/>Left hand</span><span><i/>Right hand</span>
            </div>
          </div>
          <div className="stage-actions flex gap-2">
            {!live && <button className="stage-button edit-toggle" aria-pressed={editing} onClick={toggleEditing}
              aria-label="Edit Notes" title="Edit Notes"><PencilLine/><span>Edit Notes</span></button>}
            <ThemeChoice t={t} update={update}/>
            {!live && <button className="stage-button" title="Export MP3 or video" aria-label="Export MP3 or video"
              onClick={()=>show('Export')}><Download/></button>}
            <button className="stage-button" title="Visuals" aria-label="Visuals" onClick={()=>show('Visuals')}><Sparkles/></button>
            {zoom && <>
              <button className="stage-button" disabled={first===0} aria-label="Show lower keys" onClick={() => zoomPan(-1)}><ChevronLeft /></button>
              <button className="stage-button" disabled={first>=36-visible} aria-label="Show higher keys" onClick={() => zoomPan(1)}><ChevronRight /></button>
            </>}
            <button className="stage-button" title={zoom ? 'Show all keys' : 'Zoom keyboard'}
              aria-label={zoom ? 'Show all keys' : 'Zoom keyboard'} onClick={()=>{if (!zoom) setPan(narrow && focus ? lessonRange(song)[1]:7); setZoom(!zoom)}}>
              {zoom ? <ZoomOut/> : <ZoomIn/>}
            </button>
            <button className="stage-button" title={expanded ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => void fullscreen()}>
              {expanded ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
        {intro && !editing && !live && !t.playing && !panel && !task && !error && !t.coaching && !t.held.size &&
          <div className="first-note">
            <button onClick={()=>startLesson(0)}><Sparkles size={16}/>Play my first note</button>
            <button aria-label="Explore the studio" title="Explore the studio" onClick={hideIntro}><X size={14}/></button>
          </div>}
        {calibrating && !waiting && <div className="waiting" role="status">Measuring room noise · stay quiet</div>}
        {countIn>0 && <div role="status" className="waiting">Get ready · {countIn}</div>}
        {waiting && <div className="waiting instruction" role="status">
          <span><Hand size={17}/><span>Play {[...t.pending].map(nameOf).join(' + ')}</span></span>
          {calibrating && <small>Measuring room noise · stay quiet</small>}
          {t.ear && !calibrating && <small>Heard {t.heard || '…'} · Play octaves separately</small>}
          {incorrect!==undefined ? <small>You played {nameOf(incorrect)}. {direction && target!==undefined ? direction+' to '+nameOf(target) : 'Try the highlighted key'}.</small> :
           lesson>=0 && t.time===0 && <small>{steps[lesson]}</small>}
          {(t.fingers || lesson>=0) && <small className="finger-cue">{t.gateNotes.map(n=>
            (n.hand ?? '')+(n.finger ? ' '+n.finger : '')).join(' + ')}{shortcut && !t.ear ? ' · '+shortcut:''}</small>}
        </div>}
        {!live && (t.coaching || t.sustain || t.ear || t.loopRegion) &&
          <button className="score-strip" onClick={()=>show('Practice')} aria-label="Practice settings">
            {t.ear && <span>Mic on</span>}{t.sustain && <span>Pedal</span>}
            {t.loopRegion && t.loop && <span>{clock(t.loopRegion[0])}–{clock(t.loopRegion[1])}</span>}
            {t.coaching && <><span className="score-part">{hands} · {audioScore(song) && difficulty === 'Beginner' ? 'Melody' : difficulty}</span>
              <strong>{feedback && t.coach.deltaMs!==undefined ?
                feedback+' '+(t.coach.deltaMs>0?'+':'')+t.coach.deltaMs+' ms' : feedback || (t.coach.correct + t.coach.errors ? t.coach.accuracy + '%' : 'Ready')}</strong></>}
          </button>}
        {result && !t.playing && t.time >= t.song.duration && !live &&
          <div className="waiting take-result">
            <button onClick={()=>show('Progress')}>{result} · Progress</button>
            {lesson>=0 && <div className="lesson-actions">
              <button onClick={()=>retry(false)}>Repeat</button>
              {t.coach.trouble!==undefined && <button onClick={()=>tricky(t.coach.trouble!)}>Retry tricky part</button>}
              <button onClick={()=>retry(true)}>Try in time</button>
              {lesson<lessons.length-1 && <button onClick={()=>startLesson(lesson+1)}>Next lesson</button>}
            </div>}
          </div>}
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
          <button className="icon-button" title="Restart" aria-label="Restart" disabled={live} onClick={() => { count(0); t.seek(0); update() }}><RotateCcw /></button>
          <button className="play" title={t.playing ? 'Pause' : 'Play'} aria-label={t.playing ? 'Pause' : 'Play'}
            disabled={live} onClick={toggle}>{t.playing ? <Pause fill="currentColor"/> : <Play fill="currentColor" />}</button>
          <button className="icon-button" title="Repeat song" aria-label="Repeat song" disabled={live}
            aria-pressed={t.loop} onClick={() => { t.setLoop(!t.loop); update() }}><Repeat2 /></button>
        </div>
        <div className="modes flex items-center justify-end">
          {switchButton('Wait mode', <Hand />, t.wait, () => { if (t.ear) stopEar(); t.setWait(!t.wait) }, 'Wait for you to play each note or chord')}
          {switchButton('Auto-play', <Keys />, t.auto && !t.wait && !soloBacking, () => { savedAuto.current=undefined; t.setAuto(!t.auto) }, t.wait ? 'Paused while Wait mode is on' : soloBacking ? 'Select Piano or Both to enable auto-play' : 'Play the piano part automatically')}
          {switchButton('Labels', <Type />, labels, () => setLabels(!labels), 'Show note names on the bars and piano')}
        </div>
      </section>
    </div>

    {dragging && <div className="drop-overlay"><Upload size={32}/>Drop an MP3, WAV or MIDI file</div>}
    {panel && <Dialog title={panel} close={() => setPanel(null)}>
      {panel === 'Upload audio' && <>
        {dropped && <button className="primary w-full" onClick={()=>void upload(dropped)}>Import {dropped.name}</button>}
        <SourceChoice mixed={removeVocals} change={setRemoveVocals}/>
        <button className="dropzone" onClick={() => input.current?.click()}>
          <Upload size={28}/><strong>Drop an MP3, WAV or MIDI file here</strong>
          <span>or choose a file from your device</span>
        </button>
        <p>MP3 and WAV files open with bass, chords and lead together. The sung tune becomes piano notes. The voice stays out of playback. Analysis runs on this device. MIDI files keep their original notes.</p>
      </>}
      {panel === 'Choose a song' && <LibraryPanel song={song} lib={lib} art={s=><Art song={s}/>} select={s=>select(s)}
        playlist={runList} busy={!!task} upload={()=>openUpload()}/>}
      {panel === 'Practice' && <Practice key={draft?'compare':'practice'} piano={instrument} reanalyze={(mixed,section)=>void upload(song.source,mixed,song,section)}
        draft={draft} discard={()=>setDraft(undefined)} saveVersion={selection=>{if(draft)select(lib.save({...draft,selection}))}}
        prior={lib.custom.find(s=>s.id===song.previousId)} song={song} t={t} hands={hands} difficulty={difficulty}
        includeLead={includeLead} options={options} apply={(level,side,lead,settings)=>apply(level,side,false,lead,settings)}
        update={update} listen={v=>void listen(v)} select={s=>select(s)} edit={()=>setPanel('Edit notes')}
        download={()=>void keepOpen(import('./midi.ts').then(m=>m.exportMidi(t.song)))}/>}
      {panel === 'Progress' && <Progress song={song} lib={lib} select={s=>select(s)}/>}
      {panel === 'Edit notes' && <Editor song={interpreted(song,includeLead,options)} time={t.time} save={s=>select(lib.save({...s,sourceId:song.sourceId??song.id,previousId:song.id}))}
        audition={m=>{unlock();t.press('preview',m);window.setTimeout(()=>t.release('preview'),500)}}/>}
      {panel === 'Export' && instrument && <>
        <p>Records the current arrangement and visual style in real time.</p>
        <SaveMedia song={t.song} piano={instrument} look={{theme:t.theme,colors:t.colors}} before={()=>{t.pause();update()}}/>
      </>}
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
                onClick={()=>{
                  unlock()
                  if (m!=='Instruments' && !t.wait) savedAuto.current=undefined
                  t.setMix(m)
                  update()
                }}>{m}</button>)}
          </div>
          <div>
            <div className="flex justify-between"><span>Instrumental volume</span><span>{Math.round(t.instrumentVolume*100)}%</span></div>
            <Slider name="Instrumental volume" value={t.instrumentVolume} change={setBackingVolume}/>
          </div>
          <p>Instruments plays the separated backing, including the bass and drums. Some vocals may remain. Mic Wait mode silences the backing.</p>
        </> : song.source ? <p>In Practice, choose Full Mix / Vocals and reanalyze to create an instrumental backing.</p> :
          <p>Upload an MP3 or WAV as Full Mix / Vocals to listen to the instruments.</p>}
        {instrument && <><Sound piano={instrument} update={update}/>
          <details className="chord-list advanced-audio"><summary>Advanced Audio</summary>
            <small>Recent samples ready {instrument.coverage}% · Alternate sounds used {instrument.fallbacks} times</small>
            <Calibration piano={instrument} t={t}/>
          </details></>}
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
