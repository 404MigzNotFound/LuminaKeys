import { shapePerformance, inferPedal } from './expression.ts'
import { naturalPiano, type Density } from './natural.ts'
import { playable } from './voicing.ts'
import { scoreParts } from './lead.ts'
import type { Interpretation } from './music.ts'
import { audioScore, chordEnd, clamp, endOf, pianoPitch, songFromNotes } from './music.ts'
import type { Hand, Note, Song } from './music.ts'
export type Difficulty = 'Original' | 'Advanced' | 'Intermediate' | 'Beginner'
export type Part = 'All' | 'Melody' | 'Bass' | 'Chords'
export interface Arrangement {
  natural?:boolean
  density?:Density
  interpretation:Interpretation
  part:Part
  basicBass:boolean
  duet:boolean
  raw:boolean
}
export const defaults:Arrangement={natural:false,density:'Balanced',interpretation:'Natural',part:'All',basicBass:false,duet:false,raw:false}
export type Hands = 'Both' | Hand

// Weak, short activations and retriggered tails are common transcription artifacts.
// Do not gate hand-entered notes or MIDI ornaments with the detector thresholds.
export function clean(notes: Note[], attacks = new Set<Note>()) {
  const out: Note[] = [], last = new Map<number, Note>()
  for (const n of notes.slice().sort((a,b) => a.startTimeSeconds - b.startTimeSeconds)) {
    if (!Number.isFinite(n.startTimeSeconds + n.durationSeconds + n.pitchMidi + n.amplitude) ||
        n.durationSeconds < .065 || (n.durationSeconds < .12 && n.amplitude < .33)) continue
    const previous = last.get(n.pitchMidi)
    if (previous && n.startTimeSeconds - previous.startTimeSeconds < .065 && !attacks.has(n)) {
      previous.durationSeconds = Math.max(endOf(previous), endOf(n)) - previous.startTimeSeconds
      previous.amplitude = Math.max(previous.amplitude, n.amplitude)
      continue
    }
    if (previous && endOf(previous) > n.startTimeSeconds)
      previous.durationSeconds = n.startTimeSeconds - previous.startTimeSeconds
    const event = { ...n }
    out.push(event)
    last.set(event.pitchMidi, event)
  }
  return out
}

// Count recurring one-, two- and three-beat intervals. A stray bass onset
// should not change both of the adjacent beat intervals into a new tempo.
export function beatOf(notes: Note[]) {
  const times:number[] = []
  const gaps = new Float64Array(601) // five milliseconds per bin, up to 3 s
  for (const n of notes) {
    const at = n.startTimeSeconds
    if (at-(times.at(-1) ?? -Infinity) <= .06) continue
    for (let i=times.length-1; i>=0; i--) {
      const delta = at-times[i]
      if (delta > 3) break
      // Direct neighbors disambiguate a fast regular pulse from half-time.
      gaps[Math.round(delta*200)] += i===times.length-1 ? 1.22 : 1
    }
    times.push(at)
  }
  if (times.length < 3) return .6
  let best = 0, tempo = 100
  for (let bpm=62; bpm<=174; bpm++) {
    let score = 0
    for (let beats=1; beats<=3; beats++) {
      const bin = beats*12000/bpm
      for (let i=Math.ceil(bin-13); i<=bin+13; i++)
        score += gaps[i]*(1-Math.abs(i-bin)/13)/beats
    }
    // Break nearly tied subdivisions in favor of a comfortable practice pulse.
    score *= 1-.002*Math.abs(bpm-110)
    if (score > best) { best = score; tempo = bpm }
  }
  return 60/tempo
}

