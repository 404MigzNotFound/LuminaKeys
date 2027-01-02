import { clamp, endOf } from './music.ts'
import type { Note } from './music.ts'
import { sampleRate as rate } from './transcription.ts'

// Loudest 23 ms frame at an attack.
function peak(pcm:Float32Array,n:Note) {
  const size=512
  let best=0
  const stop=Math.min(pcm.length,Math.round(Math.min(endOf(n),n.startTimeSeconds+.09)*rate)+size)
  for(let i=Math.max(0,Math.round((n.startTimeSeconds-.01)*rate));i+size<=stop;i+=size/2){
    let power=0
    for(let j=i;j<i+size;j++)power+=pcm[j]**2
    if(power>best)best=power
  }
  return Math.sqrt(best/size)
}

// Playing velocity, .25 to 1. Model activation sets the balance between keys;
// it barely moves with volume, so scale it by how loud the surrounding second
// was against the recording's loud passages. Notes are in onset order.
export function measureVelocity(notes:Note[],pcm:Float32Array) {
  const levels=notes.map(n=>peak(pcm,n))
  const loud=levels.slice().sort((a,b)=>a-b)[Math.floor(.9*levels.length)]
  if(!loud)return
  let from=0,to=0
  for(const n of notes){
    while(notes[from].startTimeSeconds<n.startTimeSeconds-1)from++
    while(to<notes.length && notes[to].startTimeSeconds<=n.startTimeSeconds+1)to++
    let local=0
    for(let i=from;i<to;i++)local=Math.max(local,levels[i])
    const db=20*Math.log10(Math.max(1e-3,local/loud))
    n.touch=clamp(n.amplitude*clamp(1+db/36,.45,1.08),.25,1)
  }
}
