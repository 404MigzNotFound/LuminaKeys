import {test} from 'node:test'
import assert from 'node:assert/strict'
import {RollClock} from '../src/timing.ts'
import {lanePlan} from '../src/lanes.ts'
const n=(pitchMidi,startTimeSeconds,durationSeconds)=>({pitchMidi,startTimeSeconds,durationSeconds,amplitude:.63})
test('a long note never changes width as a future neighbor enters or leaves view',()=>{
  const [long,left,right,free]=lanePlan([n(62,0,12),n(61,4,.2),n(63,8,.3),n(62,12,.7)],false)
  assert.ok(long.trimLeft && long.trimRight && left.trimRight && right.trimLeft)
  assert.ok(!free.trimLeft && !free.trimRight)
})
test('different octaves split only their shared interval even when they first appear seconds apart',()=>{
  const notes=[n(24,0,7),n(36,5,4),n(37,8,.7),n(36,9,.3)]
  const [a,b,c,d]=lanePlan(notes,true)
  assert.equal(a,b)
  assert.deepEqual(a.registers,[24,36])
  assert.ok(a.trimRight && c.trimLeft && !d.trimRight)
  assert.deepEqual(d.registers,[36])
  assert.equal(lanePlan(notes,false)[0].registers,undefined)
})
test('white-key neighbors and notes meeting exactly at release stay full width',()=>{
  const layout=lanePlan([n(64,0,1),n(65,0,1),n(66,1,1),n(65,2,.1)],false)
  assert.ok(layout.every(row=>!row.trimLeft && !row.trimRight))
})

test('the release gap separates repeated keys without shrinking isolated notes',()=>{
  const a=n(60,1,.2),b=n(60,1.2,.6)
  const [first,last]=lanePlan([a,b],false)
  assert.ok(first.gap>0)
  assert.equal(last.gap,undefined)
  assert.equal(a.durationSeconds,.2)
})

test('coast through blocked polls, stay monotone on jitter, snap to pause and seek',()=>{
  const clock=new RollClock()
  assert.equal(clock.position(100,100,1,1,4,false),1)
  const at=clock.position(185,100,1,1,4,true)
  assert.ok(at>=1.085 && at<=1.094)
  assert.ok(clock.position(201,201,1.082,1,4,true)>at)
  assert.equal(clock.position(218,218,.4,1,4,false),.4)
  assert.equal(clock.position(270,270,.4,1,4,false),.4)
  assert.equal(clock.position(455,300,.4,1.25,.55,true),.55)
  assert.ok(clock.position(2000,300,.4,1,4,true)<.8)
})
