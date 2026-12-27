// Separate from both historical partitions. Generate each exercise once
// from its seed, before rendering, with no dependence on detector output.
import {songFromNotes} from '../src/music.ts'

export const transfer=[
  ['pedal-study',1,88,48000,'c5',null,15373],
  ['bowed-duet',-2,113,44100,'strings',null,44021],
  ['plucked',0,127,32000,'guitar','tagged',3571],
  ['vowel-pairs',2,95,44100,'choir',null,9857],
  ['broken-beat',-1,156,48000,'synth','stream',28643],
]

export function exercise(spec){
  const [title,key,bpm,,kind,,initial]=spec
  let seed=initial
  const pick=values=>values[Math.floor((seed=seed*16807%2147483647)/2147483647*values.length)]
  const beat=60/bpm,notes=[],beats=[],chords=[]
  const add=(role,p,t,d,v)=>notes.push({role,pitchMidi:p+key,startTimeSeconds:t,
    durationSeconds:d,amplitude:v,channel:['voice','bass','harmony','backing'].indexOf(role)})
  let at=.291,top=pick([71,72,73,75])
  for(let bar=0;bar<3;bar++){
    const root=pick([38,40,42,43]),minor=pick([false,true])
    const shape=[0,minor?3:4,7]
    const pace=beat*pick([.92,1,1.05])
    chords.push({at,root:(root+key)%12,quality:minor?'m':'',pcs:shape.map(p=>(root+p+key)%12)})
    for(const [j,d] of shape.entries())add('harmony',root+12+d,at+.009*j,pace*2.67,.37+j*.044)
    add('bass',root,at,pace*1.86,.69)
    add('bass',root-5,at+2*pace,pace*.76,.57)
    for(let j=0;j<3;j++){
      beats.push(at)
      const pair=j===1 || kind==='synth',swing=kind==='guitar'?.664:.5
      const delta=pick([-3,-2,-1,1,2,4])
      top+=top+delta<68||top+delta>78 ? -delta : delta
      add('voice',top,at,(pair?swing:1)*pace*.89,.72-j*.06)
      if(pair)add('voice',top+(kind==='choir'?0:pick([-2,1,2])),at+pace*swing,pace*(1-swing)*.82,.65)
      if(kind==='choir' && !j)add('backing',top-5,at+.025,pace*.68,.23)
      at+=pace
    }
  }
  return {...songFromNotes(title,'Generated',notes,at+.5,beat,'Audio'),beats,chords}
}