const keys = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
export function tonalCenter(notes: Note[]) {
  const chroma = new Float64Array(12)
  for (const n of notes) chroma[n.pitchMidi % 12] += Math.min(n.durationSeconds, 3) * n.amplitude
  let best = -Infinity, key = { root:0, minor:false }
  for (let root = 0; root < 12; root++) for (const minor of [false,true]) {
    const scale = minor ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11]
    const weight = (i: number) => chroma[(root + i) % 12]
    const score = scale.reduce((sum,n) => sum + weight(n), 0) + weight(0) * .5 +
      weight(7) * .25 + weight(scale[2]) * .16 + ((notes.at(-1)?.pitchMidi ?? -1) % 12 === root ? weight(0) * .12 : 0)
    if (score > best) { best = score; key = { root, minor } }
  }
  return key
}

export function keyOf(notes: Note[]) {
  const { root, minor } = tonalCenter(notes)
  return (root===1 && !minor ? 'D♭' : keys[root]) + (minor ? ' minor' : ' major')
}

// Find a continuous line through the whole phrase. Taking the highest note
// of each chord is easily distracted by a single bright overtone or bass fill.
// Each path uses only actual detections, retaining pitch and attack time.
export function melody(notes: Note[], beat: number, hands: Hands) {
  if (!notes.length) return []
  const spacing = clamp(beat * .43,.205,.32)
  const cost = new Float64Array(notes.length)
  const back = new Int32Array(notes.length).fill(-1)
  const topVoice = new Set<Note>()
  for (let i=0; i<notes.length;) {
    const end = chordEnd(notes,i)
    let top: Note | undefined
    for (let j=i; j<end; j++) {
      const n = notes[j]
      if (n.durationSeconds >= .145 && n.amplitude >= .32 && (!top || n.pitchMidi > top.pitchMidi)) top=n
    }
    if (top && end-i>1) topVoice.add(top)
    i=end
  }
  let best = 0, first = 0, earlier = -1
  for (let i=0; i<notes.length; i++) {
    const n = notes[i], p = n.pitchMidi
    // Beyond a phrase break the best previous path can be reused directly.
    while (first < i && notes[first].startTimeSeconds < n.startTimeSeconds-1.45) {
      if (earlier < 0 || cost[first] > cost[earlier]) earlier = first
      first++
    }
    let link = earlier < 0 ? 0 : cost[earlier]
    back[i] = earlier
    for (let j=first; j<i; j++) {
      const prev = notes[j]
      const gap = n.startTimeSeconds-prev.startTimeSeconds
      // Clear, independent short tones can form swung pairs or quick runs.
      if (gap < .125) break
      if (gap < spacing && ((n.confidence??0)<.69 || (prev.confidence??0)<.69 ||
          prev.durationSeconds>gap+.04 || (prev.pitchMidi===p && gap<.185))) continue
      const jump = Math.abs(p-prev.pitchMidi)
      const distance = Math.max(0,jump-2)*.09 + Math.max(0,jump-7)*.15
      const cut = clamp((prev.durationSeconds-gap)*1.7,0,.8)
      const repeat = !jump && gap < beat * .72 ? .42 : 0
      const score = cost[j] - (distance+cut+repeat)*clamp((1.45-gap)/.75,0,1)
      if (score > link) { link = score; back[i] = j }
    }
    const lead = hands === 'Both' ? clamp((p-56)/16,-.65,.65) : 0
    const edge = p < 36 || p > 96 ? .8 : 0
    const brief = n.durationSeconds < .13 ? .55 : 0
    const strength = .38 + ((n.confidence ?? 1)-1)*.9 + n.amplitude*1.75 + Math.min(.55,n.durationSeconds)*1.45
    cost[i] = link + strength + lead - edge - brief + (topVoice.has(n) ? .52 : 0)
    if (cost[i] > cost[best]) best = i
  }
  const line: Note[] = []
  for (let i=best; i>=0; i=back[i]) {
    const n = notes[i], next = line.at(-1)
    const durationSeconds = next ? Math.min(n.durationSeconds,next.startTimeSeconds-n.startTimeSeconds-.012) : n.durationSeconds
    line.push({ ...n, durationSeconds })
  }
  line.reverse()
  // Use one hand for a phrase, even where the melody crosses middle C.
  for (let i=0; i<line.length;) {
    let j=i+1, total=line[i].pitchMidi
    while (j<line.length && line[j].startTimeSeconds-endOf(line[j-1]) < 1.1) total+=line[j++].pitchMidi
    const hand = hands !== 'Both' ? hands : total/(j-i) < 55 ? 'Left' : 'Right'
    while (i<j) line[i++].hand=hand
  }
  return line
}

