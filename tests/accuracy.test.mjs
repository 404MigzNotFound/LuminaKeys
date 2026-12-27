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
