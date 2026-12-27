import {clamp,endOf,type Note} from './music.ts'

// Local, pitch-selective demodulation. Cache one Hann quadrature pair
// per encountered key, bounded by the piano range and the worker lifetime.
// Phase is relative to the recording, not the beginning of each frame.
const rate=22050, hop=176
const filters=new Map<number,ReturnType<typeof filter>>()
function filter(p:number,short=false) {
  const f=440*2**((p-69)/12), w=2*Math.PI*f/rate
  const half=Math.round(rate*(short?.035:clamp(6/f,.021,.068)))
  const a=new Float32Array(2*half), b=new Float32Array(2*half)
  for(let i=0;i<a.length;i++) {
    const weight=.5-.5*Math.cos(Math.PI*i/half)
    a[i]=Math.cos(w*i)*weight
    b[i]=Math.sin(w*i)*weight
  }
  return {half,a,b,w}
}
function trace(x:Float32Array,p:number,start:number,stop:number,short=false){
  const index=short?-p:p
  let kernel=filters.get(index)
  if(!kernel){kernel=filter(p,short);filters.set(index,kernel)}
  const {half,a,b,w}=kernel
  const rows=[]
  for(let t=Math.round(start*rate);t<=stop*rate;t+=hop){
    let re=0,im=0,power=0
    const offset=t-half
    const count=Math.min(a.length,x.length-offset)
    for(let j=Math.max(0,-offset);j<count;j++){
      const v=x[j+offset]
      re+=v*a[j];im+=v*b[j];power+=v*v
    }
    const c=Math.cos(w*offset),s=Math.sin(w*offset)
    const amp=Math.hypot(re,im)
    rows.push({at:t/rate,amp,phase:Math.atan2(re*s+im*c,re*c-im*s),
      share:amp*amp/(1e-10+power*a.length)})
  }
  return rows
}
const turn=(d:number)=>Math.atan2(Math.sin(d),Math.cos(d))

// A kick bends down through several bass keys. Its demodulated phase
// accelerates as the narrow-band response collapses. A stationary quiet
// fundamental under an octave, or the flat portion of a pluck, vetoes it.
function swept(x:Float32Array,n:Note) {
  const p=n.pitchMidi,at=n.startTimeSeconds
  if(p<34 || p>49 || n.lead || n.durationSeconds>.42 || (n.confidence??1)>.79) return false
  const rows=trace(x,p,at-.016,at+Math.min(.29,n.durationSeconds+.066),true)
  let peak=0
  for(let i=1;i<Math.min(12,rows.length);i++) if(rows[i].amp>rows[peak].amp) peak=i
  const max=rows[peak].amp
  if(!max || peak<2 || peak+9>=rows.length || rows[peak].share<.003) return false
  let stable=0
  for(let j=1;j<rows.length;j++){
    const r=rows[j]
    const step=turn(r.phase-rows[j-1].phase)
    stable=j>peak && r.amp>max*.1 && r.share>.00025 && Math.abs(step)<.16 ? stable+1 : 0
    if(stable>=6) return false
  }
  const first=turn(rows[peak].phase-rows[peak-2].phase)
  const last=turn(rows[peak+5].phase-rows[peak+3].phase)
  return last>.48 && last-first>.49 && rows[peak+7].amp<.32*max &&
    rows[peak+9].amp<.23*max
}

// Estimate the local tuning slope instead of requiring a stationary
// reference pitch. A level valley, phase reset or second swell vetoes
// a merge even when the two inferred keys have identical MIDI numbers.
function bridge(x:Float32Array,left:Note,right:Note) {
  const at=right.startTimeSeconds,p=left.pitchMidi
  if(left.durationSeconds<.16 || right.durationSeconds<.092 || at-endOf(left)>1.15 ||
     at-left.startTimeSeconds<.15 || left.lead || right.lead) return false
  const rows=trace(x,p,Math.min(at,endOf(left))-.078,at+.08)
  const inner=p>=43 && p<=65 && left.durationSeconds>.21
  if(!inner && at-endOf(left)>.4) return false
  let lo=Infinity,hi=0
  const increments=[]
  for(let i=0;i<rows.length;i++){
    const r=rows[i]
    if(r.share<(inner?.00025:.00045) || r.amp<.0001) return false
    lo=Math.min(lo,r.amp)
    hi=Math.max(hi,r.amp)
    if(hi>lo*(inner?5.5:2.45) || r.amp>lo*(inner?1.85:1.36)) return false
    if(i) increments.push(turn(r.phase-rows[i-1].phase))
  }
  const mean=increments.reduce((a,b)=>a+b,0)/increments.length
  const f=440*2**((p-69)/12)
  if(Math.abs(mean)>.034*2*Math.PI*f*hop/rate) return false
  let residual=0
  for(const step of increments){
    residual+=step-mean
    if(Math.abs(step-mean)>(inner?.155:.105) || Math.abs(residual)>(inner?.54:.38)) return false
  }
  return true
}

