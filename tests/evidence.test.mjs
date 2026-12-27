import {test} from 'node:test'
import assert from 'node:assert/strict'
import {centered,transients} from '../src/evidence.ts'
import {refine} from '../src/transcription.ts'
import {study,synth,evaluate} from './reference.mjs'
import {extractLead,downsampleVoice,scoreParts} from '../src/lead.ts'

test('a centered backing cancels while a phase-inverted melody survives subtraction',()=>{
  const ref=study('swing',2,100)
  const vocal=synth(ref,22050,'voice'), bed=synth(ref,22050,'harmony')
  const x=centered(vocal.map((v,i)=>bed[i]+v),vocal.map((v,i)=>bed[i]-v),bed,bed)
  assert.ok(x.every((v,i)=>Math.abs(v-vocal[i])<1e-6))
  const line=scoreParts([],extractLead(downsampleVoice(x))).vocalLine
  assert.equal(evaluate(ref.notes.filter(n=>n.role==='voice'),line).f1,1)
})
test('broadband hits contribute to the beat but do not trigger the sampler',()=>{
  let seed=439
  const x=Float32Array.from({length:22050},(_,i)=>{
    seed=seed*16807%2147483647
    return i%11025<850 ? (seed/2147483647-.5)*.4 : 0
  })
  const pulses=transients(x,22050)
  assert.equal(pulses.length,2)
  assert.ok(pulses.every(p=>p.noise))
  assert.equal(refine([{pitchMidi:61,durationSeconds:.11,startTimeSeconds:0,amplitude:.8,peak:.92,onset:.9}],x).length,0)
})

test('same-key closures survive the polyphonic score assembly, with no invented attacks',()=>{
  for(const args of [['ballad',0,120],['runs',-2,144]]) {
    const ref=study(...args)
    const x=synth(ref,22050,'voice')
    const line=scoreParts([],extractLead(downsampleVoice(x))).vocalLine
    assert.equal(evaluate(ref.notes.filter(n=>n.role==='voice'),line).f1,1)
  }
})
test('interpretation can preserve an articulated turn or reduce a soft neighbor without mutating the source',()=>{
  const line=[60,61,60].map((pitchMidi,i)=>({pitchMidi,center:pitchMidi,amplitude:i===1?.7:.85,
    confidence:.86,onsetDip:.1,lead:true,startTimeSeconds:[0,.3,.44][i],durationSeconds:i===1?.14:.3}))
  const before=structuredClone(line)
  assert.deepEqual(scoreParts([],line,'Faithful').vocalLine.map(n=>n.pitchMidi),[60,61,60])
  assert.deepEqual(scoreParts([],line,'Simplified').vocalLine.map(n=>n.pitchMidi),[60,60])
  assert.deepEqual(line,before)
})
test('quiet gaps inside established singing do not become notes',()=>{
  const x=synth(study('ballad',0,108,6),22050,'voice')
  x.fill(0,22050*4,22050*5)
  const line=extractLead(downsampleVoice(x))
  assert.ok(line.length>16)
  assert.ok(!line.some(n=>n.startTimeSeconds>4.04 && n.startTimeSeconds<4.95))
})
test('unstable upper breakthrough between close notes is distinct from an articulated leap',()=>{
  const line=[63,77,64].map((pitchMidi,i)=>({pitchMidi,amplitude:.7,startTimeSeconds:i*.32,durationSeconds:.17,
    center:pitchMidi,spread:i===1?.64:.1,onsetDip:.9,confidence:.79,lead:true}))
  assert.deepEqual(scoreParts([],line).vocalLine.map(n=>n.pitchMidi),[63,64])
  assert.equal(scoreParts([],line,'Faithful').vocalLine.length,3)
  line[1].onsetDip=.06
  assert.equal(scoreParts([],line).vocalLine.length,3)
})

import {ceilingCurve} from '../src/trim.ts'
test('sampler safety curve has unity low-level response, a monotone knee and bounded peaks',()=>{
  const curve=ceilingCurve()
  assert.equal(curve[2048],0)
  for(let i=1;i<curve.length;i++){
    assert.ok(curve[i]>curve[i-1] && Math.abs(curve[i])<.98)
    assert.equal(Math.abs(curve[i]),Math.abs(curve[curve.length-1-i]))
    if(Math.abs(i-2048)<=1500) assert.equal(curve[i],i/2048-1)
  }
})

test('comparison capture keeps every rendered sample when a worklet clock repeats and catches up',async()=>{
  const {readFile}=await import('node:fs/promises')
  const {runInNewContext}=await import('node:vm')
  const worklet=await readFile(new URL('../src/capture.js',import.meta.url),'utf8')
  let Capture,output
  const context={sampleRate:48000,AudioWorkletProcessor:class {
    port={postMessage:data=>{output=Array.from(data)}}
  },registerProcessor:(name,processor)=>{Capture=processor}}
  runInNewContext(worklet,context)
  const monitor=new Capture({processorOptions:{start:64/48000,duration:512/48000}})
  for(const [i,frame] of [0,128,128,384,512].entries()) {
    context.currentFrame=frame
    const data=Float32Array.from({length:128},(_,j)=>128*i+j)
    assert.equal(monitor.process([[data,data]],[[data]]),i<4)
  }
  assert.deepEqual(output,Array.from({length:512},(_,i)=>64+i))
})