interface Split { cut:number, left?:number, right?:number, cost:number, back:number }

// Optimize a sequence of chord splits once, before filtering by practice hand.
function splitHands(song: Song) {
  const groups: Note[][] = [], paths: Split[][] = []
  const learned = song.kind!=='Lesson' && song.kind!=='Demo'
  let previous = -Infinity
  for (let i=0; i<song.notes.length;) {
    const end=chordEnd(song.notes,i), time=song.notes[i].startTimeSeconds
    const group=song.notes.slice(i,end).sort((a,b)=>a.pitchMidi-b.pitchMidi)
    const pitches=group.map(n=>n.pitchMidi)
    const options: Split[]=[]
    const natural=pitches.filter(p=>p<60).length
    const prior=paths.at(-1)
    const continuity=clamp((1.2-(time-previous))/.7,0,1)
    const last=pitches.length-1
    // Bound work on malformed files containing hundreds of simultaneous events.
    const splits = learned && last<24 ? Array.from({length:last+2},(_,k)=>k) : [natural]
    for (const cut of splits) {
      const left=cut ? (pitches[0]+pitches[cut-1])/2 : undefined
      const right=cut<=last ? (pitches[cut]+pitches[last])/2 : undefined
      const excess=(lo:number,hi:number)=>{
        if (hi<=lo) return 0
        const span=pitches[hi]-pitches[lo]
        // A bass octave is a natural one-hand voicing under a higher tune.
        if (lo===0 && hi===1 && span===12 && pitches[hi]<55 && group.some(n=>n.lead)) return .4
        return Math.max(0,span-9)**2*.7 + Math.max(0,hi-lo-4)*30
      }
      let cost = excess(0,cut-1)+excess(cut,last)
      for (let k=0;k<=last;k++) {
        const hand=k<cut?'Left':'Right'
        if (group[k].hand && group[k].hand!==hand) cost+=100
        // Keep a walking bass below G♯2 together when a chord inversion
        // makes the neighboring low keys cheaper to give to the right hand.
        if (audioScore(song) && pitches[k]<=43 && !group[k].hand && k>=cut) cost+=25
        if ((pitches[k]<60)!==(k<cut)) cost+=.45+Math.abs(pitches[k]-59.5)*.22
      }
      if (cut && cut<=last) cost+=.65-Math.min(14,pitches[cut]-pitches[cut-1])*.11
      let back=-1, best=Infinity
      if (prior) for (let k=0;k<prior.length;k++) {
        const p=prior[k]
        const shift=(a?:number,b?:number)=>a===undefined||b===undefined ? 0 :
          Math.abs(a-b)*.075 + Math.max(0,Math.abs(a-b)-9)*.15
        const switchHand=last===0 && ((left && !p.left)||(right && !p.right)) ? 1.1 : 0
        const value=p.cost+continuity*(shift(p.left,left)+shift(p.right,right)+switchHand)
        if (value<best) { best=value; back=k }
      }
      options.push({cut,left,right,cost:cost+(prior?best:0),back})
    }
    groups.push(group)
    paths.push(options)
    previous=time
    i=end
  }
  const last=paths.at(-1) ?? []
  let best=last.reduce((index,s,k)=>s.cost<last[index].cost?k:index,0)
  for (let i=groups.length-1;i>=0;i--) {
    const split=paths[i][best]
    groups[i]=groups[i].map((n,j)=>({...n, hand:n.hand ?? (j<split.cut || (audioScore(song) && n.pitchMidi<=43) ? 'Left':'Right')}))
    best=split.back
  }
  if (audioScore(song)) followVoices(groups,song.notes)
  return groups
}

