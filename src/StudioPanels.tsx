import { versionLabel, type Section } from './versions.ts'
import { difficultSections } from './practice.ts'
import { chordName } from './harmony.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, ChevronRight, CloudDownload, Download, Heart, ListMusic, Play, Plus,
  Sparkles, Trash2, Trophy, Upload } from 'lucide-react'
import { defaults, arrangement, keyOf, lessons, type Arrangement } from './arrange.ts'
import type { Difficulty, Hands } from './arrange.ts'
import { badges, challenge, saveOffline, today } from './library.ts'
import type { Library } from './library.ts'
import { clamp, clock, idOf, nameOf, songFromNotes } from './music.ts'
import type { Note, Song } from './music.ts'
import { presets } from './piano.ts'
import type { Piano } from './piano.ts'
import { SaveMedia } from './SaveMedia.tsx'
import type { Transport } from './transport.ts'

function Segments<T extends string>({ options, value, pick, labels }: {
  options: readonly T[], value:T, pick:(v:T) => void, labels?: Partial<Record<T,string>>
}) {
  return <div className="segments">{options.map(option => <button key={option}
    aria-pressed={option === value} onClick={() => pick(option)}>{labels?.[option] ?? option}</button>)}</div>
}

function Toggle({ name, value, change, detail }: {
  name:string, value:boolean, change:(v:boolean) => void, detail?:string
}) {
  return <button className="setting" role="switch" aria-checked={value} onClick={() => change(!value)}>
    <span>{name}{detail && <small>{detail}</small>}</span><i/>
  </button>
}

export function SourceChoice({ mixed, change }: { mixed:boolean, change:(mixed:boolean)=>void }) {
  return <>
    <div className="segments source-choice" role="group" aria-label="Recording type">
      <button aria-pressed={!mixed} onClick={()=>change(false)}>Solo Piano</button>
      <button aria-pressed={mixed} onClick={()=>change(true)}>Full Mix / Vocals</button>
    </div>
    <p>{mixed ? 'For band or vocal recordings. The voice is separated from the instruments first.'
      : 'For piano-only recordings. Skips separation, so it adds no separation artifacts.'}</p>
  </>
}

export function ThemeChoice({ t, update }: {t:Transport,update:()=>void}) {
  return <div className="theme-choice" role="group" aria-label="Visual style">
    {(['clean','glow'] as const).map(theme=><button key={theme} aria-pressed={t.theme===theme} onClick={()=>{
      t.theme=theme
      try { localStorage.setItem('lumina-keys:theme',theme) } catch { /* tab only */ }
      t.visualRevision++
      update()
    }}>{theme==='clean' ? 'Clean' : 'Glow'}</button>)}
  </div>
}

export function Sound({ piano, update }: { piano:Piano, update:()=>void }) {
  return <>
    <h3 className="row-title">Yamaha C5 <small>{piano.ready ? 'Acoustic samples' : piano.failed ? 'Synth fallback' : 'Loading samples…'}</small></h3>
    <div className="presets">{presets.map(p =>
      <button key={p} aria-pressed={piano.preset === p} onClick={() => {
        piano.setPreset(p)
        update()
      }}>{p}</button>)}</div>
    {(['touch','ambience'] as const).map((k,i) =>
      <label className="sound-range" key={k}>{i ? 'Room reverb' : 'Touch sensitivity'}
        <input className="slider" type="range" min={0} step={.01} max={i ? .55 : 1} value={piano[k]}
          style={{ backgroundSize: '100% 4px', '--level': piano[k] * 100 / (i ? .55 : 1) + '%' } as React.CSSProperties}
          onChange={e => {
            if (i) piano.setRoom(e.target.valueAsNumber)
            else piano.touch = e.target.valueAsNumber
            update()
          }}/>
      </label>)}
    <p>Hold Space or use a MIDI sustain pedal. Press P to play or pause.</p>
    <p className="credits">Salamander Grand Piano by Alexander Holm · <a href="./credits.txt" target="_blank" rel="noreferrer">CC BY 3.0 and credits</a></p>
  </>
}

