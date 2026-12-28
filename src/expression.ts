import {clamp, endOf, lowerBound, type Note, type PedalEvent, type Song} from './music.ts'

type Parts={Melody:Note[],Bass:Note[],Chords:Note[]}
const identity=(n:Note)=>n.pitchMidi+'@'+n.startTimeSeconds

// Work only on the fresh Natural copies. Keep model confidence, pitch,
// timing and velocity in the source score independent of performance.
export function shapePerformance(notes:Note[],parts:Parts,song:Song){
  const melody=new Set(parts.Melody.map(identity)),bass=new Set(parts.Bass.map(identity))
  const tune=notes.filter(n=>n.lead || melody.has(identity(n)))
  const gap=clamp(song.beat*.55,.18,.46)
  const grid=song.grid??[],chords=song.chords??[]
  let mark=0,chord=0
  const accent=(t:number)=>{
    while(mark+1<grid.length && grid[mark+1].time<t+.042)mark++
    while(chord+1<chords.length && chords[chord+1].time<t+.052)chord++
    const beat=grid[mark],change=chords[chord]
    const pulse=beat && Math.abs(beat.time-t)<.042 ? (beat.measure ? .021 : .009) : 0
    return pulse+(change && Math.abs(change.time-t)<.052 ? .012 : 0)
  }
  // Vocal RMS is relative to the performance's strong frames. Do not
  // reconstruct it from the thresholded detection velocity. A local
  // envelope keeps a brief dip from swallowing a syllable in a long line.
  const levels=tune.map(n=>n.lead && n.sourceLevel!==undefined
    ? clamp(.68+.20*Math.log2(Math.max(.08,n.sourceLevel)/.7),.29,.89)
    : n.amplitude)
  for(let i=0;i<tune.length;i++){
    const n=tune[i],t=n.startTimeSeconds,prev=tune[i-1],next=tune[i+1]
    const left=prev && prev.lead===n.lead && t-endOf(prev)<gap
    const right=next && next.lead===n.lead && next.startTimeSeconds-endOf(n)<gap
    const head=!left && right,tail=left && !right
    const contour=(left?levels[i-1]-levels[i]:0)+(right?levels[i+1]-levels[i]:0)
    const crest=left && right && n.pitchMidi>prev.pitchMidi && n.pitchMidi>next.pitchMidi
    const repeat=left && prev.pitchMidi===n.pitchMidi
    const short=n.durationSeconds<Math.min(.15,song.beat*.26)
    const emphasis=accent(t)+(head?.019:tail?-.035:crest?.015:0)-(short?.022:0)
    const touch=levels[i]+.105*contour+emphasis
    // A restrained echo on a level repeated key. An actual increase
    // in recorded energy takes precedence over the repetition rule.
    n.amplitude=clamp(touch-(repeat && Math.abs(touch-prev.amplitude)<.016?.032:0),.12,.93)
    if(!left || !n.lead || prev.durationSeconds<.105)continue
    const distance=Math.abs(n.pitchMidi-prev.pitchMidi)
    const overlap=endOf(prev)-t
    if(overlap<-.02 || overlap>.025)continue
    // Allow finger changes on connected steps. Give a repeated key
    // time to reset, and lift before a leap. Never bridge a breath.
    const target=repeat ? -.018 : distance>5 ? -.012 : distance<=2 && !short ? .014 : 0
    prev.durationSeconds+=clamp(target-overlap,-.024,0)
  }
  const solo=new Set(tune)
  let line=0
  mark=chord=0
  for(const n of notes){
    if(solo.has(n))continue
    const at=n.startTimeSeconds
    while(line<tune.length && endOf(tune[line])<at-.035)line++
    const sung=tune[line]
    const low=bass.has(identity(n))
    const weight=n.sourceLevel===undefined ? 1 : clamp(1+.09*Math.log2(Math.max(.1,n.sourceLevel)/.6),.87,1.09)
    const value=n.amplitude*weight*(1+accent(at)*(low?1.6:.65))
    const under=sung?.lead && sung.startTimeSeconds<at+.085
    n.amplitude=under ? Math.min(value,sung.amplitude*(low?.91:.82)) : Math.min(.92,value)
  }
}

// Catch a releasing harmony shortly before key-up. A moving bass,
// harmony change, adjacent pitch, repeated key or rest clears the dampers.
// Half pedal lengthens the existing tail without latching a new voice.
export function inferPedal(notes:Note[],song:Song):PedalEvent[]{
  const events:PedalEvent[]=[],chords=song.chords??[]
  const reach=clamp(song.beat*.48,.14,.36)
  const releases=notes.filter(n=>!n.lead && n.pitchMidi<70 && n.durationSeconds>=.17 &&
    (n.decayRatio??0)>.075).sort((a,b)=>endOf(a)-endOf(b))
  let free=0,chord=0
  for(const n of releases){
    const at=endOf(n),down=at-.045
    if(down<free || down<0)continue
    const next=lowerBound(notes,at)
    let up=Math.min(song.duration-.012,at+reach)
    while(chord<chords.length && chords[chord].time<down)chord++
    if(chords[chord])up=Math.min(up,chords[chord].time-.024)
    const held:Note[]=[]
    for(let i=lowerBound(notes,down-2);i<next;i++){
      const k=notes[i]
      if(endOf(k)>=down && k.startTimeSeconds<=down)held.push(k)
    }
    if(held.length<2 || held.length>8 || !held.some(k=>k.pitchMidi<56 && !k.lead))continue
    if(!held.some(k=>endOf(k)>at+.075) && (!notes[next] || notes[next].startTimeSeconds>up))continue
    // Every key released under this pedal matters, including later
    // melody notes. Clear before a new syllable or bass motion.
    for(let i=next;i<notes.length && notes[i].startTimeSeconds<up+.025;i++){
      const k=notes[i]
      if(k.lead || k.pitchMidi<50 || held.some(v=>Math.abs(v.pitchMidi-k.pitchMidi)<=1)){
        up=Math.min(up,k.startTimeSeconds-.025)
        break
      }
      held.push(k)
    }
    if(up-at<.065)continue
    const depth=clamp(.26+.48*(n.decayRatio??0),.28,held.length>5?.44:.69)
    events.push({time:down,channel:0,value:depth},{time:up,channel:0,value:0})
    free=up+.044
  }
  return events
}
