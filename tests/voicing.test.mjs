import {test} from 'node:test'
import assert from 'node:assert/strict'
import {arrange,arrangement,defaults,voices} from '../src/arrange.ts'
import {chordsOf} from '../src/harmony.ts'
import {study} from './reference.mjs'
import {endOf} from '../src/music.ts'
const song=study()
song.notes=song.notes.map(n=>({...n,lead:n.role==='voice'}))
song.chords=chordsOf(song.notes,song.beat)
test('practice parts partition the full score and optional beginner bass stays sparse',()=>{
  const before=structuredClone(song)
  const parts=voices(arrange(song,'Original','Both').notes,.5)
  assert.deepEqual(Object.values(parts).map(a=>a.length),[12,6,9])
  assert.equal(arrangement(song,'Beginner','Both',true,{...defaults,basicBass:true}).notes.length,18)
  const duet=arrangement(song,'Intermediate','Both',true,{...defaults,duet:true})
  assert.deepEqual(duet.notes,arrange({...song,chords:undefined},'Intermediate','Both').notes)
  const raw={...song,detected:song.notes.slice(0,2)}
  assert.deepEqual(arrangement(raw,'Advanced','Right',true,{...defaults,raw:true}).notes,raw.detected)
  assert.deepEqual(song,before)
})
test('revoicing respects held keys, spans, crossings, dense attacks and independent hand practice',()=>{
  const dense={...song,notes:[0,.28,.53].flatMap((at,i)=>[30,35,45,50,52,56,60,62,65,69,70,83].map(p=>({
    pitchMidi:p+i*4,startTimeSeconds:at,durationSeconds:1,amplitude:.65,lead:p===83
  })))}
  for(const level of ['Advanced','Intermediate']) {
    const notes=arrange(dense,level,'Both').notes
    assert.deepEqual(notes.filter(n=>n.lead).map(n=>n.pitchMidi),[83,87,91])
    for(const hand of ['Left','Right']) {
      assert.deepEqual(notes.filter(n=>n.hand===hand),arrange(dense,level,hand).notes)
      for(const n of notes) {
        const held=notes.filter(m=>m.startTimeSeconds<=n.startTimeSeconds && endOf(m)>n.startTimeSeconds)
        const keys=held.filter(m=>m.hand===hand).map(m=>m.pitchMidi)
        assert.ok(keys.length<=(level==='Advanced'?5:3))
        assert.ok(Math.max(...keys)-Math.min(...keys)<=(level==='Advanced'?12:9))
        assert.ok(Math.max(...held.filter(n=>n.hand==='Left').map(n=>n.pitchMidi))<Math.min(...held.filter(n=>n.hand==='Right').map(n=>n.pitchMidi)))
      }
    }
  }
  assert.equal(arrange(dense,'Original','Both').notes.length,dense.notes.length)
})

import { difficultSections } from '../src/practice.ts'
test('a fast passage gets a loop with lead-in before lower-density sections',()=>{
  const score=study('ballad',0,120,6)
  const rapid=Array.from({length:16},(_,i)=>({...score.notes[0],startTimeSeconds:6.18+i*.11,pitchMidi:i%2?68:55}))
  const notes=[...score.notes,...rapid].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const [hard]=difficultSections(notes,score.duration,score.beat)
  assert.ok(hard.from<6.18 && hard.to>7.83 && hard.to<=score.duration)
})

import { Transport } from '../src/transport.ts'
test('adaptive practice slows after missed timed targets and leaves manual speed alone when disabled',()=>{
  for(const adaptive of [false,true]) {
    const t=new Transport()
    t.load({...song,duration:2,notes:[.4,.8,1.2].map((startTimeSeconds,i)=>({
      pitchMidi:60+i,startTimeSeconds,durationSeconds:.12,amplitude:.6
    }))})
    t.adaptive=adaptive
    t.setCoach(true)
    t.play(1000)
    t.press('key',60,.75,1400)
    t.release('key')
    t.tick(3100)
    assert.equal(t.speed,adaptive?.95:1)
    t.dispose()
  }
})

test('a low residual doubling the bass leaves the solo without deleting the full score or a real leap',()=>{
  const line=Array.from({length:30},(_,i)=>({lead:true,hand:'Right',pitchMidi:i===7||i===20?41:62+i%4,
    startTimeSeconds:i*.4,durationSeconds:.37,amplitude:.7}))
  const low={...line[7],pitchMidi:40,hand:'Left',lead:false}
  const notes=[...line,low].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const grouped=voices(notes,.4)
  assert.ok(grouped.Bass.includes(line[7]))
  assert.ok(grouped.Melody.includes(line[20]))
  assert.equal(new Set(Object.values(grouped).flat()).size,notes.length)
})