// A line wandering around middle C stays in the hand that is playing it. Only
// G3..G4 is ambiguous; outside it the chord split decides. Explicit hands win.
function followVoices(groups:Note[][],source:Note[]) {
  const fixed=new Set(source.filter(n=>n.hand || n.finger).map(n=>n.pitchMidi+'@'+n.startTimeSeconds))
  const past:Note[]=[]
  for (const group of groups) {
    for (const n of group) {
      const t=n.startTimeSeconds
      if (n.pitchMidi<55 || n.pitchMidi>67 || fixed.has(n.pitchMidi+'@'+t)) continue
      // The closest recent key in an earlier chord is this line's last step.
      let prior:Note|undefined, best=Infinity
      for (let i=past.length-1; i>=0 && t-past[i].startTimeSeconds<2; i--) {
        const p=past[i], step=Math.abs(p.pitchMidi-n.pitchMidi)
        if (step>4 || t-endOf(p)>.6) continue
        const score=step+(t-p.startTimeSeconds)*4
        if (score<best) { best=score; prior=p }
      }
      if (!prior?.hand || prior.hand===n.hand) continue
      const hand=prior.hand
      // Do not stretch past a ninth or cross the other hand's held keys.
      const held=[...past.filter(p=>endOf(p)>t+.025),...group.filter(k=>k!==n)]
      if (held.some(k=>k.hand===hand ? Math.abs(k.pitchMidi-n.pitchMidi)>14 :
        hand==='Left' ? k.pitchMidi<n.pitchMidi : k.pitchMidi>n.pitchMidi)) continue
      n.hand=hand
    }
    past.push(...group)
    if (past.length>64) past.splice(0,past.length-64)
  }
}

function fingers(part:Note[], hand:Hand) {
  let held:Note[]=[]
  for (let i=0;i<part.length;) {
    const end=chordEnd(part,i), start=part[i].startTimeSeconds
    const chord=part.slice(i,end).sort((a,b)=>a.pitchMidi-b.pitchMidi)
    held=held.filter(n=>endOf(n)>start+.015)
    const unavailable=new Set(held.filter(n=>!chord.some(c=>c.pitchMidi===n.pitchMidi)).map(n=>n.finger))
    const nearby=part.slice(Math.max(0,i-3),end+4).map(n=>pianoPitch(n.pitchMidi))
    const lo=Math.min(...nearby), hi=Math.max(...nearby)
    let best:number[] = [], cost=Infinity
    function choose(values:number[], first:number, score:number) {
      if (score>=cost) return
      const j=values.length
      if (j===chord.length) { best=values; cost=score; return }
      const n=chord[j]
      const target=1+4*(pianoPitch(n.pitchMidi)-lo)/Math.max(1,hi-lo)
      for (let digit=first;digit<=6-chord.length+j;digit++) {
        const f=hand==='Left'?6-digit:digit
        if ((n.finger && n.finger!==f) || unavailable.has(f)) continue
        const interval=j ? (n.pitchMidi-chord[j-1].pitchMidi)/2 : 0
        const stretch=j ? Math.abs(Math.abs(f-values[j-1])-interval)*.45 : 0
        choose([...values,f],digit+1,score+Math.abs(target-digit)+stretch)
      }
    }
    if (chord.length<=5 && chord.at(-1)!.pitchMidi-chord[0].pitchMidi<=12) choose([],1,0)
    chord.forEach((n,j)=>{ if (best[j]) n.finger ??= best[j] })
    held.push(...chord)
    i=end
  }
}

export function withLead(song:Song,enabled:boolean) {
  if (enabled || !song.accompaniment) return song
  return {...song,notes:song.accompaniment,vocalLine:undefined}
}

