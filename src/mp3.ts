import { Mp3Encoder } from '@breezystack/lamejs'

export async function encodeMp3(left:Float32Array, right:Float32Array, rate:number, signal?:AbortSignal) {
  const encoder = new Mp3Encoder(2,rate,192), parts:BlobPart[] = []
  const pcm = (x:Float32Array, at:number) => Int16Array.from(x.subarray(at,at+1152),
    v=>Math.round(Math.max(-1,Math.min(1,v))*32767))
  const add = (x:Uint8Array) => { if(x.length) parts.push(new Uint8Array(x)) }
  for(let at=0,i=0; at<left.length; at+=1152,i++) {
    add(encoder.encodeBuffer(pcm(left,at),pcm(right,at)))
    // Yield so progress and Cancel stay responsive.
    if(i%200===199) { await new Promise(r=>setTimeout(r)); signal?.throwIfAborted() }
  }
  add(encoder.flush())
  return new Blob(parts,{type:'audio/mpeg'})
}
