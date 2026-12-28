import test from 'node:test'
import assert from 'node:assert/strict'
import { RollClock } from '../src/timing.ts'
import { Scheduler } from '../src/scheduler.ts'
import { reviewAttacks } from '../src/attacks.ts'
import { chordsOf, chordName } from '../src/harmony.ts'
import { compactReference } from '../src/analysis.ts'
import { arrangement, defaults } from '../src/arrange.ts'
import { endOf } from '../src/music.ts'

const key=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.68)=>
  ({pitchMidi,startTimeSeconds,durationSeconds,amplitude:.56,confidence})
const hz=p=>440*2**((p-69)/12)
const sine=(f,t)=>Math.sin(2*Math.PI*f*t)
const record=fn=>Float32Array.from({length:44100},(_,i)=>fn(i/22050))
const env=(t,d)=>Math.max(0,Math.min(1,t/.06,(d-t)/.02))

test('an immediate chord reserves a bounded dispatch margin, including after a seek',()=>{
  let clock=1
  const heard=[]
  const scheduler=new Scheduler()
  const piano={clock:()=>clock,scheduleAhead:{min:.76,max:1.14},release(){},
    attack(p,v,m,time){clock+=.002;heard.push([time,time-clock-.008])}}
  const song={notes:[41,48,53,57,60,65].map(p=>key(p,0,1))}
  try{
    for(const from of [0,.2]){
      heard.length=0
      const start=clock
      scheduler.start(piano,song,from,1,2)
      assert.equal(heard.length,6)
      assert.equal(new Set(heard.map(a=>a[0])).size,1)
      assert.ok(heard.every(([at,lead])=>lead>0 && at-start<=.033))
      scheduler.cancel()
    }
    scheduler.start(piano,song,.3,1,2,undefined,5)
    assert.equal(heard.at(-1)[0],5)
  }finally{scheduler.cancel()}
})

test('a weak upper candidate locked to a detuned partial must have independent evidence',()=>{
  const f=hz(53)*1.011
  const mix=(extra=()=>0)=>record(t=>{
    const u=t-.2
    return env(u,.81)*(.30*sine(f,u)+.06*sine(5*f,u))+extra(u)
  })
  const x=mix()
  const result=(pcm,ref=pcm)=>reviewAttacks([key(53,.2,.81,.93),key(81,.28,.38,.47)],pcm,compactReference(ref))
  assert.deepEqual(result(x).map(n=>n.pitchMidi),[53])
  // Quiet, separately articulated upper note in either recording.
  const doubled=mix(u=>.047*env(u-.08,.38)*sine(hz(81),u))
  assert.equal(result(doubled).length,2)
  assert.equal(result(x,doubled).length,2)
  const longer=mix(u=>u>.70 && u<1.2?.08*sine(5*f,u):0)
  assert.equal(result(longer).length,2)
})

test('a single detuned inner voice may cross several head boundaries but a second stroke survives',()=>{
  const f=hz(58)*1.012
  const audio=(reset=0,gap=0)=>record(t=>{
    const u=t-.15
    return .24*env(u,1.36)*sine(f,u+(u>=.56?reset:0))*(u>.56-gap && u<.56?0:1)
      +.15*sine(hz(71),t)
  })
  const run=(pcm,ref=pcm)=>reviewAttacks([key(58,.15,.56),key(58,.71,.1),key(58,.81,.70)],pcm,compactReference(ref))
  const x=audio()
  const held=run(x)
  assert.equal(held.length,1)
  assert.ok(Math.abs(endOf(held[0])-1.51)<1e-6)
  assert.ok(run(audio(.002)).length>=2)
  assert.ok(run(x,audio(.002)).length>=2)
  assert.ok(run(audio(0,.05)).length>=2)
})

test('a separate treble phrase above a sustained triad does not rename it as a seventh',()=>{
  const bed=[39,51,55,58].map(p=>key(p,.2,1.55))
  const phrase=[key(72,.2,.68),key(71,.97,.6)]
  const labels=notes=>chordsOf(notes,.68).map(chordName)
  assert.deepEqual(labels([...bed,...phrase]),['E♭'])
  assert.deepEqual(labels([...bed,key(72,.2,1.55)]),['Cm7/E♭'])
})