// The solo voice already has its own attack times, including quick syllables.
// Only borrow the instrumental line in intros, breaks and outros.
function practiceLine(notes:Note[],beat:number,hands:Hands,line?:Note[]) {
  const tracked=line?.length && hands!=='Left' ? line.map(n=>({...n})) : notes.filter(n=>n.lead)
  if(!tracked.length) return melody(notes,beat,hands)
  // The vocal residual can briefly follow the moving bass. Reassign a
  // register outlier only in practice, and only with independent backing
  // support. A sustained lower vocal phrase or a lone leap stays intact.
  const pitches=tracked.map(n=>n.pitchMidi).sort((a,b)=>a-b)
  const floor=pitches.length<24 ? 0 : Math.min(48,pitches[Math.floor(pitches.length*.1)]-7)
  const bass=notes.filter(n=>!n.lead && n.pitchMidi<48)
  let cursor=0
  const voice=tracked.filter((n,i)=>{
    if(n.pitchMidi>=floor) return true
    const at=n.startTimeSeconds
    if([tracked[i-2],tracked[i+2]].some(m=>m && m.pitchMidi<floor && Math.abs(m.startTimeSeconds-at)<1.5)) return true
    while(cursor<bass.length && endOf(bass[cursor])<at-.25) cursor++
    for(let j=cursor;j<bass.length && bass[j].startTimeSeconds<at+.2;j++){
      const d=Math.abs(bass[j].pitchMidi-n.pitchMidi)
      if(endOf(bass[j])>at-.25 && (d<=2 || d===12)) return false
    }
    return true
  })
  const fill=melody(notes.filter(n=>!n.lead && n.pitchMidi>=floor),beat,hands)
  const notesForBreaks:Note[]=[]
  let i=0
  for(const n of fill) {
    while(i<voice.length && voice[i].startTimeSeconds<=n.startTimeSeconds) i++
    const left=i===0 ? -Infinity : endOf(voice[i-1])
    const right=i===voice.length ? Infinity : voice[i].startTimeSeconds
    if(right-left<1.5 || n.startTimeSeconds<left+.12 || n.startTimeSeconds>right-.14) continue
    n.durationSeconds=Math.min(n.durationSeconds,right-n.startTimeSeconds-.012)
    notesForBreaks.push(n)
  }
  return [...voice,...notesForBreaks].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
}

// The simpler views need one playable voice per hand. Respect quick lead
// syllables while keeping the next attack clear of the previous release.
function oneVoice(notes:Note[]) {
  const line:Note[]=[]
  for (const n of notes) {
    const prev=line.at(-1)
    if (prev) {
      const gap=n.startTimeSeconds-prev.startTimeSeconds
      if (gap<.025) {
        if ((n.lead && !prev.lead) || (!!n.lead===!!prev.lead && n.amplitude>prev.amplitude))
          line[line.length-1]=n
        continue
      }
      prev.durationSeconds=Math.min(prev.durationSeconds,gap-.012)
    }
    line.push(n)
  }
  return line
}

export function interpreted(song:Song,lead:boolean,options:Arrangement) {
  if(options.raw && song.detected?.length) return {...song,notes:song.detected,vocalLine:undefined,accompaniment:undefined}
  if(!lead) return withLead(song,false)
  if(!song.tracked?.length || !song.instruments || options.interpretation==='Natural') return song
  return {...song,...scoreParts(song.instruments,song.tracked,options.interpretation)}
}

// Assign each hammer to one part only. Instrumental fills use the phrase
// path between sung passages. A separate bass stroke may fall off the beat.
export function voices(notes:Note[],beat:number) {
  const path=practiceLine(notes,beat,'Both')
  const key=(n:Note)=>n.startTimeSeconds+'@'+n.pitchMidi
  const tune=new Set(path.map(key))
  const result:Record<Exclude<Part,'All'>,Note[]>={Melody:[],Bass:[],Chords:[]}
  for(let i=0;i<notes.length;) {
    const end=chordEnd(notes,i)
    const other:Note[]=[]
    for(;i<end;i++){
      const n=notes[i]
      if(tune.has(key(n))) result.Melody.push(n)
      else if(n.lead) result.Bass.push(n)
      else other.push(n)
    }
    const low=other.filter(n=>n.pitchMidi<48 || (n.hand==='Left' && n.pitchMidi<56))
      .sort((a,b)=>a.pitchMidi-b.pitchMidi)[0]
    for(const n of other) result[n===low?'Bass':'Chords'].push(n)
  }
  return result
}

