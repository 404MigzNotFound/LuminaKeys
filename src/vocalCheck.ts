import type {VocalTone} from './pianoLine.ts'
import {endOf} from './music.ts'

export interface Estimate { pitch:number, strength:number }

// Query the interior of a vowel, excluding its attack, release and glides.
export function centers(line:VocalTone[]) {
  return line.flatMap(n=>[.28,.5,.72].map(f=>n.startTimeSeconds+f*n.durationSeconds))
}

// Keep an independently measured onset even when the period estimate
// belongs to a lower common divisor of two simultaneous vocal pitches.
export function reconcile(line:VocalTone[],evidence:Estimate[]){
  return line.map((n,i)=>{
    const estimates=evidence.slice(i*3,i*3+3)
      .filter(x=>x.strength>.57 && x.pitch>=39 && x.pitch<=84).sort((a,b)=>a.pitch-b.pitch)
    if(estimates.length<2 || estimates.at(-1)!.pitch-estimates[0].pitch>.53) return n
    const pitch=estimates.reduce((a,b)=>a+b.pitch,0)/estimates.length
    const key=Math.round(pitch)
    const jump=Math.abs(key-n.pitchMidi)
    if(!jump || Math.abs(key-pitch)>.34) return n
    const weak=(n.confidence??1)<.81 || (n.spread??0)>.42 || (n.strength??1)<.24
    const neighbors=[line[i-1],line[i+1]].filter(m=>m &&
      Math.max(n.startTimeSeconds-endOf(m),m.startTimeSeconds-endOf(n))<.36)
    const nearer=neighbors.some(m=>Math.abs(m.pitchMidi-key)<=5 &&
      Math.abs(m.pitchMidi-n.pitchMidi)>=9)
    const supported=estimates.length===3 && estimates.every(e=>e.strength>.73)
    if(jump===1 && !(weak && supported && Math.abs((n.center??n.pitchMidi)-key)<.72))return n
    if(jump>1 && !((jump===12 || jump===24) && (nearer || weak || supported)) &&
       !(jump>=6 && nearer && supported && weak))return n
    return {...n,pitchMidi:key,center:pitch,spread:estimates.at(-1)!.pitch-estimates[0].pitch,
      reason:'Corrected · corroborated vocal pitch'}
  })
}
