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