type SelectSong = (s:Song) => void
export function LibraryPanel({ lib, song, art, select, upload, playlist, busy }: {
  lib: Library, song:Song, art:(s:Song)=>ReactNode, select:SelectSong, upload:()=>void,
  playlist:(songs:Song[])=>void, busy:boolean
}) {
  const [tab, setTab] = useState<'All'|'Recent'|'Favorites'|'Playlists'>('All')
  const [filter, setFilter] = useState('')
  const [list, setList] = useState(0)
  const [name, setName] = useState('')
  const [manage, setManage] = useState(false)
  const [saving, setSaving] = useState('')
  const p = lib.profile
  const current = p.lists[list]
  const inList = tab === 'Playlists'
  const visible = tab === 'Recent' ? lib.resolve(p.recent) : tab === 'Favorites' ? lib.resolve(p.favorites) :
    inList && !manage ? lib.resolve(current?.songs ?? []) : lib.all
  const matches = visible.filter(s => (s.title + ' ' + s.artist).toLowerCase().includes(filter.trim().toLowerCase()))
  const toggle = (ids:string[], id:string) => ids.includes(id) ? ids.filter(x=>x!==id) : [...ids,id]
  function addList() {
    if (!name.trim()) return
    setList(p.lists.length)
    lib.setProfile(v => ({ ...v, lists:[...v.lists, { name:name.trim(), songs:[] }] }))
    setName('')
    setManage(true)
    setFilter('')
  }
  async function offline() {
    try {
      setSaving('Preparing…')
      await saveOffline(percent => setSaving(percent + '%'))
      setSaving('Saved offline')
    } catch { setSaving('Could not save · retry') }
  }
  return <>
    <Segments options={['All','Recent','Favorites','Playlists'] as const} value={tab} pick={v => {setTab(v); setFilter('')}} />
    {inList && <>
      <form className="inline-form" onSubmit={e=>{e.preventDefault();addList()}}>
        <input maxLength={60} aria-label="Playlist name" placeholder="New playlist name" value={name} onChange={e=>setName(e.target.value)}/>
        <button className="secondary" disabled={!name.trim()}>Create</button>
      </form>
      {current && <div className="inline-form">
        <select aria-label="Playlist" value={list} onChange={e=>{setList(Number(e.target.value));setManage(false)}}>
          {p.lists.map((l,i) => <option key={i} value={i}>{l.name} ({l.songs.length})</option>)}
        </select>
        <button className="secondary" onClick={()=>{setManage(!manage);setFilter('')}}>{manage?'Done':'Edit'}</button>
        <button className="icon-button" disabled={!current.songs.length} aria-label="Play playlist"
          onClick={()=>playlist(lib.resolve(current.songs))}><Play/></button>
        <button className="icon-button" aria-label="Remove playlist" onClick={()=>{
          if (confirm('Remove playlist “' + current.name + '”? The songs will stay in your library.')) {
            lib.setProfile(v=>({...v,lists:v.lists.filter((_,i)=>i!==list)}))
            setList(0)
            setManage(false)
          }
        }}><Trash2/></button>
      </div>}
    </>}
    {(!inList || current) && <input type="search" className="search" placeholder="Search songs and lessons" aria-label="Search songs"
      value={filter} onChange={e=>setFilter(e.target.value)}/>}
    <div className="song-list">
      {!matches.length && <p>{inList ? 'Create or edit a playlist to add songs.' : 'No matching songs here yet.'}</p>}
      {matches.map(s => {
        const id = idOf(s), favorite = p.favorites.includes(id)
        return <div key={id} className="song-row">
          <button className="song-choice" onClick={() => select(s)}>
            {art(s)}<div className="min-w-0 flex-1 text-left"><strong className="block truncate">{s.title}</strong>
              <p className="truncate">{s.artist} · {clock(s.duration)}</p></div>
            {s === song && <Check size={17} color="#c3a6ff" />}
          </button>
          {inList && manage && current ? <button className="icon-button" aria-label={'Include ' + s.title}
            aria-pressed={current.songs.includes(id)} onClick={() => lib.setProfile(v=>({...v,lists:v.lists.map((l,i)=>
              i===list?{...l,songs:toggle(l.songs,id)}:l)}))}>
            {current.songs.includes(id) ? <Check/> : <Plus/>}</button> :
            <button className="icon-button" aria-label={'Favorite ' + s.title} aria-pressed={favorite}
              onClick={()=>lib.setProfile(v=>({...v,favorites:toggle(v.favorites,id)}))}><Heart fill={favorite?'currentColor':'none'}/></button>}
          {tab === 'All' && lib.custom.includes(s) && <button className="icon-button" aria-label={'Remove ' + s.title}
            onClick={()=>{if(confirm('Remove “' + s.title + '” and its local recording from this device?')) lib.remove(s)}}><Trash2/></button>}
        </div>
      })}
    </div>
    <div className="panel-actions">
      <button className="secondary" disabled={busy} onClick={upload}><Upload/>Import</button>
      <button className="secondary" disabled={saving.endsWith('%') || saving === 'Preparing…'} onClick={()=>void offline()}>
        <CloudDownload/>{saving || 'Save offline'}</button>
    </div>
    <p>Saved on this device. Offline mode includes the piano, vocal separator and note detector (about 70 MB).</p>
  </>
}

