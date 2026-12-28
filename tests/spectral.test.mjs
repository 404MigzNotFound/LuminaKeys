import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sameSustain,chordEntrance,sustainedEnd} from '../src/continuity.ts'
import {naturalPiano} from '../src/natural.ts'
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

test('restore only a continuously sounding, masked chord member',()=>{
  const f=hz(58)*1.005
  const group=[note(45,.85,.15,.68),note(65,.85,.16,.65)]
  const member=()=>note(58,.53,.54,.26)
  const chord=(start,stop=0)=>recording(t=>
    (t>.15?.21*tone(hz(45),t)+.11*tone(hz(65),t):0)+
    (t>=start && (t<stop || t>=.54 || !stop)?.135*tone(f,t):0))
  const estimate=(signal,earliest=0)=>chordEntrance(signal,member(),group,earliest)
  assert.equal(estimate(chord(.15)),.15)
  assert.equal(estimate(chord(.15),.32),.54)
  assert.equal(estimate(chord(.15,.37)),.54)
  assert.equal(estimate(chord(.27)),.54)
  assert.equal(estimate(chord(.54)),.54)
  assert.equal(estimate(chord(0)),.54)
})

test('a long detuned hold bridges a detector dropout, but a rest or phase reset breaks it',()=>{
  const f=hz(57)*1.009
  const first=note(57,.81,.02,.18),next=note(57,.55,.78,.16)
  const pair=fn=>sameSustain(recording(fn),first,next)
  assert.equal(pair(t=>.12*tone(f,t)),true)
  assert.equal(pair(t=>t>.45 && t<.56 ? 0 : .12*tone(f,t)),false)
  assert.equal(pair(t=>t>.765 && t<.8 ? 0 : .12*tone(f,t)),false)
  assert.equal(pair(t=>(t<.53?.12:-.12)*tone(f,t)),false)
  assert.equal(pair(t=>(t<.78?.03:.17)*tone(f,t)),false)
})

test('extend a masked release only to a resolved drop before the next attack',()=>{
  const n=note(55,.61,.11,.23)
  const pcm=recording(t=>.13*tone(hz(62),t)+(t<.762?.11*tone(hz(55)*1.003,t):0))
  assert.ok(Math.abs(sustainedEnd(pcm,n,Infinity)-.762)<.024)
  assert.equal(sustainedEnd(pcm,n,.52),.34)
  assert.equal(sustainedEnd(recording(t=>.1*tone(hz(55),t)),n,.9),.34)
})

test('the piano horizon covers a long blocked poll but a stalled media clock stops early',()=>{
  const piano=new RollClock(),media=new RollClock()
  for(let i=0;i<=30;i++){
    const now=1000+i*1000/60
    const value=piano.position(now,1000,1,1,2,true,650)
    assert.ok(Math.abs(value-(now+8)/1000)<1e-8)
  }
  assert.ok(media.position(1500,1000,1,1,2,true,50)<=1.058)
  assert.equal(piano.position(1517,1510,.1,1,2,false,650),.1)
})

test('keep a coincident natural fifth with its own upper partial',()=>{
  const f=hz(49)
  const chord=recording(t=>.21*tone(f,t)+.05*tone(6*f,t)+.016*tone(12*f,t))
  assert.equal(sustain([note(49),note(80,.46)],chord).length,2)
})

test('Balanced keeps a supported held octave and rejects a weak brief double',()=>{
  const bass=note(41,.92,.12,.46),top=note(72),third=note(57)
  function play(octave){
    return naturalPiano([bass,octave,third,top],
      {Melody:[top],Bass:[bass],Chords:[octave,third]},.56,'Balanced').map(n=>n.pitchMidi)
  }
  assert.deepEqual(play(note(53,.68,.12,.87)),[41,53,57,72])
  assert.deepEqual(play(note(53,.41,.12,.07)),[41,57,72])
})