// A key-up often precedes the model offset, or the network may stop
// tracking a quiet note while another part is sounding. Find a sustained
// drop either side of that estimate. Keep gradual acoustic decays intact.
function release(x:Float32Array,n:Note,next:number) {
  const end=endOf(n),p=n.pitchMidi
  if(n.lead || n.durationSeconds<.135 || p<25 || p>90) return end
  const start=Math.max(n.startTimeSeconds+.024,end-.24)
  const inner=p>=43 && p<66 && n.durationSeconds>.31
  const stop=Math.min(end+(inner?1.55:.38),next+.018,x.length/rate+.066)
  const rows=trace(x,p,start,stop)
  let best=0,answer=end
  for(let i=6;i+5<rows.length;i++){
    const a=rows[i-5],b=rows[i-3],mid=rows[i]
    const before=(a.amp+b.amp)*.5
    if(before<.0001 || a.share<(inner?.00027:.0008) || b.share<(inner?.00027:.0008) ||
      b.amp<a.amp*.62 || b.amp>a.amp*1.38 || mid.amp>before*.73 || mid.amp<before*.24) continue
    const after=Math.max(rows[i+3].amp,rows[i+4].amp,Math.min(rows[i+5].amp,rows[i+2].amp))
    if(after>before*.32 || mid.at>next || mid.at-n.startTimeSeconds<.087) continue
    const slope=(rows[i-2].amp-rows[i+2].amp)/before
    if(slope<.38) continue
    // Never cross an intervening rest, unrelated entrance or a new attack.
    let continuous=true
    for(let j=i-4;j>=0 && rows[j].at>=end-.05;j--){
      if(rows[j].amp<.47*before || rows[j].amp>(inner?8:4.5)*before || rows[j].share<.00023 ||
         Math.abs(turn(rows[j].phase-rows[j+1].phase))>.56) {continuous=false;break}
    }
    if(!continuous) continue
    const score=slope-.55*after/before-Math.min(.24,Math.abs(mid.at-end))*.8-Math.abs(mid.amp/before-.5)
    if(score>best) {
      best=score
      answer=Math.min(next,x.length/rate,mid.at+.006)
    }
  }
  // In dense harmony the next strike may arrive within a single
  // analysis window. A sustained partial losing phase and then falling
  // below the local floor provides a second, independent release cue.
  if(inner && answer===end){
    let stable=0,drift=0
    for(let i=1;i+6<rows.length;i++){
      const a=rows[i-1],b=rows[i]
      const change=turn(b.phase-a.phase)
      if(a.share<.00024 || a.amp<.0001 || b.amp>a.amp*1.35 || b.amp<a.amp*.59 ||
         Math.abs(change)>.45 || (stable>5 && Math.abs(change-drift)>.15)){
        if(stable>14 && b.at>end-.05 && rows.slice(i+2,i+9).some(r=>r.amp<a.amp*.29) &&
           b.amp<a.amp && b.at<next) return Math.min(b.at,x.length/rate)
        if(b.at>=end-.035 && (a.share<.00018 || b.amp<a.amp*.55 || b.amp>a.amp*1.45 || Math.abs(change)>.5)) break
        stable=0
      } else {
        drift=stable?.8*drift+.2*change:change
        stable++
      }
    }
  }
  return answer
}

export function sustain(notes:Note[],x:Float32Array){
  const prior=new Map<number,Note>()
  const out:Note[]=[]
  for(const n of notes){
    if(swept(x,n)) continue
    const last=prior.get(n.pitchMidi)
    if(last && bridge(x,last,n)){
      last.durationSeconds=Math.max(endOf(last),endOf(n))-last.startTimeSeconds
      last.reason='Merged · continuous tuned partial'
      continue
    }
    prior.set(n.pitchMidi,n)
    out.push(n)
  }
  const next=new Map<number,number>()
  for(let i=out.length-1;i>=0;i--){
    const n=out[i]
    const until=release(x,n,next.get(n.pitchMidi)??Infinity)
    if(Math.abs(until-endOf(n))>.006) n.durationSeconds=until-n.startTimeSeconds
    next.set(n.pitchMidi,n.startTimeSeconds)
  }
  return out
}
