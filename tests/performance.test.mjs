import {test} from 'node:test'
import assert from 'node:assert/strict'
import {arrangement,defaults} from '../src/arrange.ts'
import {measureTouch,compactReference} from '../src/analysis.ts'
import {attackPrefix} from '../src/continuity.ts'
import {inferPedal} from '../src/expression.ts'
import {endOf} from '../src/music.ts'
import {reviewAttacks} from '../src/attacks.ts'
import {engine} from '../src/versions.ts'
import {bassOvertone,heldFifth,sharesAttack} from '../src/resonance.ts'
import {pianoLine} from '../src/pianoLine.ts'
import {Scheduler,captureKeys} from '../src/scheduler.ts'

const key=(pitchMidi,startTimeSeconds,durationSeconds,sourceLevel)=>({
  pitchMidi,startTimeSeconds,durationSeconds,sourceLevel,confidence:.8,amplitude:.76
})
const note=(p,t,s=.7)=>({...key(p,t,.3,s),lead:true,hand:'Right'})
const options={...defaults,natural:true}
const audio=notes=>({kind:'Audio',analysisVersion:engine(true),notes,duration:5,beat:.5})
const perform=(s,settings=options)=>arrangement(s,'Original','Both',true,settings)
const record=fn=>Float32Array.from({length:22050*2},(_,i)=>fn(i/22050))
const hz=p=>440*2**((p-69)/12)
const sine=(f,t)=>Math.sin(2*Math.PI*f*t)

test('measured syllable energy survives interpretation and drives repeatable dynamics only in Natural',()=>{
  const line=[.17,.38,.53,.78,.98,.81,.62,.44,.21].map((strength,i)=>({
    ...note(62+i%3,.32*i),strength,center:62+i%3,spread:.07,onsetDip:0
  }))
  const notes=pianoLine([],line,'Natural')
  assert.deepEqual(notes.map(n=>n.sourceLevel),line.map(n=>n.strength))
  const s=audio(notes),original=structuredClone(s)
  for(const density of ['Minimal','Balanced','Detailed']){
    const run=()=>perform(s,{...options,density})
    const copy=run().notes
    assert.deepEqual(copy,run().notes)
    assert.deepEqual(copy.map(n=>[n.pitchMidi,n.startTimeSeconds]),notes.map(n=>[n.pitchMidi,n.startTimeSeconds]))
    assert.ok(copy[0].amplitude<.46 && copy[4].amplitude>.76 && copy[8].amplitude<.46)
    for(let i=1;i<9;i++)assert.ok((copy[i].amplitude-copy[i-1].amplitude)*(i<5?1:-1)>0)
  }
  assert.deepEqual(perform(s,defaults).notes.map(n=>n.amplitude),notes.map(n=>n.amplitude))
  assert.deepEqual(s,original)
  const old=perform({...s,analysisVersion:37})
  assert.deepEqual(perform({...s,kind:'Edit',originKind:'Audio'}).notes,old.notes)
})

test('repeated syllables lift, a step connects, and a breath remains silent',()=>{
  const song=audio([note(63,0),note(63,.3),note(65,.6),note(71,1.5)])
  const [a,b,c,d]=perform(song).notes
  assert.ok(endOf(a)<.3 && endOf(a)>=.276)
  assert.notEqual(a.amplitude,b.amplitude)
  assert.ok(endOf(b)>.6 && endOf(b)<.62)
  assert.ok(endOf(c)<d.startTimeSeconds-.5)
})

test('acoustic measurement distinguishes release decay from silence or a fresh onset',()=>{
  const keys=Array.from({length:5},(_,i)=>key(60,.05+i*.36,.23))
  const x=record(t=>{
    const n=keys.findLast(n=>t>=n.startTimeSeconds)
    if(!n)return 0
    const i=keys.indexOf(n),tail=t>endOf(n)
    return (i+1)*.07*sine(hz(60),t)*(tail?[.38,0,1.6,.3,.35][i]:1)
  })
  measureTouch(keys,x)
  assert.ok(keys[4].sourceLevel>4*keys[0].sourceLevel)
  assert.ok(keys[0].decayRatio>.32 && keys[0].decayRatio<.44)
  assert.equal(keys[1].decayRatio,undefined)
  assert.equal(keys[2].decayRatio,undefined)
})

