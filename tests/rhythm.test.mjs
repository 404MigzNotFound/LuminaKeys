import { test } from 'node:test'
import assert from 'node:assert/strict'
import {rhythmOf,adjustAttacks} from '../src/rhythm.ts'
const note=(startTimeSeconds,amplitude=.3)=>({pitchMidi:60,amplitude,startTimeSeconds,durationSeconds:.16})
test('weighted downbeats follow a pickup and distinguish waltz, swing and compound duple',()=>{
  for(const [group,sub,meter,feel] of [[3,[0],'3/4','Straight'],[4,[0,2/3],'4/4','Swing'],[2,[0,1/3,2/3],'6/8','Triplets']]) {
    const notes=Array.from({length:24},(_,i)=>sub.map(f=>note(.17+(i+f)*.56,!f && i%group===1?.92:.3))).flat()
    const {grid,rhythm}=rhythmOf(notes,13.6)
    assert.equal(rhythm.meter,meter)
    assert.equal(rhythm.subdivision,feel)
    assert.equal(grid[1].measure,1)
    assert.ok(Math.abs(grid[1].time-.73)<.025)
  }
})
test('local pulse tracks gradual tempo changes, coasts through a rest and leaves played onsets alone',()=>{
  let at=.25
  const notes=Array.from({length:28},(_,i)=>{const n=note(at);at+=.5+i*.003;return n})
  const before=structuredClone(notes)
  const {grid}=rhythmOf(notes.filter((_,i)=>i<8||i>10),at)
  assert.ok(Math.abs(grid[25].time-notes[25].startTimeSeconds)<.04)
  assert.deepEqual(adjustAttacks(notes,[]),before)
  assert.ok(grid.every((g,i)=>!i||grid[i-1].time<g.time))
})
test('weak timing correction is bounded and only follows measured tonal transients',()=>{
  const weak={...note(1.02),confidence:.42}
  const pulse=[{time:1,strength:5,noise:false}]
  assert.ok(Math.abs(adjustAttacks([weak],pulse)[0].startTimeSeconds-1.011)<1e-7)
  assert.deepEqual(adjustAttacks([weak],[]),[weak])
  assert.deepEqual(adjustAttacks([note(1.02)],pulse),[note(1.02)])
})
test('a percussion accent on the estimated beat cannot pull a weak key off its own attack',()=>{
  const weak={...note(1.02),confidence:.42}
  const pulse=[{time:1,strength:5,noise:true}]
  assert.deepEqual(adjustAttacks([weak],pulse),[weak])
})
