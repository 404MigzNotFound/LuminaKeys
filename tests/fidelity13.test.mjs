import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanup } from '../src/cleanup.ts'
import { stabilizeChords } from '../src/transcription.ts'
import { tuningOffset, retune, retuneRatio } from '../src/tuning.ts'

const rate=22050
const hz=p=>440*2**((p-69)/12)
const wave=(p,t)=>Math.sin(2*Math.PI*hz(p)*t)
const audio=(seconds,fn)=>Float32Array.from({length:Math.round(rate*seconds)},(_,i)=>fn(i/rate))
const note=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.6,amplitude=.5)=>
  ({pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude})
const count=(out,p)=>out.filter(n=>n.pitchMidi===p).length

test('D major within 35 cents stays D major and no correction exceeds 35 cents',()=>{
  const keys=[38,66,69] // D2, F#4, A4
  for(const cents of [0,-12,-30,-34,30,34,-48,48]) {
    const pcm=audio(6,t=>keys.reduce((s,p)=>s+[1,2,3,4].reduce((v,h)=>
      v+.12/h*Math.sin(2*Math.PI*h*hz(p)*2**(cents/1200)*t),0),0))
    const offset=tuningOffset(pcm,rate), ratio=retuneRatio(offset)
    assert.ok(Math.abs(1200*Math.log2(ratio))<=35+1e-9,cents+' cents moved '+1200*Math.log2(ratio))
    if(Math.abs(cents)>35) continue
    for(const p of keys)
      assert.equal(Math.round(69+12*Math.log2(hz(p)*2**(cents/1200)*ratio/440)),p,cents+' cents')
    if(offset) assert.equal(tuningOffset(retune(pcm,offset),rate),0)
  }
})

test('a late fifth with no strike of its own is an overtone, a struck one stays',()=>{
  const notes=[note(50,0,2,.9,.7),note(57,.5,.4,.6,.3),note(62,.5,.4,.9)]
  const run=fifth=>cleanup(notes,audio(3,t=>.4*wave(50,t)+fifth(t)*wave(57,t))).notes
  assert.equal(count(run(()=>.05),57),0)
  assert.equal(count(run(t=>t<.5 ? 0 : .2),57),1)
})

test('a held bass survives a 300 ms detector gap; a rest or a new strike does not',()=>{
  const notes=[note(45,0,.9),note(64,1.05,.5,.9),note(45,1.2,.6,.9)]
  const basses=level=>count(cleanup(notes,audio(2.4,t=>level(t)*wave(45,t))).notes,45)
  assert.equal(basses(()=>.4),1)
  assert.equal(basses(t=>t>.98 && t<1.12 ? 0 : .4),2)
  assert.equal(basses(t=>t<.9 ? .25 : t<1.2 ? .15 : .6),2)
})

test('a long third of a held chord is not masked by the octave below it',()=>{
  // D2 root, F#2 below, and a quiet F#3 a tenth above the root.
  const pcm=audio(4,t=>.3*wave(38,t)+.2*wave(42,t)+.03*wave(54,t)+.03*wave(66,t))
  const chord=(third,duration)=>[note(38,0,3,.9,.7),note(42,0,3,.9,.6),note(third,.5,duration,.6,.3)]
  assert.equal(count(cleanup(chord(54,2),pcm).notes,54),1)
  assert.equal(count(cleanup(chord(54,.4),pcm).notes,54),0)
  // 28 semitones above D2 is its fifth harmonic.
  assert.equal(count(cleanup([note(38,0,3,.9,.7),note(54,0,3,.9,.6),note(66,.5,2,.6,.3)],pcm).notes,66),0)
})

test('the closing chord follows a quiet fade past the model release',()=>{
  const pcm=audio(6,t=>.4*Math.exp(-1.1*t)*wave(62,t))
  const [last]=stabilizeChords([note(62,.05,1.4,.9)],pcm)
  assert.ok(last.durationSeconds>3,String(last.durationSeconds))
  // With a later attack the same key is not the closing chord.
  const [earlier]=stabilizeChords([note(62,.05,1.4,.9),note(74,4,.5,.9)],pcm)
  assert.ok(earlier.durationSeconds<last.durationSeconds,String(earlier.durationSeconds))
})
