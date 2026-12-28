import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compactReference,verify} from '../src/analysis.ts'
import {sustain} from '../src/sustain.ts'
import {RollClock} from '../src/timing.ts'

const hz=p=>440*2**((p-69)/12)
const tone=(f,t)=>Math.sin(2*Math.PI*f*t)
const recording=fn=>Float32Array.from({length:22050},(_,i)=>fn(i/22050))
const note=(pitchMidi,confidence=.85,startTimeSeconds=.12,durationSeconds=.48)=>({
  pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude:confidence
})

test('a rival bass and upper partials need independent support for a second bass',()=>{
  const chord=t=>.21*tone(hz(39),t)+.2*tone(hz(54),t)+.09*tone(hz(61),t)
  const plain=recording(chord),quiet=recording(t=>chord(t)+.05*tone(hz(42),t))
  function pitches(pcm,mix){
    const events=[note(39),note(42,.45),note(54),note(61)]
    return verify(events,events,pcm,[],mix).result.map(n=>n.pitchMidi)
  }
  assert.deepEqual(pitches(plain),[39,54,61])
  assert.deepEqual(pitches(quiet),[39,42,54,61])
  assert.deepEqual(pitches(plain,compactReference(quiet)),[39,42,54,61])
})

test('a phase-locked overtone differs from a nearby independent high note',()=>{
  const f=hz(68)*1.002
  const sound=offset=>recording(t=>.2*tone(f,t)+.025*tone(f*5+offset,t))
  const events=()=>[note(68),note(96,.44)]
  assert.equal(sustain(events(),sound(0)).length,1)
  assert.equal(sustain(events(),sound(2)).length,2)
  assert.equal(sustain([note(68),note(96,.44,.23,.29)],sound(0)).length,2)
})

test('a silent gap vetoes a merge even if the next attack resumes in phase',()=>{
  const events=()=>[note(57,.85,.12,.25),note(57,.55,.68,.22)]
  const sound=gap=>recording(t=>gap && t>.37 && t<.68 ? 0 : .23*tone(hz(57),t))
  assert.equal(sustain(events(),sound(false)).length,1)
  assert.equal(sustain(events(),sound(true)).length,2)
})

test('a worker poll later in the same refresh does not move the strike line',()=>{
  const clock=new RollClock()
  for(let frame=0;frame<120;frame++){
    const now=1000+frame*1000/60,stamp=now+[6,13,-7,-12][frame%4]
    const shown=clock.position(now,stamp,stamp/1000,1,4,true)
    assert.ok(Math.abs(shown-(now+8)/1000)<1e-8)
  }
  assert.equal(clock.position(3000,2990,.2,1,4,false),.2)
})
