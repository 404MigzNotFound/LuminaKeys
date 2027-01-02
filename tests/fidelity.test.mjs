import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanup } from '../src/cleanup.ts'
import { arrange } from '../src/arrange.ts'
import { measureVelocity } from '../src/touch.ts'
import { songFromNotes } from '../src/music.ts'

const rate=22050
const note=(pitchMidi,startTimeSeconds,durationSeconds=.4,confidence=.9,amplitude=.6)=>
  ({pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude})
const hz=p=>440*2**((p-69)/12)
// Struck strings: [pitch, start, level]. Each decays from its own hammer.
const recording=strikes=>Float32Array.from({length:rate*3},(_,i)=>strikes.reduce((s,[p,at,level])=>{
  const t=i/rate-at
  return t<0 ? s : s+level*Math.min(1,t/.005)*Math.exp(-1.2*t)*Math.sin(2*Math.PI*hz(p)*t)
},0))
const C=[60,62,64,65,67,69,71,72].map(p=>note(p,2.5,.4))

test('a split decay tail rejoins; a real restrike stays separate',()=>{
  const split=()=>[note(43,.2,.7),note(43,.98,.6),...C]
  const count=pcm=>cleanup(split(),pcm).notes.filter(n=>n.pitchMidi===43).length
  assert.equal(count(recording([[43,.2,.4]])),1)
  assert.equal(count(recording([[43,.2,.4],[43,.98,.4]])),2)
})

test('a late octave with no hammer is a ghost; a struck one is kept',()=>{
  const notes=()=>[note(48,.2,1.5),note(60,.7,.4,.6,.3),...C]
  const count=pcm=>cleanup(notes(),pcm).notes.filter(n=>n.pitchMidi===60 && n.startTimeSeconds<1).length
  assert.equal(count(recording([[48,.2,.4],[60,.2,.08]])),0)
  assert.equal(count(recording([[48,.2,.4],[60,.7,.25]])),1)
})

test('a line crossing middle C stays in one hand',()=>{
  const line=[67,65,64,62,60,59,60,62,64].map((p,i)=>note(p,i*.4,.38))
  const song=songFromNotes('Line','Piano',line,4,.5,'Audio')
  assert.deepEqual([...new Set(arrange(song,'Original','Both').notes.map(n=>n.hand))],['Right'])
})

test('velocity follows soft and loud passages between .25 and 1',()=>{
  const strikes=[[60,.2,.04],[60,.6,.04],[60,2,.4],[60,2.4,.4]]
  const notes=strikes.map(([p,at])=>note(p,at,.3))
  measureVelocity(notes,recording(strikes))
  assert.ok(notes[0].touch<notes[2].touch*.7)
  assert.ok(notes.every(n=>n.touch>=.25 && n.touch<=1))
})
