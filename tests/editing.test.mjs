import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanTitle,demos,editNote,nextSamePitch} from '../src/music.ts'
import {arrangement,defaults,lessons} from '../src/arrange.ts'

const note=(pitchMidi,startTimeSeconds,durationSeconds=.5)=>({pitchMidi,startTimeSeconds,durationSeconds,amplitude:.6})
const song=()=>{
  const notes=[note(60,0),note(60,.6),note(64,.6)]
  return {title:'x',artist:'x',kind:'Audio',duration:2,beat:.5,peaks:[],notes,instruments:notes,detected:notes}
}

test('a correction reaches every saved view and leaves the original untouched',()=>{
  const before=song()
  const gone=editNote(before,before.notes[0],'delete')
  for(const view of ['notes','instruments','detected']) assert.equal(gone[view].length,2)
  assert.equal(before.notes.length,3)
  assert.equal(editNote(before,before.notes[2],'up').notes[2].pitchMidi,65)
  assert.equal(editNote(before,before.notes[2],'down').detected[2].pitchMidi,63)
})

test('merge bridges to the next same-pitch note only',()=>{
  const before=song()
  const merged=editNote(before,before.notes[0],'merge')
  assert.equal(merged.notes.length,2)
  assert.equal(merged.notes[0].durationSeconds,1.1)
  assert.equal(nextSamePitch(before.notes,before.notes[2]),undefined)
  assert.equal(editNote(before,before.notes[2],'merge'),undefined)
})

test('every bar in the editing view matches a stored note',()=>{
  for(const source of [...demos,...lessons]) {
    const shown=arrangement(source,'Original','Both',true,defaults).notes
    for(const n of shown) assert.ok(source.notes.some(s=>s.pitchMidi===n.pitchMidi &&
      Math.abs(s.startTimeSeconds-n.startTimeSeconds)<.001),source.title)
  }
})

test('export titles drop file naming noise',()=>{
  assert.equal(cleanTitle('River_Flows_In_You_128KBPS'),'River Flows In You')
  assert.equal(cleanTitle('Nocturne (320kbps) - MP3'),'Nocturne')
  assert.equal(cleanTitle('song_name.wav'.replace('.wav','_WAV')),'song name')
  assert.equal(cleanTitle('Waves of 1999'),'Waves of 1999')
  assert.equal(cleanTitle('夜曲_320k'),'夜曲')
  assert.equal(cleanTitle('MP3'),'Untitled')
})