test('pedal follows decays, clears ahead of harmony and repeats, and respects explicit CC64',()=>{
  const bass=key(40,0,1.2)
  const chord={...key(55,.01,.4),decayRatio:.75}
  const song=audio([bass,chord,note(67,.02),key(55,.57,.4)])
  const [down,up]=inferPedal(song.notes,song)
  assert.ok(down.value>=.5 && down.time<endOf(chord))
  assert.ok(up.value===0 && up.time<.57)
  const [half,clear]=inferPedal([bass,{...chord,decayRatio:.24}],{...song,chords:[{time:.54}]})
  assert.ok(half.value>0 && half.value<.5 && clear.time<.54)
  assert.deepEqual(inferPedal([chord],song),[])
  assert.deepEqual(inferPedal([bass,chord,note(56,.43)],song),[])
  const pedals=[{time:.2,channel:0,value:.55},{time:1.4,channel:0,value:0}]
  assert.deepEqual(perform({...song,pedals}).pedals,pedals)
  assert.equal(perform(song,defaults).pedals,undefined)
})

test('a discarded prefix requires a continuous rise, never a separate pickup or phase reset',()=>{
  const f=hz(72),n=key(72,.39,.35)
  const tone=(t,u=t)=>Math.min(1,Math.max(0,(t-.24)/.072))*(sine(f,u)+.24*sine(2*f,u))
  const check=fn=>attackPrefix(record(fn),n,.28,0)
  const start=check(t=>tone(t))
  assert.ok(start>=.235 && start<.27)
  assert.equal(check(t=>tone(t,t<.38?t:t+.001)),undefined)
  assert.equal(check(t=>t>.34&&t<.38?0:tone(t)),undefined)
  assert.equal(attackPrefix(record(t=>tone(t)),n,.28,.32),undefined)
})

test('a shared fifth partial must follow its parent in both signals, including the release',()=>{
  const f=hz(38)*1.009
  const lower=key(38,.25,.68),top={...key(66,.26,.64),confidence:.54}
  const x=record(t=>t<.25 || t>.93 ? 0 : .22*sine(f,t)+.04*sine(5*f,t))
  assert.ok(sharesAttack(x,top,lower,[]))
  for(const fn of [
    t=>.04*sine(f*2**(28/12),t),t=>.02*sine(f*10,t),
    t=>t>.91?.025*sine(5*f,t):0,t=>t>.45 && t<.65?.04*sine(5*f,t):0
  ]){
    const extra=x.map((v,i)=>v+fn(i/22050))
    assert.equal(sharesAttack(extra,top,lower,[]),false)
    assert.equal(reviewAttacks([{...lower},{...top}],x,compactReference(extra)).length,2,String(fn))
  }
})

test('a stretched bass series is distinct from an independently played upper octave',()=>{
  const f=hz(34),lower=key(34,.24,.8),upper=key(46,.24,.8)
  const x=record(t=>t<.24 || t>1.04?0:
    [.07,1,.32,.36,.18,.12,.13].reduce((s,v,i)=>{
      const h=i+1
      return s+.19*v*sine(h*(f+.004*h*h),t)
    },0))
  assert.ok(bassOvertone(x,upper,lower))
  const octave=x.map((v,i)=>v+.11*sine(f*4+.55,i/22050))
  assert.equal(bassOvertone(octave,upper,lower),false)
  assert.equal(bassOvertone(x,{...upper,startTimeSeconds:.34},lower),false)
  assert.equal(bassOvertone(x,{...upper,durationSeconds:1.2},lower),false)
})

test('a prepared score can be replaced, and a seek into inferred sustain resumes at sample offset',()=>{
  const q=new Scheduler(),calls=[]
  const song=audio([key(48,.2,.31),key(55,.2,1)])
  song.pedals=[{time:.46,channel:0,value:.6},{time:.72,channel:0,value:0}]
  q.prepare(audio([note(72,0)]))
  const voice={clock:()=>1,attack:(...args)=>calls.push(args),release(){},pedal(){}}
  try{
    q.start(voice,song,.6,1,5)
    assert.deepEqual(calls.map(a=>a[0]),[48,55])
    assert.ok(Math.abs(calls[0][6]-.4)<1e-6)
    calls.length=0
    q.start(voice,song,.8,1,5)
    assert.deepEqual(calls.map(a=>a[0]),[55])
  }finally{q.reset()}
})

test('comparison reserves pedal-held samples across the cut without changing note-offs',()=>{
  const song=audio([key(40,0,.19),key(42,.1,.2),{...key(44,.1,.2),channel:1},key(47,.7,.3)])
  song.pedals=[{time:.2,channel:0,value:.6},{time:.23,channel:0,value:.84},
    {time:.6,channel:0,value:.3},{time:.68,channel:0,value:.83}]
  assert.deepEqual(captureKeys(song,.45,1.5).map(n=>[n.pitchMidi,endOf(n)]),[[42,.6],[47,1.5]])
  assert.deepEqual(captureKeys(song,.61,.69),[])
  assert.equal(song.notes[1].durationSeconds,.2)
})