export function Progress({ lib, song, select }: { lib:Library, song:Song, select:SelectSong }) {
  const p = lib.profile, count = p.last === today() ? p.daily : 0
  const best = p.best[idOf(song)] ?? 0
  const records = p.history.filter(h=>h.song === idOf(song))
  return <>
    <div className="overview">
      {[[Math.floor(p.xp/250)+1,'Level'],[p.xp,'XP'],[lib.activeStreak,'Day streak'],[p.count,'Takes']].map(([n,label]) =>
        <div key={label}><strong>{n}</strong><small>{label}</small></div>)}
    </div>
    <div className="panel-unit">
      <h3 className="row-title">Daily challenge <small>+50 XP</small></h3>
      <p>Play {challenge} correct notes in scored takes · {Math.min(count,challenge)}/{challenge}</p>
      <progress max={challenge} value={count}/>
    </div>
    <div className="panel-unit">
    <h3 className="row-title"><span className="truncate">{song.title}</span> <small>{best}% mastery</small></h3>
      <p>With help {p.assisted[idOf(song)] ?? 0}% · In time {p.timed[idOf(song)] ?? 0}%</p>
      <progress max={100} value={best}/>
      <p>Best recent take {Math.max(0,...records.map(r=>r.accuracy))}% · New mastery scores require timed practice of the complete original arrangement with both hands.</p>
    </div>
    <h3>Achievements</h3>
    <div className="badges">{badges(p).map(([name,earned])=>
      <span key={name} className={earned?'earned':''}><Trophy size={14}/>{name}{!earned && ' · locked'}</span>)}</div>
    <h3>Guided lessons</h3>
    {lessons.map((s,i) => <button key={i} className="history-row" onClick={()=>select(s)}>
      <span>{i+1}. {s.title}</span><small>{Math.max(p.best[idOf(s)] ?? 0,p.assisted[idOf(s)] ?? 0)}%</small><ChevronRight size={16}/></button>)}
    <h3 className="mt-5">History</h3>
    <p>{p.correct} notes correct · {clock(p.seconds)} of scored playback</p>
    {!p.history.length && <p>Finish a song or section with scoring enabled to save a take.</p>}
    {p.history.map(session=><div className="history-row" key={session.date}>
      <span className="truncate">{session.title}<small className="block">{new Date(session.date).toLocaleDateString()} · {session.mode}{session.assisted ? ' · Wait' : session.timing!==undefined ? ' · '+session.timing+'% on time' : ''}</small></span>
      <span>{session.accuracy}%</span><small>+{session.xp} XP</small></div>)}
  </>
}

