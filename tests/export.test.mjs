import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeMp3 } from '../src/mp3.ts'

test('a stereo take encodes to an MP3 of about the same length', async()=>{
  const rate=44100
  const tone=hz=>Float32Array.from({length:rate},(_,i)=>.5*Math.sin(2*Math.PI*hz*i/rate))
  const blob=await encodeMp3(tone(440),tone(660),rate)
  assert.equal(blob.type,'audio/mpeg')
  const bytes=new Uint8Array(await blob.arrayBuffer())
  assert.equal(bytes[0],0xff)
  assert.ok(Math.abs(bytes.length*8/192000-1)<.1,String(bytes.length))
})
