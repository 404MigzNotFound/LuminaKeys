import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractLead, scoreParts, addLead } from '../src/lead.ts'
import { pianoLine } from '../src/pianoLine.ts'
import { endOf } from '../src/music.ts'
import { stabilizeChords, sampleRate } from '../src/transcription.ts'

const note=(pitchMidi,startTimeSeconds,durationSeconds=.26)=>({
  pitchMidi,startTimeSeconds,durationSeconds,confidence:.85,amplitude:.64
})
const sung=(...args)=>({...note(...args),lead:true,hand:'Right',center:args[0],strength:.8,spread:.17,onsetDip:.85})
const chordBed=[48,50,52,53,55,57,59].map((p,i)=>note(p,i*.5,.48))
const pitches=notes=>notes.map(n=>n.pitchMidi)
const audio=fn=>Float32Array.from({length:sampleRate},(_,i)=>fn(i/sampleRate))

test('a scoop, vibrato and a release fall cost one piano strike',()=>{
  const line=[
    {...sung(62,0,.07),spread:1.2},
    sung(64,.07,.25),
    {...sung(65,.32,.09),spread:.75},
    sung(64,.41,.32),
    {...sung(63,.73,.1),strength:.13}]
  const before=structuredClone(line)
  const clean=pianoLine(chordBed,line)
  assert.deepEqual(pitches(clean),[64])
  assert.equal(clean[0].startTimeSeconds,0)
  assert.ok(Math.abs(endOf(clean[0])-.83)<1e-6)
  assert.deepEqual(line,before)
})

test('a dip marks a real repeated syllable and a detached chromatic passing note survives',()=>{
  const voice=[sung(60,0,.21),{...sung(60,.21,.19),onsetDip:.1},
    {...sung(61,.49,.09),onsetDip:.08,spread:.65},sung(62,.66,.25)]
  assert.deepEqual(pitches(pianoLine(chordBed,voice)),[60,60,61,62])
  const plain=[note(60,0),note(61,.25),note(62,.5)]
  assert.deepEqual(pianoLine(chordBed,plain),plain)
})

test('a bent note resolves to its doubled chord tone while supported accidentals stay',()=>{
  const bed=[...chordBed,note(63,3.7,.45)]
  const uncertain={...sung(61,.51,.25),center:61.36,spread:.61}
  const intentional={...sung(63,3.75,.27),center:63.26,spread:.58}
  for (const shift of [0,1,4,7]) {
    const transpose=n=>({...n,pitchMidi:n.pitchMidi+shift,...(n.lead?{center:n.center+shift}:{})})
    assert.deepEqual(pitches(pianoLine(bed.map(transpose),[uncertain,intentional].map(transpose))),[62+shift,63+shift])
  }
})

test('independent unison timing follows the sung note within a ringing chord',()=>{
  const backing=[note(36,.15,.65),note(60,.2,.5),note(64,.2,.5)]
  const voice=[sung(60,.295,.21)]
  assert.equal(addLead(backing,voice).find(n=>n.lead).startTimeSeconds,.295)
  assert.equal(backing[1].startTimeSeconds,.2)
  assert.deepEqual(pitches(scoreParts(backing,voice).notes),[36,64,60])
})

test('fast deliberate melody and vibrato survive the complete tracking path',()=>{
  const hz=sampleRate/4
  const expected=[60,62,64,65,67,69,67,65,64,62,60]
  let phase=0
  const x=Float32Array.from({length:Math.floor(hz*.22*expected.length)},(_,i)=>{
    const t=i/hz, key=expected[Math.floor(t/.22)]
    phase+=2*Math.PI*440*2**((key+.39*Math.sin(12*Math.PI*t)-69)/12)/hz
    return .24*(Math.sin(phase)+.57*Math.sin(phase*2))
  })
  const notes=scoreParts(chordBed,extractLead(x)).vocalLine
  assert.deepEqual(pitches(notes),expected)
  assert.ok(notes.every((n,i)=>Math.abs(n.startTimeSeconds-i*.22)<.04))
})