// A chord considered on its own can fit both hands but still conflict
// with a key held over from the previous beat. Try moving one inner note
// to the free hand without changing pitch, onset, duration or dynamics.
function redistribute(notes:Note[],source:Note[],expressive=false){
  const assigned=new Set(source.filter(n=>n.hand || n.finger).map(n=>n.pitchMidi+'@'+n.startTimeSeconds))
  let changed=false
  let held:Note[]=[]
  for(const [i,n] of notes.entries()){
    const start=n.startTimeSeconds
    held=held.filter(k=>endOf(k)>start+.025)
    const neighbors=held.slice()
    held.push(n)
    if(n.lead || !n.hand || n.pitchMidi<=43 || n.pitchMidi>=76 ||
       assigned.has(n.pitchMidi+'@'+start))continue
    for(let j=i+1;j<notes.length && notes[j].startTimeSeconds<endOf(n)-.025;j++)
      neighbors.push(notes[j])
    const other=n.hand==='Left'?'Right':'Left'
    if(!neighbors.some(k=>k.hand===n.hand && Math.abs(k.pitchMidi-n.pitchMidi)>12))continue
    if(neighbors.some(k=>k.hand===other ? Math.abs(k.pitchMidi-n.pitchMidi)>12 :
      other==='Left'?k.pitchMidi<n.pitchMidi:k.pitchMidi>n.pitchMidi))continue
    const same=neighbors.filter(k=>k.hand===other)
    // An idle hand can take the key too. Stay on the appropriate
    // side of the held voice and respect explicit hands and fingers.
    if(same.length>=5){
      if(!expressive)continue
      // Five successive keys under a long sustain can use the same
      // finger. Count only the keys down together on the receiving hand.
      let active:Note[]=[]
      for(const k of same){
        const at=Math.max(start,k.startTimeSeconds)
        active=active.filter(v=>endOf(v)>at+.025)
        active.push(k)
        if(active.length>=5)break
      }
      if(active.length>=5)continue
    }
    n.hand=other
    delete n.finger
    changed=true
  }
  // A provisional fingering belongs to the full chord. Recalculate
  // after reduction and legato, preserving every explicit digit.
  if(expressive){
    const fixed=new Set(source.filter(n=>n.finger).map(n=>n.pitchMidi+'@'+n.startTimeSeconds))
    for(const n of notes)if(!fixed.has(n.pitchMidi+'@'+n.startTimeSeconds))delete n.finger
  }
  if(changed || expressive)for(const hand of ['Left','Right'] as const)
    fingers(notes.filter(n=>n.hand===hand),hand)
}

export function arrangement(song:Song,difficulty:Difficulty,hands:Hands,lead:boolean,options:Arrangement) {
  return touched(song,arranged(song,difficulty,hands,lead,options))
}

// Arrange on detection salience, then play at the recorded touch, keeping any
// ducking the arrangement applied. A sung lead is already shaped from its level.
function touched(source:Song,score:Song):Song {
  const heard=new Map<string,Note>()
  for(const n of source.tracked?.length ? [...source.notes,...source.instruments??[]] : source.notes)
    heard.set(n.pitchMidi+'@'+n.startTimeSeconds,n)
  const notes=score.notes.map(n=>{
    const from=heard.get(n.pitchMidi+'@'+n.startTimeSeconds)
    if(n.lead || from?.touch===undefined || !from.amplitude)return n
    return {...n,amplitude:clamp(from.touch*n.amplitude/from.amplitude,.25,1)}
  })
  // Keep the tune clear: the left hand gives way while the right is sounding.
  // Entered and imported MIDI keeps its own dynamics.
  if(!audioScore(source)) return {...score,notes}
  const tune=notes.filter(n=>n.hand==='Right')
  return {...score,notes:notes.map(n=>n.hand==='Left' && !n.lead &&
    tune.some(r=>r.startTimeSeconds<=n.startTimeSeconds+.045 && endOf(r)>n.startTimeSeconds)
    ? {...n,amplitude:Math.min(n.amplitude,Math.max(.25,n.amplitude*.82))} : n)}
}

