import { clamp, endOf } from './music.ts'
import type { Note } from './music.ts'

export interface Chord { time:number, end:number, root:number, quality:string, bass:number, confidence:number }
const shapes=Object.entries({
  '':[0,4,7], m:[0,3,7], dim:[0,3,6], aug:[0,4,8], sus2:[0,2,7], sus4:[0,5,7],
  '7':[0,4,7,10], maj7:[0,4,7,11], m7:[0,3,7,10], dim7:[0,3,6,9], 'm7♭5':[0,3,6,10],
  add9:[0,2,4,7], '9':[0,2,4,7,10], maj9:[0,2,4,7,11], m9:[0,2,3,7,10],
  '11':[0,2,4,5,7,10], m11:[0,2,3,5,7,10], '13':[0,2,4,7,9,10]
})
const names=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']
export const chordName=(c:Chord)=>names[c.root]+c.quality+(c.bass===c.root?'':'/'+names[c.bass])

// Match only complete observed templates. A bass inversion is evidence for
// spelling ambiguous shapes but never a requirement that bass equal root.
function identify(notes:Note[],time:number,span:number,last?:Chord) {
  const weight=new Float64Array(12)
  let low=Infinity
  const ends=new Float64Array(12)
  for(const n of notes) {
    const left=Math.max(n.startTimeSeconds,time),right=Math.min(endOf(n),time+span)
    if(right-left<.045 || (n.confidence??1)<.26) continue
    const pc=n.pitchMidi%12
    weight[pc]=Math.max(weight[pc],(right-left)/span*(n.confidence??1)*Math.sqrt(n.amplitude))
    low=Math.min(low,n.pitchMidi)
    ends[pc]=Math.max(ends[pc],endOf(n))
  }
  const total=weight.reduce((a,b)=>a+b,0)
  if(weight.filter(w=>w>.035).length<3) return
  const bass=low%12
  let best=0, result:Chord|undefined
  for(let root=0;root<12;root++) {
    if(!weight[root]) continue
    for(const [quality,intervals] of shapes) {
      const tones=intervals.map(i=>weight[(root+i)%12])
      if(tones.some(w=>w<.035)) continue
      const coverage=tones.reduce((a,b)=>a+b,0)/total
      if(coverage<.74) continue
      const continuing=last && last.end>=time-.08 && root===last.root && quality===last.quality
      const score=coverage+(root===bass?.035:0)+(continuing?.045:0)-.012*intervals.length
      if(score>best) {
        best=score
        // An incidental passing tone may release before the chord.
        const end=Math.min(...intervals.map(i=>ends[(root+i)%12]))
        result={time,end,root,quality,bass,confidence:coverage}
      }
    }
  }
  return result
}

export function chordsOf(notes:Note[],beat:number){
  const result:Chord[]=[]
  const span=clamp(beat*.72,.23,.5)
  let held:Note[]=[]
  for(let i=0;i<notes.length;){
    const time=notes[i].startTimeSeconds
    held=held.filter(n=>endOf(n)>time+.045)
    while(i<notes.length && notes[i].startTimeSeconds<time+.10) {
      const n=notes[i++]
      if(!n.lead) held.push(n)
    }
    const last=result.at(-1)
    const chord=identify(held,time,span,last)
    if(!chord) continue
    if(last && last.end>=time-.045 && chordName(last)===chordName(chord)) last.end=Math.max(last.end,chord.end)
    else {
      if(last) last.end=Math.min(time,last.end)
      result.push(chord)
    }
  }
  return result
}
