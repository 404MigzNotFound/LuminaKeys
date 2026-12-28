import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outputToNotesPoly} from '@spotify/basic-pitch'
import {decodeHeads} from '../src/decoder.ts'

test('typed piano decoder preserves attack, residual, tie and boundary semantics',()=>{
  let seed=320
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/2**32)
  for(const mixed of [true,false])for(const length of [1,17,120,284]){
    const matrix=()=>Array.from({length},()=>new Float32Array(88))
    const frames=matrix(),onsets=matrix()
    for(let i=0;i<length/2;i++){
      const at=Math.floor(random()*length), k=i%4 ? Math.floor(random()*88) : i%8 ? 87 : 0
      const end=Math.min(length,at+Math.floor(random()*28))
      onsets[at][k]=random()
      for(let j=at;j<end;j++)frames[j][k]=random()<.3 ? 0 : i%2 ? .75 : random()
    }
    const rows=a=>a.map(r=>Array.from(r))
    const before=rows(frames),strength=rows(onsets)
    const expected=outputToNotesPoly(before,strength,mixed?.46:.41,mixed?.32:.28,mixed?5:4,true,null,null,true,6)
    assert.deepEqual(decodeHeads(frames,onsets,mixed),expected)
    // The verifier still needs both original heads for confidence.
    assert.deepEqual(rows(frames),before)
    assert.deepEqual(rows(onsets),strength)
  }
})
