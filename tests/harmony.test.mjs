import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chordName,chordsOf} from '../src/harmony.ts'
import {stabilizeChords} from '../src/transcription.ts'
const chord=keys=>keys.map(pitchMidi=>({pitchMidi,amplitude:.67,startTimeSeconds:0,durationSeconds:1}))
test('major, minor, suspended, altered, inverted and extended templates need observed pitches',()=>{
  for(const [name,keys] of [['C/E',[40,48,55]],['Cm',[48,51,55]],['Cdim',[48,51,54]],['Caug',[48,52,56]],
    ['Csus4',[48,53,55]],['Csus2',[48,50,55]],['Cmaj7',[48,52,55,59]],['Cm7',[48,51,55,58]],
    ['C9',[48,52,55,58,62]],['C13',[48,52,55,58,62,69]]]) {
    assert.equal(chordName(chordsOf(chord(keys),.5)[0]),name)
  }
  assert.deepEqual(chordsOf(chord([40,48]),.6),[])
  assert.deepEqual(chordsOf([...chord([40,48]),{...chord([55])[0],lead:true}],.6),[])
})
test('vibrato within a key stays continuous while four separately struck notes survive',()=>{
  const notes=Array.from({length:4},(_,i)=>({...chord([72])[0],startTimeSeconds:.1+i*.12,durationSeconds:.12,confidence:.82}))
  const pcm=repeated=>Float32Array.from({length:22050},(_,i)=>{
    const t=i/22050
    return .24*Math.sin(2*Math.PI*523.25*t+1.6*Math.sin(t*34))*(repeated?Math.exp(-18*((t+.02)%.12)):1)
  })
  assert.equal(stabilizeChords(notes,pcm(false)).length,1)
  assert.equal(stabilizeChords(notes,pcm(true)).length,4)
})