function arranged(song:Song,difficulty:Difficulty,hands:Hands,lead:boolean,options:Arrangement):Song {
  const input=interpreted(song,lead,options)
  if(options.raw && song.detected?.length) return input
  if(options.natural && audioScore(song) && difficulty==='Original' && options.part==='All'){
    const full=arrange(input,'Original','Both')
    const parts=voices(full.notes,song.beat)
    const notes=naturalPiano(full.notes,parts,song.beat,options.density??'Balanced')
    const expressive=song.kind==='Audio' && (song.analysisVersion??0)>=38
    if(expressive)shapePerformance(notes,parts,song)
    if(song.kind==='Audio' && options.density!=='Detailed')redistribute(notes,input.notes,expressive)
    const selected=notes.filter(n=>hands==='Both'||n.hand===hands)
    const pedals=expressive && !song.pedals ? inferPedal(selected,song) : song.pedals
    return {...full,notes:selected,pedals}
  }
  if(options.part!=='All') {
    const full=arrange(input,'Original','Both')
    const notes=voices(full.notes,song.beat)[options.part].filter(n=>hands==='Both'||n.hand===hands)
    return {...full,notes}
  }
  if(difficulty==='Intermediate' && options.duet)
    return arrange({...input,chords:undefined},difficulty,hands)
  const score=arrange(input,difficulty,hands)
  if(difficulty!=='Beginner'||!options.basicBass||hands!=='Both') return score
  let last=-Infinity
  const bass=voices(arrange(input,'Original','Both').notes,song.beat).Bass.filter(n=>{
    if(n.startTimeSeconds-last<song.beat*.9) return false
    last=n.startTimeSeconds
    return true
  }).map(n=>({...n,hand:'Left' as const,durationSeconds:Math.min(n.durationSeconds,song.beat*.9)}))
  const notes=score.notes.map(n=>({...n,hand:'Right' as const}))
  const combined=playable([...notes,...bass].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds),false)
  return {...score,notes:combined}
}

