// Reuse the taper across keys and channels. Never retain arbitrary
// recording-length windows in the worker.
const tapers=new Map<number,Float64Array>()
export function hann(length:number) {
  const hit=tapers.get(length)
  if(hit)return hit
  const out=new Float64Array(length), step=2*Math.PI/length
  for(let i=0;i<length;i++)out[i]=.5-.5*Math.cos(step*i)
  if(length<=6144){
    if(tapers.size>=48)tapers.delete(tapers.keys().next().value!)
    tapers.set(length,out)
  }
  return out
}
