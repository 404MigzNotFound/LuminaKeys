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
    // A formant or a doubled voice can dominate all three slices. A
    // connected, brief vowel needs more than those correlated votes to
    // move a whole octave away from both sides of the phrase.
    if((jump===12 || jump===24) && neighbors.length===2 && n.durationSeconds<.36 &&
       (n.onsetDip??0)>.42 && neighbors.every(m=>
         Math.abs(key-m.pitchMidi)>=9 && Math.abs(n.pitchMidi-m.pitchMidi)<=7))return n
    const supported=estimates.length===3 && estimates.every(e=>e.strength>.73)
    if(jump===1 && !(weak && supported && Math.abs((n.center??n.pitchMidi)-key)<.72))return n
    if(jump>1 && !((jump===12 || jump===24) && (nearer || weak || supported)) &&
       !(jump>=6 && nearer && supported && weak))return n
    return {...n,pitchMidi:key,center:pitch,spread:estimates.at(-1)!.pitch-estimates[0].pitch,
      reason:'Corrected · corroborated vocal pitch'}
  })
}

// A loud harmony can produce a shared period below either singer. Check
// the original 22.05 kHz residual before accepting such a low estimate.
// Use three independent windows and require a fundamental plus its own
// overtone. The pitch of a real low vowel wins over octave reinforcement.
export function checkRegister(x:Float32Array,line:VocalTone[]){
  const rate=22050
  const width=1764
  const taper=Float32Array.from({length:width},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/width))
  const window=new Float32Array(width)
  const partial=(key:number)=>{
    const c=2*Math.cos(2*Math.PI*440*2**((key-69)/12)/rate)
    let a=0,b=0
    for(let j=0;j<width;j++){
      const z=window[j]+c*a-b
      b=a;a=z
    }
    return a*a+b*b-a*b*c
  }
  return line.map(n=>{
    const p=n.pitchMidi
    if(p>64 || n.durationSeconds<.24 || (n.confidence??0)<.68)return n
    let winner=0
    for(const f of [.2,.5,.8]){
      const start=Math.round((n.startTimeSeconds+f*n.durationSeconds)*rate)-width/2
      if(start<0 || start+width>x.length)return n
      let total=0
      for(let j=0;j<width;j++){
        const y=window[j]=x[start+j]*taper[j]
        total+=y*y
      }
      if(total<1e-5)return n
      const scale=3/(total*width)
      const share=(pitch:number)=>Math.max(partial(pitch),partial(pitch-.24),partial(pitch+.24))*scale
      if(share(p)>.012)return n
      let best=.12,key=0
      for(const d of [12,19,24]){
        const q=p+d
        if(q>84)break
        const fundamental=share(q)
        if(fundamental<.20)continue
        const second=share(q+12)
        if(second<.035)continue
        const strength=Math.sqrt(fundamental*second)
        if(strength>best){best=strength;key=q}
      }
      if(!key || (winner && key!==winner))return n
      winner=key
    }
    return {...n,pitchMidi:winner,center:winner,reason:'Corrected · sustained harmonic evidence'}
  })
}
