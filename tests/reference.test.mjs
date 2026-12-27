import {test} from 'node:test'
import assert from 'node:assert/strict'
import { study, synth, verifyMidi, evaluate } from './reference.mjs'
import { extractLead,downsampleVoice,scoreParts } from '../src/lead.ts'
import { monoForPitch } from '../src/transcription.ts'

test('reference evaluator penalizes wrong octaves, silence, repeats and ornament intrusions independently',()=>{
  const n=study().notes.find(n=>n.role==='voice')
  const extra=(pitch,dt)=>({...n,pitchMidi:pitch,startTimeSeconds:n.startTimeSeconds+dt,durationSeconds:.12})
  const x=evaluate([n],[extra(n.pitchMidi+12,0),extra(n.pitchMidi,.14),extra(n.pitchMidi+1,.25)])
  assert.deepEqual([x.missing,x.wrong,x.extra,x.octaves,x.repeats,x.fragments,x.ornaments,x.f1],[1,1,2,1,1,1,1,0])
  assert.equal(evaluate([n],[]).recall,0)
  assert.equal(evaluate([n],[n,n]).precision,.5)
})
test('signed onset bias and clock drift are distinct from absolute errors',()=>{
  const expected=[0,10,20,30,40,50].map((startTimeSeconds,i)=>({pitchMidi:60+i,startTimeSeconds,durationSeconds:1}))
  const actual=expected.map(n=>({...n,startTimeSeconds:n.startTimeSeconds*1.001+.01}))
  const score=evaluate(expected,actual)
  assert.deepEqual([score.signedMs,score.medianMs,score.p95Ms,score.driftMsPerMinute],[35,30,60,60])
  assert.deepEqual(score.thirds,[15,35,55])
})
for(const args of [['ballad',0,120],['swing',2,100],['runs',-2,144]]) {
  test('MIDI round trip and isolated vocal benchmark '+args[0],async()=>{
    const ref=study(...args)
    await verifyMidi(ref)
    const tones=extractLead(downsampleVoice(synth(ref,22050,'voice')))
    const line=scoreParts(ref.notes.filter(n=>n.role!=='voice'),tones).vocalLine
    const score=evaluate(ref.notes.filter(n=>n.role==='voice'),line)
    console.log(args[0],JSON.stringify(score))
    assert.equal(score.missing,0)
    assert.equal(score.extra,0)
    assert.equal(score.f1,1)
  })
}
test('three minutes of silent PCM produce no vocal or anti-phase artifacts',()=>{
  const x=new Float32Array(180*22050)
  assert.equal(monoForPitch(x,x).some(Boolean),false)
  assert.deepEqual(extractLead(downsampleVoice(x)),[])
})
