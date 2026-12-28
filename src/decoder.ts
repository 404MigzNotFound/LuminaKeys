import type { Detection } from './transcription.ts'

// Basic Pitch's two piano heads. Keep the model values intact for candidate
// confidence. Only the residual energy can change, and only by going to zero.
const keys=88
export function decodeHeads(frames:Float32Array[],onsets:Float32Array[],mixed:boolean) {
  const threshold=mixed?.32:.28, onset=mixed?.46:.41, minimum=mixed?5:4
  const last=frames.length-1
  const energy=new Float32Array(frames.length*keys)
  const rise=new Float64Array(energy.length)
  let maxRise=0,maxOnset=0
  for(let t=0;t<=last;t++){
    const row=t*keys
    energy.set(frames[t],row)
    for(let k=0;k<keys;k++){
      maxOnset=Math.max(maxOnset,onsets[t][k])
      if(t>=2){
        const d=frames[t][k]-Math.max(frames[t-1][k],frames[t-2][k])
        if(d>0){rise[row+k]=d;maxRise=Math.max(maxRise,d)}
      }
    }
  }
  const events:Detection[]=[]
  function emit(k:number,a:number,b:number){
    if(b-a<=minimum)return
    let sum=0
    for(let t=a;t<b;t++)sum+=frames[t][k]
    events.push({pitchMidi:21+k,startFrame:a,durationFrames:b-a,amplitude:sum/(b-a)})
  }
  function erase(t:number,k:number){
    const pos=t*keys+k
    if(k)energy[pos-1]=0
    energy[pos]=0
    if(k+1<keys)energy[pos+1]=0
  }
  // Walk a key until six consecutive weak frames. During residual search
  // even a discarded short fragment consumes its surrounding bins.
  function walk(t:number,k:number,dir:number,consume:boolean){
    let weak=0
    while((dir>0 ? t<last : t>0) && weak<6){
      weak=energy[t*keys+k]<threshold ? weak+1 : 0
      if(consume)erase(t,k)
      t+=dir
    }
    return t-dir*weak
  }
  // The reference decoder has no inferred peaks on a flat head.
  const strength=(t:number,k:number)=>maxRise ? Math.max(onsets[t][k],maxOnset*rise[t*keys+k]/maxRise) : 0
  // Latest first, so a later attack can terminate an earlier sustain.
  for(let t=last-1;t>=0;t--)for(let k=keys-1;k>=0;k--){
    const v=strength(t,k)
    if(!(v>onset) || v<=strength(t+1,k) || (t && v<=strength(t-1,k)))continue
    const end=walk(t+1,k,1,false)
    if(end-t<=minimum)continue
    for(let j=t;j<end;j++)erase(j,k)
    emit(k,t,end)
  }
  // Rank just the surviving bins once, instead of scanning the whole
  // spectrogram for every maximum. Match the upstream tie order.
  const residual:number[]=[]
  for(let i=0;i<energy.length;i++)if(energy[i]>threshold)residual.push(i)
  residual.sort((a,b)=>energy[b]-energy[a] || (!a || !b ? a-b :
    Math.floor(a/keys)-Math.floor(b/keys) || b-a))
  for(const pos of residual){
    if(!energy[pos])continue
    const t=Math.floor(pos/keys),k=pos%keys
    energy[pos]=0
    const end=walk(t+1,k,1,true)-1
    emit(k,walk(t-1,k,-1,true)+1,end)
  }
  return events
}