test('seeking past another hammer under sustain leaves one voice per lifted key and channel',()=>{
  const q=new Scheduler(),ids=[]
  const song=audio([key(48,0,.3),{...key(48,0,.3),channel:1},key(48,.4,.3)])
  song.pedals=[0,1].map(channel=>({time:.2,channel,value:.8}))
  try{
    q.start({clock:()=>1,attack:(...args)=>ids.push(args[4]),release(){},pedal(){}},song,.8,1,5)
    assert.deepEqual(ids,[1,2])
  }finally{q.reset()}
})

test('an inner key can use the hand playing five successive melody notes, preserving a manual finger',()=>{
  const tune=Array.from({length:6},(_,i)=>({...note(65+i%2,.31+.18*i),durationSeconds:.16}))
  tune[0].finger=4
  const song=audio([key(40,.1,1.5),key(55,.31,1.1),...tune])
  const keys=perform(song).notes
  assert.equal(keys.find(n=>n.pitchMidi===55)?.hand,'Right')
  assert.equal(keys.find(n=>n.pitchMidi===65)?.finger,4)
  assert.equal(song.notes[1].hand,undefined)
})

test('a carried fifth partial needs both edges and an independent explanation for a competing third',()=>{
  const lower=key(53,.1,1.5),upper={...key(81,.52,.59),confidence:.51}
  const other=key(72,.47,.75)
  const f=hz(53)*1.009
  const sound=(drift,attack=0)=>record(t=>t<.1 || t>1.6?0:
    .18*sine(f,t)+.03*sine(5*f,t)+.013*sine(15*f+drift,t)+
    (t>.52 && t<1.11?attack*sine(5*f,t):0))
  assert.ok(heldFifth(sound(-3),lower,upper,[other]))
  assert.ok(!heldFifth(sound(-3),lower,upper,[]))
  assert.ok(!heldFifth(sound(0),lower,upper,[other]))
  assert.ok(!heldFifth(sound(-3,.02),lower,upper,[other]))
  assert.ok(!heldFifth(sound(-3),lower,{...upper,startTimeSeconds:.14},[other]))
})

test('a bass reattack under a nearby chord needs a valley and corroborating phase reset',()=>{
  const bass=key(44,.16,1.96),t=.16+1
  const notes=[bass,key(47,.16,1.93),key(51,.16,1.93),key(56,.16,1.93),key(71,t,.47)]
  function check(restart,breakKey){
    const pcm=record(time=>{
      let sum=0
      for(const n of notes){
        if(time<n.startTimeSeconds || time>=endOf(n))continue
        const low=n===bass
        if(low && breakKey && time>t-.04 && time<t)continue
        const phase=low && restart && time>=t?t:n.startTimeSeconds
        const age=low && time>=t?time-t:time-n.startTimeSeconds
        const d=low?.96:n.durationSeconds
        const env=Math.min(1,age*110,Math.max(0,d-age)*85)*Math.exp(-age*.87)
        const f=hz(n.pitchMidi)
        sum+=env*(low?(time<t?.22:.175):.112)*(sine(f,time-phase)+.21*sine(2*f,time-phase)+.12*sine(3*f,time-phase))
      }
      return sum
    })
    return reviewAttacks(structuredClone(notes),pcm,pcm).filter(n=>n.pitchMidi===44)
  }
  assert.equal(check(true,true).length,2)
  assert.equal(check(false,true).length,1)
})

test('a short bass prediction over a release must have acoustic support, including quiet pickups',()=>{
  const at=.87
  const short={...key(40,at-.074,.07),confidence:.56}
  const events=[key(35,.1,.72),short,key(52,at,.71),key(40,at,.68)]
  const play=velocity=>{
    const pcm=record(t=>{
      let y=0
      for(const n of events){
        if(t<n.startTimeSeconds || t>=endOf(n))continue
        const a=n===short?velocity:n.pitchMidi===35?.105:.23
        const f=hz(n.pitchMidi)
        const dt=t-n.startTimeSeconds
        y+=a*Math.min(1,dt*110,(endOf(n)-t)*105)*(sine(f,dt)+.2*sine(2*f,dt))
      }
      return y
    })
    return reviewAttacks(structuredClone(events),pcm,pcm).filter(n=>n.pitchMidi===40)
  }
  assert.equal(play(0).length,1)
  assert.equal(play(.025).length,2)
})