export function arrange(song: Song, difficulty: Difficulty, hands: Hands): Song {
  let selected: Note[]=[]
  const audio=audioScore(song)
  let previous=-Infinity
  const last = new Map<Hand,Note>()
  const groups=splitHands(song)
  const voiced=difficulty==='Advanced' || (difficulty==='Intermediate' && !!song.chords?.length)
  for (const group of groups) {
    const candidates=group.filter(n=>voiced||hands==='Both'||n.hand===hands)
    if (!candidates.length) continue
    const at=Math.min(...candidates.map(n=>n.startTimeSeconds))
    if (difficulty==='Beginner' && !audio) {
      if (at-previous<Math.min(.3,song.beat*.48)) continue
      selected.push(candidates.findLast(n=>n.hand==='Right') ?? candidates[0])
    } else if (difficulty==='Intermediate' && !voiced) {
      for (const hand of ['Left','Right'] as const) {
        const prev=last.get(hand)
        let pick:Note|undefined, best=-Infinity
        for (const n of candidates) {
          if (n.hand!==hand || (n.confidence ?? 1)<.27) continue
          const jump=prev && at-endOf(prev)<.65 ? Math.abs(n.pitchMidi-prev.pitchMidi) : 0
          const bass=audio && hand==='Left' && n.pitchMidi<48 ? 3 : 0
          const rank=bass+(n.lead ? 20 : 0)+(hand==='Left'?-1:1)*n.pitchMidi*.1+n.amplitude*.35+
            (n.confidence ?? 1)*.55-Math.max(0,jump-7)*.14
          if (rank>best) { best=rank; pick=n }
        }
        if (pick) {
          // Avoid inserting isolated midrange chord fragments between bass
          // steps, even when their onset fell just outside chordEnd.
          if (audio && hand==='Left' && prev && prev.pitchMidi<48 && pick.pitchMidi>=48 &&
              pick.startTimeSeconds<Math.max(endOf(prev),prev.startTimeSeconds+song.beat*.72)) continue
          selected.push(pick)
          last.set(hand,pick)
        }
      }
    } else selected.push(...candidates)
    previous=at
  }
  selected.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
  if (difficulty==='Beginner') {
    if (audio) {
      const explicit = new Map<string,Hand>()
      for (const n of song.notes) if (n.hand) explicit.set(n.pitchMidi+'@'+n.startTimeSeconds,n.hand)
      selected=practiceLine(selected,song.beat,hands,song.vocalLine)
      for (const n of selected) n.hand=explicit.get(n.pitchMidi+'@'+n.startTimeSeconds) ?? n.hand
    }
    selected=oneVoice(selected)
  } else if(voiced) {
    selected=playable(selected,difficulty==='Advanced')
  } else if (difficulty==='Intermediate' && audio) {
    const left=oneVoice(selected.filter(n=>n.hand==='Left'))
    let right=selected.filter(n=>n.hand==='Right')
    // Use the same lead as Melody with the walking bass underneath. Insert
    // instrumental right-hand fills only during breaks in the singing.
    if (hands!=='Left' && (song.vocalLine?.length || right.some(n=>n.lead)))
      right=practiceLine(right,song.beat,'Right',song.vocalLine)
    selected=[...left,...oneVoice(right)].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
  }
  if (audio && difficulty!=='Beginner' && selected.some(n=>n.lead)) {
    // Keep the instrumental introduction present. During singing, make
    // room for the melody, especially on bass doubles and close seconds.
    const line=selected.filter(n=>n.lead)
    let i=0
    for(const n of selected) {
      if(n.lead) continue
      while(i<line.length && endOf(line[i])<n.startTimeSeconds-.09) i++
      const until=endOf(n)+.09
      const under=i<line.length && line[i].startTimeSeconds<until
      // Several syllables can land while one chord rings. A later
      // semitone collision is just as audible as a simultaneous one.
      let adjacent=false
      for(let j=i;j<line.length && line[j].startTimeSeconds<until;j++){
        if(Math.abs(line[j].pitchMidi-n.pitchMidi)===1){adjacent=true;break}
      }
      const level=adjacent ? .48 : n.pitchMidi<36 ? .58 : n.pitchMidi<48 ? .71 : .76
      const treble=under && n.pitchMidi>line[i].pitchMidi+9 && (n.confidence??1)<.58
      n.amplitude*=under ? level*(treble?.62:1) : .89
    }
  }
  if(voiced && hands!=='Both') selected=selected.filter(n=>n.hand===hands)
  for (const hand of ['Right','Left'] as const) fingers(selected.filter(n=>n.hand===hand),hand)
  return {...song,notes:selected}
}

export const lessons: Song[] = [
  ['First five notes', [60,62,64,65,67,65,64,62,60]],
  ['Left-hand steps', [48,50,52,53,55,53,52,50,48]],
  ['Changing hands', [48,60,52,64,55,67,52,64,48,60]],
  ['Playing together', [[48,60],[50,62],[52,64],[53,65],[55,67],[48,60]]],
  ['Three-note chords', [[60,64,67],[57,60,64],[53,57,60],[55,59,62],[60,64,67]]],
].map((row,i) => {
  const sequence = row[1] as (number | number[])[]
  const beat = [1,.95,.77,1.1,1.35][i]
  const notes = sequence.flatMap((chord,j) => [chord].flat().map((pitchMidi,k) => ({
    pitchMidi, startTimeSeconds: j * beat, durationSeconds: beat * .78, amplitude: .62,
    hand: i === 4 ? 'Right' as const : undefined,
    finger: i === 4 ? [1,3,5][k] : undefined,
  })))
  return { ...songFromNotes(String(row[0]), 'Lesson ' + (i+1), notes, sequence.length * beat, beat, 'Lesson'), id: 'lesson-' + i }
})
