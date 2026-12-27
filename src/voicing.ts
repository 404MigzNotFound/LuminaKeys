import { chordEnd, endOf, clamp } from './music.ts'
import type { Hand, Note } from './music.ts'

// Choose real notes in the player's reach. Preserve bass and tune in their
// register. Only inner voices can take an octave displacement. A held key
// counts against the span even if it came from an earlier rolled chord.
export function playable(notes:Note[],advanced:boolean) {
  const out:Note[]=[]
  const last:Partial<Record<Hand,number>>={}
  let held:Note[]=[]
  const span=advanced?12:9, count=advanced?5:3
  for(let i=0;i<notes.length;) {
    const end=chordEnd(notes,i),start=notes[i].startTimeSeconds
    const group=notes.slice(i,end).sort((a,b)=>a.pitchMidi-b.pitchMidi)
    i=end
    held=held.filter(n=>endOf(n)>start)
    const top=group.find(n=>n.lead) ?? group.findLast(n=>n.hand==='Right')
    const bass=group.find(n=>n.hand==='Left' && n!==top)
    const busy:Note[]=[]
    function add(source:Note,hand:Hand,outer:boolean) {
      const at=source.startTimeSeconds
      const current=busy.filter(n=>n.hand===hand)
      if(current.length>=count || (!outer && (source.confidence??1)<.34)) return
      if(!outer && current.some(n=>(source.pitchMidi-n.pitchMidi)%12===0 &&
        (!advanced || Math.abs(source.pitchMidi-n.pitchMidi)!==12))) return
      let best=Infinity, key:number|undefined,release:Note[]=[]
      for(const shift of outer?[0]:[0,-12,12]) {
        const p=source.pitchMidi+shift
        if(p<21 || p>108 || busy.some(n=>n.pitchMidi===p)) continue
        const conflict=(n:Note)=>n.hand===hand ? Math.abs(n.pitchMidi-p)>span :
          hand==='Left'?n.pitchMidi<=p:n.pitchMidi>=p
        if(busy.some(conflict)) continue
        const sustained=held.filter(n=>endOf(n)>at)
        const lift=sustained.filter(n=>conflict(n)||n.pitchMidi===p)
        const kept=sustained.filter(n=>n.hand===hand && !lift.includes(n))
        if(kept.length+current.length>=count) {
          if(!outer) continue
          lift.push(...kept.sort((a,b)=>endOf(a)-endOf(b)).slice(0,kept.length+current.length-count+1))
        }
        if(!outer && lift.length) continue
        const motion=Math.abs(p-(last[hand]??p))
        const cost=Math.abs(shift)*.45+motion*.16+Math.max(0,motion-8)*.6+lift.length
        if(cost<best) {key=p;release=lift;best=cost}
      }
      if(key===undefined) return
      for(const n of release) n.durationSeconds=Math.min(n.durationSeconds,Math.max(.001,at-n.startTimeSeconds-.008))
      const scale=source.lead?1:outer?(hand==='Right'?1:.92):.77
      const event={...source,pitchMidi:key,hand,amplitude:clamp(source.amplitude*scale,.06,1)}
      if(key!==source.pitchMidi) delete event.finger
      busy.push(event)
      last[hand]=key
    }
    if(top) add(top,'Right',true)
    if(bass) add(bass,'Left',true)
    const inner=group.filter(n=>n!==top && n!==bass).sort((a,b)=>b.amplitude-a.amplitude)
    for(const n of inner) {
      if(!advanced && busy.length>=3) break
      const hand=n.hand??'Right'
      const before=busy.length
      add(n,hand,false)
      if(before===busy.length) add(n,hand==='Left'?'Right':'Left',false)
    }
    held.push(...busy)
    out.push(...busy)
  }
  return out.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
}