function Compare({song,from,to,piano}:{song:Song,from:number,to:number,piano:Piano}) {
  const [clip,setClip]=useState('')
  const [repeat,setRepeat]=useState(false)
  const partStart=useRef(0)
  const player=useRef<HTMLAudioElement>(null)
  const duration=Math.min(8,to-from,song.duration-from)
  function switchTake(piano:boolean) {
    const audio=player.current
    if(!audio) return
    const offset=audio.currentTime>=duration+.5 ? audio.currentTime-duration-.5 : audio.currentTime
    partStart.current=piano?duration+.5:0
    audio.currentTime=partStart.current+(offset>=duration-.02?0:offset)
    void audio.play().catch(()=>setError('Use the audio controls to start playback.'))
  }
  useEffect(()=>{
    const audio=player.current
    if(!clip || !repeat || !audio) return
    function loop(){
      if(!audio || (audio.paused && !audio.ended)) return
      if(audio.ended || audio.currentTime>=partStart.current+duration-.012 || audio.currentTime<partStart.current-.03){
        audio.currentTime=partStart.current
        if(audio.paused) void audio.play().catch(()=>setRepeat(false))
      }
    }
    const timer=window.setInterval(loop,16)
    return ()=>clearInterval(timer)
  },[clip,repeat,duration])
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const current=useRef<AbortController | undefined>(undefined)
  useEffect(()=>{
    setClip('')
    setError('')
    setBusy(false)
    partStart.current=0
    setRepeat(false)
    return ()=>current.current?.abort()
  },[song,from,to])
  async function record() {
    const run=current.current=new AbortController()
    setBusy(true)
    setClip('')
    setError('')
    try {
      await piano.unlock()
      const {compare}=await import('./comparison.ts')
      const fallbacks=piano.fallbacks
      const result=await compare(piano,song,from,to,run.signal)
      if(!run.signal.aborted && piano.fallbacks!==fallbacks)
        setError('Some keys used nearby Yamaha samples at the requested pitch. Recapture to check the exact layers.')
      if (!run.signal.aborted) setClip(result)
    } catch (error) {
      if (!run.signal.aborted) setError(error instanceof Error && error.message.includes('fallback') ?
        'Some Yamaha samples were still loading. Retry capture for an accurate comparison.' :
        'Could not capture piano audio. Check the piano volume and choose a section with notes.')
    } finally {
      if (!run.signal.aborted) setBusy(false)
    }
  }
  return <div className="panel-unit">
    <h3 className="row-title">Compare by ear <small>{clock(from)} – {clock(Math.min(from+8,to))}</small></h3>
    <p>Capture up to 8 seconds at normal speed. Hear your original with vocals first, then the selected piano arrangement. Both clips stay on this device.</p>
    <p className="truncate" title={song.source?.name}>{song.source?.name} · {song.source?.size.toLocaleString()} bytes</p>
    <button className="secondary w-full" disabled={to-from<.25 || !song.notes.length}
      onClick={()=>{if (busy) {current.current?.abort();setBusy(false)} else void record()}}>
      {busy?'Cancel capture':'Capture piano'}</button>
    {error && <p role={clip?'status':'alert'}>{error}</p>}
    {clip && <>
      <div className="panel-actions">
        <button className="secondary" onClick={()=>switchTake(false)}>Hear original</button>
        <button className="secondary" onClick={()=>switchTake(true)}>Hear piano</button>
      </div>
      <Toggle name="Loop comparison" value={repeat} change={value=>{
        if(value) partStart.current=(player.current?.currentTime??0)>=duration+.5 ? duration+.5 : 0
        setRepeat(value)
      }} detail="Repeat the selected take. Switch at the same point in the phrase."/>
      <audio ref={player} aria-label="Original then piano" controls className="w-full" src={clip}/>
      <a className="secondary w-full" href={clip} download={'Piano comparison '+from.toFixed(1)+'.wav'}><Download/>Download comparison</a>
    </>}
  </div>
}