test('a swept kick is rejected but an unaccompanied low bass fundamental survives',()=>{
  const kick=audio(t=>.6*Math.exp(-12*t)*Math.sin(2*Math.PI*(64*t-77*t*t)))
  const bass=audio(t=>.26*Math.exp(-2*t)*Math.sin(2*Math.PI*46.249*t))
  const n=note(30,0,.24)
  assert.deepEqual(stabilizeChords([n],kick),[])
  assert.deepEqual(pitches(stabilizeChords([n],bass)),[30])
})

test('premature model releases follow bass and chords, stopping at silence and new attacks',()=>{
  for(const midi of [39,53,67]) {
    const hz=440*2**((midi-69)/12)
    const pcm=audio(t=>t<.49 || t>.62 ? .14*Math.sin(2*Math.PI*hz*t) : 0)
    const notes=[note(midi,0,.3),note(midi,.62,.18)]
    const result=stabilizeChords(notes,pcm)
    assert.equal(result.length,2)
    assert.ok(endOf(result[0])>.4 && endOf(result[0])<.54)
    assert.equal(result[1].startTimeSeconds,.62)
    assert.equal(notes[0].durationSeconds,.3)
  }
})

test('a brief octave flip follows both neighbors but clean octave jumps remain',()=>{
  const line=[sung(64,0,.26),{...sung(71,.27,.174),confidence:.79},
    {...sung(59,.46,.12),confidence:.75,onsetDip:.1},sung(60,.72,.29)]
  assert.deepEqual(pitches(pianoLine([],line)),[64,59,60])
  // The detector can lose the end of the first vowel during a consonant.
  // After filling that gap, the two brief fragments must still form one key.
  line[1].durationSeconds=.10
  line[2].onsetDip=.24
  assert.deepEqual(pitches(pianoLine([],line)),[64,59,60])
  const jumps=[sung(60,0,.198),{...sung(72,.225,.152),confidence:.97,onsetDip:.1},sung(74,.41,.24)]
  assert.deepEqual(pitches(pianoLine([],jumps)),[60,72,74])
})

test('a short subharmonic between nearby keys is not a piano attack',()=>{
  const line=[sung(64,0,.21),{...sung(59,.21,.095),confidence:.83},sung(66,.305,.21)]
  assert.deepEqual(pitches(pianoLine([],line)),[64,66])
  const repeated=[sung(64,0,.25),{...sung(63,.25,.19),strength:.25},sung(64,.44,.41)]
  assert.deepEqual(pitches(pianoLine(chordBed,repeated)),[64])
})

test('a repeated phrase restores only locally played unisons, once, on their real attack',()=>{
  const motif=[67,64,62,65,69,71,69].map((p,i)=>sung(p,i*.25,.23))
  const line=[...motif.filter((_,i)=>i!==3),...motif.map(n=>({...n,startTimeSeconds:n.startTimeSeconds+4}))]
  line[2].durationSeconds=.43
  const notes=[note(53,.75),note(65,.78,.26)]
  const before=structuredClone(line)
  const both=scoreParts(notes,line)
  assert.equal(both.vocalLine.length,14)
  assert.equal(both.vocalLine[3].startTimeSeconds,.78)
  assert.equal(endOf(both.vocalLine[2]),.78)
  assert.equal(endOf(both.vocalLine[3]),1)
  assert.equal(both.notes.filter(n=>n.pitchMidi===65 && n.startTimeSeconds<2).length,1)
  assert.deepEqual(both.accompaniment,notes)
  assert.deepEqual(pianoLine([notes[0]],line).map(n=>n.pitchMidi),pitches(line))
  assert.equal(pianoLine([note(65,.86)],line).length,13)
  assert.deepEqual(line,before)
})
