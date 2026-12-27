import { clamp, endOf } from './music.ts'
import type { Note } from './music.ts'

// Both inputs are decoded on the same 22.05 kHz timebase. Subtract before
// normalizing so centered bass and piano cancel along with the stereo bed.
const rate = 22050/4
const hop = 55
const step = hop/rate
const width = 248
export function isolateVoice(original:AudioBuffer, bed:AudioBuffer) {
  const length = Math.min(original.length,bed.length)
  const x = new Float32Array(Math.floor(length/4))
  const l = original.getChannelData(0), r = original.numberOfChannels>1 ? original.getChannelData(1) : l
  const a = bed.getChannelData(0), b = bed.numberOfChannels>1 ? bed.getChannelData(1) : a
  let last=0, hp=0
  for(let i=0;i<x.length;i++){
    let sum=0
    for(let j=4*i;j<4*i+4;j++) sum+=l[j]+r[j]-a[j]-b[j]
    const now=sum/8
    hp=now-last+.945*hp
    last=now
    x[i]=hp
  }
  return x
}

interface Frame { pitch:number, clarity:number, rms:number }
const median=(v:number[])=>v.sort((a,b)=>a-b)[v.length>>1]

// Normalized square difference, with sub-sample interpolation. Prefer the
// first convincing peak, not the louder octave of a harmonically rich vowel.
function track(x:Float32Array) {
  const frames:Frame[]=[]
  const curve=new Float32Array(73)
  for(let start=0;start+width<=x.length;start+=hop){
    let total=0
    for(let j=start;j<start+width;j++) total+=x[j]*x[j]
    const frame={pitch:0,clarity:0,rms:Math.sqrt(total/width)}
    frames.push(frame)
    if(frame.rms<.0016) continue
    let left=total,right=total,best=0
    for(let lag=1;lag<curve.length;lag++){
      left-=x[start+width-lag]**2
      right-=x[start+lag-1]**2
      let dot=0
      for(let k=start;k<start+width-lag;k++) dot+=x[k]*x[k+lag]
      curve[lag]=2*dot/(left+right+1e-12)
      if(lag>=6 && curve[lag-1]>curve[lag-2] && curve[lag-1]>=curve[lag])
        best=Math.max(best,curve[lag-1])
    }
    for(let lag=5;lag<curve.length-1;lag++){
      const a=curve[lag-1],b=curve[lag],c=curve[lag+1]
      if(b<a || b<=c || b<Math.max(.66,.90*best)) continue
      const period=lag+.5*(a-c)/(a-2*b+c)
      const pitch=69+12*Math.log2(rate/period/440)
      if(pitch<39 || pitch>84) continue
      frame.pitch=pitch
      frame.clarity=b
      break
    }
  }
  return frames
}

export function extractLead(x:Float32Array) {
  const frames=track(x)
  const levels=frames.filter(f=>f.pitch).map(f=>f.rms).sort((a,b)=>a-b)
  if(!levels.length) return []
  const strong=levels[Math.floor(.9*levels.length)]
  const floor=Math.max(.0025,strong*.055)
  const voiced=frames.map(f=>f.rms>=floor ? f.pitch : 0)
  // Short gaps or isolated tracking errors within a vowel are not new keys.
  const smooth=voiced.map((v,i)=>{
    const window=voiced.slice(Math.max(0,i-2),i+3).filter(Boolean)
    return window.length>=3 ? median(window) : v
  })
  const line:Note[]=[]
  const center=(i:number)=>(i*hop+width/2)/rate
  const emit=(first:number,stop:number)=>{
    const part=frames.slice(first,stop).filter(f=>f.pitch && f.rms>=floor)
    if(part.length<6) return
    const pitch=median(part.map(f=>f.pitch))
    const stable=part.filter(f=>Math.abs(f.pitch-pitch)<.62)
    if(stable.length<5 || stable.length<part.length*.52) return
    const confidence=stable.reduce((a,f)=>a+f.clarity,0)/stable.length
    const level=Math.sqrt(stable.reduce((a,f)=>a+f.rms**2,0)/stable.length)
    if(confidence<.72 || (part.length<10 && (confidence<.78 || level<floor*1.5))) return
    const start=Math.max(0,center(first)-.012)
    const end=Math.min(x.length/rate,center(stop)-.01)
    const pitchMidi=Math.round(pitch)
    const previous=line.at(-1)
    if(previous && endOf(previous)>start) previous.durationSeconds=start-previous.startTimeSeconds
    line.push({pitchMidi,startTimeSeconds:start,durationSeconds:end-start,
      amplitude:clamp(.61+.27*Math.sqrt(level/strong),.66,.9),
      confidence,hand:'Right',lead:true})
  }
  let start=-1,root=0
  for(let i=0;i<smooth.length;i++){
    const p=smooth[i]
    if(!p){
      if(start>=0) emit(start,i)
      start=-1
      continue
    }
    if(start<0){start=i; root=p;continue}
    const window=smooth.slice(i,i+5).filter(Boolean)
    const next=window.length ? median(window) : p
    const moved=Math.abs(next-root)>.73 && Math.abs(p-root)>.54 &&
      Math.round(next)!==Math.round(root) && window.length>=4
    const dip=frames[i].rms
    // A repeated syllable on one pitch can have a new attack without a
    // pitch transition. Require a valley on both sides to ignore vibrato.
    const repeat=(i-start)*step>.12 && i+6<frames.length &&
      dip<=frames[i-1].rms && dip<frames[i+1].rms &&
      dip<.38*Math.min(frames[i-5].rms,frames[i+5].rms)
    if(moved||repeat){
      emit(start,i)
      start=i
      root=next
    } else if(Math.abs(p-root)<1) root+=.13*(p-root)
  }
  if(start>=0) emit(start,frames.length)
  // Avoid turning a few isolated consonants or separator noise into a solo.
  return line.length>=3 && line.some(n=>n.durationSeconds>=.14) ? line : []
}

// A shared pitch needs only one hammer. Preserve real accompaniment attacks
// and their original timing, while making coincident lead tones audible.
export function addLead(bed:Note[],line:Note[]) {
  const all=[...bed,...line].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
  const last=new Map<number,Note>(), result:Note[]=[]
  for(const n of all) {
    const prev=last.get(n.pitchMidi)
    if(prev && (prev.lead||n.lead) && prev.lead!==n.lead &&
      n.startTimeSeconds-prev.startTimeSeconds<=.065){
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.amplitude=Math.max(prev.amplitude,n.amplitude)
      prev.lead=true
      prev.hand='Right'
      continue
    }
    if(prev && endOf(prev)>n.startTimeSeconds) prev.durationSeconds=n.startTimeSeconds-prev.startTimeSeconds
    const copy={...n}
    result.push(copy)
    last.set(copy.pitchMidi,copy)
  }
  return result
}