export function Practice({ song:original, draft, discard, prior, saveVersion, t, piano, difficulty, hands, includeLead, options, apply, listen, update, select, edit, download, reanalyze }: {
  song:Song, t:Transport, piano?:Piano, difficulty:Difficulty, hands:Hands,
  includeLead:boolean, options:Arrangement, apply:(level:Difficulty, hands:Hands, lead:boolean, settings:Arrangement)=>void, listen:(on:boolean)=>void, update:()=>void,
  select: SelectSong, edit:()=>void, download:()=>void, reanalyze:(mixed:boolean,section?:Section)=>void
  draft?:Song, prior?:Song, discard:()=>void, saveVersion:(selection:NonNullable<Song['selection']>)=>void
}) {
  const [revised,setRevised]=useState(true)
  const [mixed,setMixed]=useState(!!original.backing)
  const song=(revised && draft) || original
  const [settings,setSettings]=useState<Arrangement>(draft ? {...defaults,natural:draft.kind==='Audio'} : options)
  const [lead,setLead] = useState(includeLead)
  const [level, setLevel] = useState<Difficulty>(draft ? 'Original' : difficulty)
  const [side, setSide] = useState<Hands>(draft ? 'Both' : hands)
  const [a,setA] = useState(draft?.section?.[0] ?? t.loopRegion?.[0] ?? Math.min(t.time,Math.max(0,song.duration-.5)))
  const [b,setB] = useState(draft?.section?.[1] ?? t.loopRegion?.[1] ?? song.duration)
  const preview = useMemo(()=>arrangement(song,level,side,lead,settings),[song,level,side,lead,settings])
  const key = useMemo(()=>keyOf(song.notes),[song])
  const sections=useMemo(()=>difficultSections(t.song.notes,t.song.duration,t.song.beat,t.song.grid),[t.song])
  const uncertain=useMemo(()=>preview.notes.filter(n=>(n.confidence??1)<.5).length,[preview])
  return <>
      {draft && <div className="panel-unit">
      <h3>Compare versions</h3>
      <p>Saved · {original.notes.length} notes · {Math.round(60/original.beat)} BPM<br/>
        Revised · {draft.notes.length} notes · {Math.round(60/draft.beat)} BPM</p>
      <Segments options={['Saved','Revised'] as const} value={revised?'Revised':'Saved'} pick={value=>setRevised(value==='Revised')}/>
      <p>Use Compare by ear below for the selected version. Your saved score stays unchanged.</p>
      <div className="panel-actions">
        <button className="secondary" onClick={discard}>Keep saved score</button>
        <button className="primary" disabled={!revised || !preview.notes.length} onClick={()=>saveVersion({level,side,lead,settings})}>Save as new version</button>
      </div>
    </div>}
    {song.source && <small>{versionLabel(song)}
      {!settings.raw && !!song.tracked?.length && (' · '+(lead ? settings.interpretation+' melody' : 'Sung melody off'))}
    </small>}
    <h3 className="row-title"><span className="truncate">{song.title}</span>
      <small>≈ {Math.round(60/song.beat)} BPM · {key}</small></h3>
    {song.rhythm && <p>{song.rhythm.meter} · {song.rhythm.subdivision} · {Math.round(song.rhythm.confidence*100)}% of beats supported</p>}
    {!!song.chords?.length && <details className="chord-list"><summary>Chord changes · {song.chords.length}</summary>
      <div>{song.chords.map(c=><button className="secondary" key={c.time} onClick={()=>{
        t.seek(c.time);setA(c.time);setB(Math.min(song.duration,Math.max(c.end,c.time+song.beat)));update()
      }}>{clock(c.time)} {chordName(c)}</button>)}</div></details>}
    {(!!song.detected?.length || (song.audit && !song.section)) && <details className="chord-list advanced-audio">
      <summary>Advanced Audio</summary>
    {!!song.detected?.length && <Toggle name="Original detections" value={settings.raw}
      detail="Review the detector output before arrangement. Apply to edit or export."
      change={raw=>setSettings({...settings,raw})}/>}
    {song.audit && !song.section && <details className="chord-list"><summary>Instrument verification</summary>
      <p>{Object.entries(song.audit.counts).map(([label,count])=>label+' '+count).join(' · ')}</p>
      <small>{song.audit.timing.anchors} onset pairs · estimated shift {Math.round(song.audit.timing.offset*1000)} ms · drift {(song.audit.timing.slope*60000).toFixed(1)} ms/min</small>
    </details>}
    </details>}
    {!settings.raw && <>
      {settings.part==='All' && <>
        <h3>Arrangement</h3>
        <Segments options={['Original','Advanced','Intermediate','Beginner'] as const} value={level} pick={setLevel}/>
        {song.source && level==='Original' && <>
          <Toggle name="Natural Piano" value={!!settings.natural} detail="Balance the melody and bass over lighter inner voices. Turn off for the full interpreted score."
            change={natural=>setSettings({...settings,natural})}/>
          {settings.natural && <><h3>Note density</h3>
            <Segments options={['Minimal','Balanced','Detailed'] as const} value={settings.density??'Balanced'}
              pick={density=>setSettings({...settings,density})}/></>}
        </>}
        {level==='Intermediate' && !!song.chords?.length && <Toggle name="Bass + lead" value={settings.duet}
          detail="Keep one line per hand without extra chord voices."
          change={duet=>setSettings({...settings,duet})}/>}
        {level==='Beginner' && side==='Both' && <Toggle name="Basic bass" value={settings.basicBass}
          change={basicBass=>setSettings({...settings,basicBass})}/>}
      </>}
      <Segments options={['Both','Left','Right'] as const} value={side} pick={setSide}/>
      {!!song.vocalLine?.length && !!song.accompaniment?.length && <Toggle name="Sung melody on piano" value={lead}
        detail={song.vocalLine.length+' detected notes · Turn off to practice the instruments alone.'} change={setLead}/>}
      {lead && !!song.tracked?.length && <><h3>Melody interpretation</h3>
        <Segments options={['Natural','Faithful','Simplified'] as const} value={settings.interpretation}
          pick={interpretation=>setSettings({...settings,interpretation})}/></>}
      <h3>Solo a part</h3>
      <Segments options={['All','Melody','Bass','Chords'] as const} value={settings.part}
        pick={part=>setSettings({...settings,part})}/>
    </>}
    <button className="primary w-full" disabled={!!draft || !preview.notes.length} onClick={()=>apply(level,side,lead,settings)}>
      {preview.notes.length ? 'Practice ' + preview.notes.length + ' notes' : 'No notes for this selection'}
    </button>
    <p>{settings.raw?'Detections include uncertain pitches and may overlap.':
      settings.part!=='All'?'Solo uses the full score. Choose All to return to your arrangement.':
      level==='Original' && settings.natural?'Natural Piano prioritizes the tune and bass. Changes here leave the original score intact.':
      level==='Original'?'Full score preserves all interpreted notes. Hand and finger assignments are suggestions.':
      level==='Advanced'?'Fuller voicings with up to five keys per hand and an octave span.':
      level==='Intermediate'?(settings.duet || !song.chords?.length?'One line per hand.':'Bass and melody with light harmony where supported.'):'One melodic line with optional bass.'}</p>
    {!!uncertain && <p><span className="uncertain-mark"/> {uncertain} uncertain notes have an amber edge. Review them in Edit notes.</p>}
    <div className="panel-unit">
      <Toggle name="Score my playing" value={t.coaching} detail={t.wait ? 'Correct notes count without a timing grade.' : 'Perfect, Good, Early, Late or Miss'} change={v=>{t.setCoach(v);update()}}/>
      <Toggle name="Increase speed" value={t.autoSpeed} detail="Add 0.05× after two timed takes with 90% pitch, 85% rhythm and at least 3 targets each."
        change={v=>{ t.autoSpeed=v; if(v)t.setCoach(true);update() }}/>
      <Toggle name="Adaptive speed" value={t.adaptive} detail="Slow by 0.05× after a difficult timed take. Speed up after two strong takes."
        change={v=>{t.adaptive=v;if(v)t.setCoach(true);update()}}/>
      <Toggle name="Finger numbers" value={t.fingers} detail="1 is your thumb, 5 is your little finger" change={v=>{ t.fingers=v;t.visualRevision++;update() }}/>
      <Toggle name="Full-range MIDI" value={t.fullRange} detail="Match original octaves on an 88-key controller. Turn off for compact keys."
        change={v=>{ t.setFullRange(v); update() }}/>
      <Toggle name="Mic Wait mode" value={t.ear} detail="Use headphones. Allow a second of quiet, then play each key. Try octave notes separately." change={listen}/>
    </div>
    <h3 className="row-title">Loop section <small>{clock(a)} – {clock(b)}</small></h3>
    {!!sections.length && <>
      <small>Suggested loops for the active score</small>
      <div className="panel-actions">{sections.map(({from,to},i)=>
        <button className="secondary" key={from} title={clock(from)+' – '+clock(to)}
          onClick={()=>{setA(from);setB(to);t.setSection([from,to]);update()}}>
          {i===0?'Hardest · ':''}{clock(from)}
        </button>)}</div>
    </>}
    <div className="section-fields">
      <label>From (s)<input type="number" min={0} step={.1} max={song.duration} value={+a.toFixed(2)}
        onChange={e=>setA(clamp(Number(e.target.value),0,song.duration))}/></label>
      <label>To (s)<input type="number" min={0} step={.1} max={song.duration} value={+b.toFixed(2)}
        onChange={e=>setB(clamp(Number(e.target.value),0,song.duration))}/></label>
    </div>
    <div className="panel-actions">
      <button className="secondary" disabled={b-a<.25} onClick={()=>{t.setSection([a,b]);update()}}>
        {t.loopRegion && t.loop ? 'Update loop':'Set loop'}</button>
      <button className="secondary" disabled={!t.loopRegion} onClick={()=>{t.loop=false;t.setSection();update()}}>Clear loop</button>
    </div>
    {t.loop && t.loopRegion && <p>Looping {t.loopRegion[0].toFixed(2)} to {t.loopRegion[1].toFixed(2)} seconds.</p>}
    {song.source && piano && !t.ear && <Compare song={preview} from={a} to={b} piano={piano}/>}
    <div className="panel-actions mt-5">
      <button className="secondary" disabled={!!draft} onClick={edit}><ListMusic/>Edit notes</button>
      <button className="secondary" disabled={!!draft} onClick={download}><Download/>Export MIDI</button>
    </div>
    {!draft && piano && <SaveMedia song={t.song} piano={piano} look={{theme:t.theme,colors:t.colors}} before={()=>{t.pause();update()}}/>}
    <p>Editing uses the full score. MIDI, MP3 and video export the active arrangement as piano.</p>
    {!draft && song.source && <div className="panel-unit">
      <SourceChoice mixed={mixed} change={setMixed}/>
      <button className="secondary w-full" onClick={()=>reanalyze(mixed)}><Sparkles/>Reanalyze from Original</button>
      {b-a>=.5 && (a>0 || b<song.duration) && <button className="secondary w-full mt-4"
        onClick={()=>reanalyze(mixed,[a,b])}>Reanalyze selected section</button>}
      <p>Decode and analyze the original again on this device. Section updates preserve the existing backing and surrounding edits.</p>
      {prior && <button className="secondary" onClick={()=>select(prior)}>Restore previous version</button>}
    </div>}
    <button className="secondary w-full mt-4" onClick={()=>select(lessons[0])}><Sparkles/>Start beginner lessons</button>
  </>
}