test('the free hand can take a sustained inner voice without changing a manual assignment',()=>{
  const notes=[key(38,.1,1.2),key(53,.29,.53)]
  const run=()=>arrangement({kind:'Audio',duration:2,beat:.5,notes},'Original','Both',true,{...defaults,natural:true}).notes
  assert.deepEqual(run().map(n=>n.hand),['Left','Right'])
  assert.equal(notes[1].hand,undefined)
  notes[1].hand='Left'
  notes[1].finger=3
  assert.deepEqual(run().map(n=>n.hand),['Left','Left'])
  assert.equal(run()[1].finger,3)
})

test('a delayed first poll after seeking starts a new trajectory at the audible time',()=>{
  const clock=new RollClock()
  clock.position(0,0,1.8,1,12,true)
  clock.reset()
  assert.equal(clock.position(16,55,2.03,1,12,true,650,2),2)
  const next=clock.position(33,55,2.03,1,12,true,650,2)
  assert.ok(next>2.013 && next<2.020)
  const follow=clock.position(50,55,2.03,1,12,true,650,2)
  assert.ok(follow-next>.013 && follow-next<.020)
  assert.equal(clock.position(67,67,1,1,12,false),1)
})

test('a first chord inside the deadline cannot be split across a long click handler',t=>{
  t.mock.timers.enable({apis:['setInterval','setTimeout']})
  let ms=0
  t.mock.method(performance,'now',()=>ms)
  const scheduler=new Scheduler(),queued=[]
  const piano={clock:()=>ms/1000,scheduleAhead:{min:.8,max:1.4},release(){},
    attack(p){queued.push(p);ms+=4}}
  try{
    const notes=[41,48,53,57,60,65].map(p=>key(p,.16,.64))
    scheduler.start(piano,{notes},0,1,2)
    assert.equal(queued.length,notes.length)
  }finally{scheduler.cancel()}
})

test('a brief rest in a moving treble phrase preserves the accompanying triad',()=>{
  const bed=[40,52,55,59].map(p=>key(p,.2,1.5))
  const phrase=[key(69,.2,.36),key(70,.74,.27)]
  assert.equal(chordName(chordsOf([...bed,...phrase],.5)[0]),'Em')
})

test('an unresolved early bass window moves only when both channels confirm the silent prefix',()=>{
  const make=level=>record(t=>{
    const early=t>.25 && t<.43?level:0
    return (early+.34*env(t-.43,.39))*sine(hz(39)*1.01,t)+.16*env(t-.43,.44)*sine(hz(72),t)
  })
  const x=make(0),quiet=make(.06)
  const run=(pcm,ref=pcm)=>reviewAttacks([key(39,.26,.56,.91),key(72,.43,.44,.89)],pcm,compactReference(ref))
    .find(n=>n.pitchMidi===39)
  assert.equal(run(x).startTimeSeconds,.43)
  assert.ok(Math.abs(endOf(run(x))-.82)<1e-6)
  assert.equal(run(quiet).startTimeSeconds,.26)
  assert.equal(run(x,quiet).startTimeSeconds,.26)
})

test('brief high notes do not add a ninth, while a quiet chord member still counts',()=>{
  const bed=[41,53,56,60].map(p=>key(p,.2,1.1))
  const phrase=[key(67,.2,.21),key(75,.2,.09)]
  assert.equal(chordName(chordsOf([...bed,...phrase],.5)[0]),'Fm')
  const open=[key(41,.2,.9),key(56,.2,.9),key(72,.2,.57,.41)]
  assert.equal(chordName(chordsOf(open,.5)[0]),'Fm')
})

test('a fleeting seventh above a minor triad differs from a held seventh',()=>{
  const bed=[41,53,56,60].map(p=>key(p,.25,1.3))
  const name=duration=>chordName(chordsOf([...bed,key(75,.25,duration)],.6)[0])
  assert.equal(name(.27),'Fm')
  assert.equal(name(1.3),'Fm7')
})
