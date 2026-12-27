import test from 'node:test'
import assert from 'node:assert/strict'
import {mp3Info,decodedRange} from '../src/recording.ts'

function stream(tag,rate=32000){
  const id=24
  const data=Buffer.alloc(id+23040)
  data.write('ID3\x04'); data[9]=id-10
  data.write('TSSE',10);data.write('Lavf61',17)
  const frame=144*128000/rate
  for(let i=id;i<data.length;i+=frame) data.set([255,251,rate===32000?152:148,192],i)
  const pos=id+21
  if(tag) {
    data.write(tag,pos);data.writeUInt32BE(1,pos+4);data.writeUInt32BE((data.length-id)/frame-1,pos+8)
    data.write('LAME3.100',pos+12)
    data.set([36,4,0],pos+33)
  } else data.write('LAME3.100UUUU',pos)
  return data
}
test('Info and Xing distinguish trimmed, padded and unknown decoders at different sample rates',()=>{
  for(const tag of ['Info','Xing']){
    const info=mp3Info(stream(tag))
    for(const rate of [16000,22050,44100]){
      const samples=Math.round(39*1152*rate/32000)
      const trimmed=Math.round((39*1152-1600)*rate/32000)
      assert.deepEqual(decodedRange(info,samples,rate),[Math.round(1105*rate/32000),trimmed])
      assert.deepEqual(decodedRange(info,trimmed,rate),[0,trimmed])
      assert.deepEqual(decodedRange(info,samples-147,rate),[0,samples-147])
    }
  }
})
test('a complete raw LAME stream may lose codec priming only, never the intentional lead-in',()=>{
  for(const rate of [32000,48000]){
    const bytes=stream(null,rate),info=mp3Info(bytes)
    const samples=1152*23040/(144*128000/rate)
    assert.deepEqual(decodedRange(info,samples,rate),[1105,samples-1105])
    assert.deepEqual(decodedRange(info,samples-1105,rate),[0,samples-1105])
    bytes.fill(0,45,60)
    assert.equal(mp3Info(bytes),undefined)
  }
})
test('truncated, ambiguous and malformed headers never imply a timing correction',()=>{
  const data=stream('Info')
  for(let i=0;i<80;i++) assert.equal(mp3Info(data.subarray(0,i)),undefined)
  for(const i of [6,24,26,49,57]){
    const bad=Buffer.from(data)
    bad[i]=i===24?0:255
    assert.equal(mp3Info(bad),undefined)
  }
  assert.deepEqual(decodedRange(undefined,18720,44100),[0,18720])
})

test('a beta encoder suffix retains the same priming and preserves earlier score clocks',()=>{
  const data=stream(null)
  data.write('LAME3.101 (beta 3)UUUU',45)
  assert.equal(mp3Info(data)?.front,1105)
  assert.equal(mp3Info(data,16),undefined)
  data.write('LAME3.101 (test 3)UUUU',45)
  assert.equal(mp3Info(data),undefined)
  data.write('LAME3.100UUUUUU',45)
  assert.equal(mp3Info(data,16)?.front,1105)
  assert.equal(mp3Info(data,14),undefined)
})