export function Effects({ t, update }: {t:Transport,update:()=>void}) {
  function repaint() { t.visualRevision++; update() }
  return <>
    <ThemeChoice t={t} update={update}/>
    <Toggle name="Reactive lighting" detail="Piano volume, key bursts and pedal trails" value={t.effects} change={v=>{t.effects=v;repaint()}}/>
    {['Left hand','Right hand'].map((hand,i) => <label className="setting" key={hand}>
      {hand}<input type="color" value={t.colors[i]} onChange={e=>{t.colors[i]=e.target.value;repaint()}}/>
    </label>)}
    <button className="secondary w-full mt-4" onClick={()=>{t.colors=['#bb66ff','#32dfff'];t.effects=true;t.theme='glow';try{localStorage.removeItem('lumina-keys:theme')}catch{/* tab only */}repaint()}}>Reset colors and effects</button>
    <p>Fullscreen hides the main navigation. Reduced motion settings limit particles automatically.</p>
  </>
}

export function Editor({ song, time, save, audition }: {
  song:Song, time:number, save:SelectSong, audition:(m:number)=>void
}) {
  const [notes,setNotes] = useState(song.notes)
  const [cursor,setCursor] = useState(Math.max(0,song.notes.findIndex(n=>n.startTimeSeconds>=time)))
  const [title,setTitle] = useState(song.title + ' · edit')
  const n = notes[cursor]
  // Each history entry stores one delta, never the song or the recording.
  type Change={at:number,before?:Note,after?:Note}
  const history=useRef<{undo:Change[],redo:Change[]}>({undo:[],redo:[]})
  function change(edit:Change,reverse=false) {
    const {at,before,after}=edit
    const remove=reverse?after:before, insert=reverse?before:after
    const next=notes.slice()
    next.splice(at,remove?1:0,...(insert?[insert]:[]))
    setCursor(Math.min(next.length-1,insert?at:Math.max(0,at-1)))
    setNotes(next)
  }
  function record(edit:Change) {
    const {undo,redo}=history.current
    undo.push(edit)
    if(undo.length>150) undo.shift()
    redo.length=0
    change(edit)
  }
  function step(reverse:boolean) {
    const {undo,redo}=history.current
    const edit=(reverse?undo:redo).pop()
    if(!edit) return
    ;(reverse?redo:undo).push(edit)
    change(edit,reverse)
  }
  const patch=(fields:Partial<Note>)=>record({at:cursor,before:n,after:{...n,...fields}})
  function commit() {
    const length = notes.reduce((max,n)=>Math.max(max,n.startTimeSeconds+n.durationSeconds),song.duration)
    save({ ...songFromNotes(title.trim(), 'Edited score', notes.slice(), length, song.beat, 'Edit', song.source),
      originKind:song.originKind ?? song.kind, backing:song.backing, pedals:song.pedals, meter:song.meter, grid:song.grid })
  }
  return <>
    <div className="panel-actions">
      <button className="secondary" disabled={!history.current.undo.length} onClick={()=>step(true)}>Undo</button>
      <button className="secondary" disabled={!history.current.redo.length} onClick={()=>step(false)}>Redo</button>
    </div>
    <input className="search" value={title} maxLength={100} aria-label="Score title" onChange={e=>setTitle(e.target.value)}/>
    <div className="inline-form">
      <button className="secondary" disabled={!cursor} onClick={()=>setCursor(cursor-1)}>Prev</button>
      <select value={cursor} aria-label="Selected note" onChange={e=>setCursor(Number(e.target.value))}>
        {notes.map((note,i)=><option key={i} value={i}>{i+1} · {nameOf(note.pitchMidi)} at {note.startTimeSeconds.toFixed(2)}s{note.lead?' · lead':''}{(note.confidence??1)<.5?' · uncertain':''}</option>)}
      </select>
      <button className="secondary" disabled={cursor===notes.length-1} onClick={()=>setCursor(cursor+1)}>Next</button>
    </div>
    <div className="section-fields">
      <label>Pitch<select value={n.pitchMidi} onChange={e=>patch({pitchMidi:Number(e.target.value)})}>
        {Array.from({length:128},(_,m)=><option key={m} value={m}>{nameOf(m)}</option>)}
      </select></label>
      <label>Hand<select value={n.hand ?? 'Auto'} onChange={e=>patch({hand:e.target.value==='Auto'?undefined:e.target.value as Note['hand']})}>
        <option>Auto</option><option>Left</option><option>Right</option>
      </select></label>
      <label>Finger<select value={n.finger ?? ''} onChange={e=>patch({finger:Number(e.target.value)||undefined})}>
        <option value="">Auto</option>{[1,2,3,4,5].map(i=><option key={i}>{i}</option>)}
      </select></label>
      {n.reason && <p>{n.reason}</p>}
      {n.confidence!==undefined && <label>Detection strength <small>{Math.round(n.confidence*100)}%</small>
        <button className="secondary" disabled={!notes.some(x=>(x.confidence ?? 1)<.5)}
          onClick={()=>{for(let i=1;i<=notes.length;i++){const j=(cursor+i)%notes.length
            if ((notes[j].confidence ?? 1)<.5) { setCursor(j); break }}}}>Next uncertain note</button></label>}
      <label>Start (s)<input type="number" min={0} step={.01} value={+n.startTimeSeconds.toFixed(3)}
        onChange={e=>{
          const startTimeSeconds = clamp(Number(e.target.value),0,Math.max(0,song.duration-.05))
          patch({ startTimeSeconds, durationSeconds: Math.min(n.durationSeconds,song.duration-startTimeSeconds) })
        }}/></label>
      <label>Length (s)<input type="number" min={.05} step={.01} value={+n.durationSeconds.toFixed(3)}
        onChange={e=>patch({durationSeconds:clamp(Number(e.target.value),.05,Math.max(.05,song.duration-n.startTimeSeconds))})}/></label>
      <label>Velocity<input type="number" min={1} max={127} value={Math.round(n.amplitude*127)}
        onChange={e=>patch({amplitude:clamp(Number(e.target.value),1,127)/127})}/></label>
      <button className="secondary" onClick={()=>audition(n.pitchMidi)}><Play/>Hear {nameOf(n.pitchMidi)}</button>
    </div>
    <div className="panel-actions">
      <button className="secondary" onClick={()=>record({at:notes.length,after:{...n}})}><Plus/>Add note</button>
      <button className="secondary" disabled={notes.length===1} onClick={()=>{
        record({at:cursor,before:n})
      }}><Trash2/>Remove</button>
    </div>
    <button className="primary mt-5 w-full" disabled={!title.trim()} onClick={commit}>Save as new song</button>
  </>
}
