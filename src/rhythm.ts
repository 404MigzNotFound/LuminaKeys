import { clamp, lowerBound } from './music.ts'
import type { Note, BeatMark } from './music.ts'
import type { Pulse } from './evidence.ts'
import { beatOf } from './arrange.ts'

export interface Rhythm {
  meter:'3/4'|'4/4'|'6/8'|'Uncertain'
  subdivision:'Straight'|'Triplets'|'Swing'|'Free'
  confidence:number
}

type Accent = {time:number,weight:number}

function accents(notes:Note[],pulses:Pulse[]) {
  const events:Accent[]=[]
  for(const n of notes) {
    const time=n.startTimeSeconds
    const weight=n.amplitude*(n.confidence??1)*(n.pitchMidi<48?1.6:1)
    const last=events.at(-1)
    if(last && time-last.time<.065) last.weight+=weight
    else events.push({time,weight})
  }
  // Percussion can anchor a syncopated passage without being pitched.
  for(const p of pulses) {
    const i=lowerBound(notes,p.time-.06)
    if(notes[i] && notes[i].startTimeSeconds<p.time+.06) continue
    if(p.noise || p.strength>5) events.push({time:p.time,weight:Math.min(.65,p.strength*.06)})
  }
  return events.sort((a,b)=>a.time-b.time)
}

export function rhythmOf(notes:Note[],duration:number,pulses:Pulse[]=[]) {
  const events=accents(notes,pulses)
  let beat=beatOf(notes)
  const grid:BeatMark[]=[]
  const rhythm:Rhythm={meter:'Uncertain',subdivision:'Free',confidence:0}
  if(events.length<3) return {beat,grid,rhythm}
  // Prefer the faster octave only when the intervening beats consistently
  // have attacks AND the smaller subdivision is audible.
  const phase=(period:number)=>{
    const hist=new Float64Array(48)
    for(const e of events) {
      const bin=Math.round(e.time/period*48)%48
      for(let j=-5;j<=5;j++) hist[(bin+j+48)%48]+=Math.min(2,e.weight)*(6-Math.abs(j))
    }
    return hist.indexOf(Math.max(...hist))*period/48
  }
  let offset=phase(beat)
  if(beat>.7) {
    let halves=0,quarters=0
    for(const e of events) {
      const delta=(e.time-offset)/beat
      const d=Math.abs(delta-Math.round(delta))
      if(d>.42) halves++
      if(Math.abs(d-.25)<.075) quarters++
    }
    const count=duration/beat
    if(halves>count*.62 && quarters>count*.38){beat/=2;offset=phase(beat)}
  }
  // Follow the local pulse. A missing attack coasts at the previous rate.
  // Ignore subdivisions far from the predicted beat, including swung ones.
  const strength:number[]=[]
  let period=beat, cursor=0, matches=0
  let at=offset+Math.round((events[0].time-offset)/beat)*beat
  if(at<-.08) at+=beat
  if(Math.abs(at-events[0].time)<beat*.26) at=events[0].time
  while(at<duration && grid.length<100000) {
    const radius=period*.19
    while(cursor<events.length && events[cursor].time<at-radius) cursor++
    let best=0,observed=at,weight=0
    for(let i=cursor;i<events.length && events[i].time<=at+radius;i++) {
      const e=events[i]
      const score=(1-Math.abs(e.time-at)/radius)*Math.sqrt(e.weight)
      if(score>best){best=score;observed=e.time;weight=e.weight}
    }
    const delta=observed-at
    if(best>.11) {
      matches++
      at+=delta*.84
      period=clamp(period+.29*delta,beat*.68,beat*1.42)
    }
    grid.push({time:Math.max(0,at)})
    strength.push(weight)
    at+=period
  }
  rhythm.confidence=matches/Math.max(1,grid.length)
  let early=0,late=0,half=0
  for(let i=0,k=0;i+1<grid.length;i++) {
    const a=grid[i].time,b=grid[i+1].time
    while(k<events.length && events[k].time<b) {
      const f=(events[k++].time-a)/(b-a)
      if(Math.abs(f-1/3)<.075) early++
      if(Math.abs(f-2/3)<.075) late++
      if(Math.abs(f-.5)<.075) half++
    }
  }
  if(rhythm.confidence>.45) {
    const thirds=late>=2 && late>half
    rhythm.subdivision=thirds ? (early>=late*.5?'Triplets':'Swing') : 'Straight'
    let best=.11, first=0, size=0
    const mean=strength.reduce((s,v)=>s+v,0)/strength.length
    for(const group of [...(rhythm.subdivision==='Triplets'?[2]:[]),4,3]) {
      for(let j=0;j<group;j++) {
        let total=0,count=0
        for(let i=j;i<strength.length;i+=group){total+=strength[i];count++}
        const score=total/count-mean
        if(count>=2 && score>best+.0001){first=j;size=group;best=score}
      }
    }
    if(size) {
      rhythm.meter=size===2?'6/8':size===3?'3/4':'4/4'
      for(let i=first,m=1;i<grid.length;i+=size) grid[i].measure=m++
    }
  }
  return {beat,grid,rhythm}
}

// The tempo grid is descriptive. Only a measured, non-percussive
// transient may refine an isolated, uncertain onset. Never move an
// already corrected key or its release.
export function adjustAttacks(notes:Note[],pulses:Pulse[]) {
  let k=0
  return notes.map((n,i)=>{
    const time=n.startTimeSeconds
    while(k<pulses.length && pulses[k].time<time-.025) k++
    const pulse=pulses[k]
    if(!pulse || pulse.noise || pulse.strength<3 || Math.abs(pulse.time-time)>.025 ||
      (n.confidence??1)>=.5 || n.lead || n.reason?.startsWith('Corrected') ||
      (notes[i-1] && time-notes[i-1].startTimeSeconds<.03) ||
      (notes[i+1] && notes[i+1].startTimeSeconds-time<.03)) return n
    const shift=clamp((pulse.time-time)*.5,-.009,.009)
    if(!shift || n.durationSeconds-shift<.025)return n
    return {...n,startTimeSeconds:time+shift,durationSeconds:n.durationSeconds-shift,
      reason:'Corrected · nearby transient'}
  })
}
