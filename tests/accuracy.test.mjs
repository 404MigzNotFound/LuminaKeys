import test from 'node:test'
import assert from 'node:assert/strict'
import { outputDelay, advanceAttack, inputAge, calibration } from '../src/timing.ts'

test('presentation timestamps interpolate only recent output, with latency fallback',()=>{
  const ctx={currentTime:3,baseLatency:.005,outputLatency:.01,getOutputTimestamp:()=>({contextTime:2.9,performanceTime:120})}
  assert.ok(Math.abs(outputDelay(ctx,140)-.08)<1e-6)
  assert.equal(outputDelay(ctx,700),.015)
  assert.equal(outputDelay({currentTime:0}),0)
  assert.equal(inputAge(10,40),.03)
  assert.equal(inputAge(20,1500),0)
  assert.equal(calibration(-430),-200)
  assert.equal(calibration(123),123)
})
test('repitched hammer lead and graph delay compensate scheduled attacks only',()=>{
  assert.ok(Math.abs(advanceAttack(1,.1,.006,.002,.5)-.99)<1e-6)
  assert.equal(advanceAttack(1,1,.006,.002,.5),1)
})

import { Scheduler } from '../src/scheduler.ts'
test('scheduling uses render time while position follows audible time',()=>{
  let time=1
  const strikes=[]
  const s=new Scheduler()
  try {
    for(let i=5;i<=25;i++){
      const speed=i/20
      time=1
      s.start({clock:()=>time,presentationClock:()=>time-.05,attack:(...args)=>strikes.push(args[3])},
        {notes:[{pitchMidi:60,startTimeSeconds:.02,durationSeconds:1,amplitude:.6}]},0,speed,2)
      assert.ok(Math.abs(strikes.at(-1)-(1.012+.02/speed))<1e-6)
      time=1.162
      assert.ok(Math.abs(s.position-.1*speed)<1e-6)
    }
  } finally { s.cancel() }
})

import { revision, sharedRows, hydrate } from '../src/versions.ts'
const note=(pitchMidi,startTimeSeconds,durationSeconds=.3,amplitude=.7)=>({pitchMidi,startTimeSeconds,durationSeconds,amplitude})
test('saved revisions share one source and survive removal of any owner',()=>{
  const a={id:'1',source:{name:'original'},title:'Piano',notes:[note(55,0)]}
  const b={...revision(a,{notes:[note(60,1)]}),id:'2'}
  const rows=[a,...sharedRows([a],b,false)]
  assert.equal(rows[1].source,undefined)
  assert.equal(hydrate(rows)[1].source,a.source)
  assert.equal(sharedRows(rows,a,true)[0].source,a.source)
  assert.equal(a.notes[0].pitchMidi,55)
  assert.equal(b.notes[0].pitchMidi,60)
})
test('section refresh preserves cross-boundary holds, edits and absolute times',()=>{
  const prev={title:'Etude',notes:[note(50,1,2),note(51,2),note(72,4)],beat:.6,duration:6}
  const next=revision(prev,{notes:[note(50,1),note(72,1.4,4),note(60,3)]},[2,4],1)
  assert.deepEqual(next.notes.map(n=>[n.pitchMidi,n.startTimeSeconds]),[[50,1],[72,2.4],[72,4]])
  assert.equal(next.notes[1].durationSeconds,1.6)
  assert.equal(prev.notes[1].pitchMidi,51)
})
