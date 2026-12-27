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

interface Peak { pitch:number, clarity:number }
interface Frame extends Peak { rms:number, alternates:Peak[] }
const median=(v:number[])=>v.sort((a,b)=>a-b)[v.length>>1]

// Normalized square difference, with sub-sample interpolation. Prefer the
// first convincing peak, not the louder octave of a harmonically rich vowel.
function track(x:Float32Array) {
  const frames:Frame[]=[]
  const curve=new Float32Array(73)
  for(let start=0;start+width<=x.length;start+=hop){
    let total=0
    for(let j=start;j<start+width;j++) total+=x[j]*x[j]
    const frame:Frame={pitch:0,clarity:0,rms:Math.sqrt(total/width),alternates:[]}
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
      if(b<a || b<=c || b<.52) continue
      const period=lag+.5*(a-c)/(a-2*b+c)
      const pitch=69+12*Math.log2(rate/period/440)
      if(pitch<39 || pitch>84) continue
      if (!frame.pitch && b>=Math.max(.63,.88*best)) {
        frame.pitch=pitch
        frame.clarity=b
      } else if (frame.alternates.length<4) frame.alternates.push({pitch,clarity:b})
    }
  }
  return frames
}

// Decode a pitch trajectory over the entire phrase. A new key must explain
// several consecutive frames better than a held note. This keeps vibrato
// and brief octave errors from turning into a run of unrelated attacks.
function follow(frames:Frame[],floor:number) {
  const path=new Uint8Array(frames.length)
  const low=39, high=84, count=high+1
  const pitches=frames.filter(f=>f.clarity>=.8 && f.rms>floor*2).map(f=>f.pitch)
  const middle=median(pitches) || 60
  const back=new Uint8Array(frames.length*count)
  let prev=new Float64Array(count), current=new Float64Array(count)
  let begin=-1, last=-1, best=low
  function commit() {
    let p=best
    for(let i=last;i>=begin;i--) {
      path[i]=p
      p=back[i*count+p]
    }
    begin=-1
    prev.fill(0)
  }
  for(let i=0;i<frames.length;i++) {
    const f=frames[i]
    if(!f.pitch || f.rms<floor) {
      if(begin>=0 && i-last>4) commit()
      continue
    }
    if(begin<0) {begin=i;last=i-1}
    const gap=i-last
    const discount=gap>=3 ? .5 : 1
    const change=4.6
    let winner=low
    for(let p=low;p<=high;p++) {
      let cost=prev[p],parent=p
      if(cost>prev[best]+change*discount){
        for(let q=low;q<=high;q++){
          if(prev[q]>=cost) continue
          const jump=Math.abs(q-p)
          const candidate=prev[q]+discount*(change+.29*jump+.52*Math.max(0,jump-7))
          if(candidate<cost){cost=candidate;parent=q}
        }
      }
      // Octave confusions are frequent in breathy or doubled vocals.
      // Alternate periodicity peaks provide a second source of evidence.
      const delta=Math.abs(p-f.pitch)
      let penalty=Math.min(3.5,delta*delta,.85+(delta-12)**2)
      for(const alt of f.alternates) {
        const d=p-alt.pitch
        penalty=Math.min(penalty,d*d+.34+Math.max(0,f.clarity-alt.clarity)*4)
      }
      const distance=Math.max(0,Math.abs(p-middle)-7)
      current[p]=cost+penalty*(.55+.45*f.clarity)+Math.min(.75,distance*.105)
      back[i*count+p]=parent
      if(current[p]<current[winner]) winner=p
    }
    best=winner
    for(let k=last+1;k<i;k++) {
      // A gap remains part of the preceding tone until the next voiced frame.
      for(let p=low;p<=high;p++) back[k*count+p]=p
    }
    last=i
    const old=prev
    prev=current
    current=old
  }
  if(begin>=0) commit()
  return path
}

export function extractLead(x:Float32Array) {
  const frames=track(x)
  const levels=frames.filter(f=>f.pitch).map(f=>f.rms).sort((a,b)=>a-b)
  if(!levels.length) return []
  const strong=levels[Math.floor(.9*levels.length)]
  const floor=Math.max(.0025,strong*.065)
  const path=follow(frames,floor)
  const line:Note[]=[]
  const center=(i:number)=>(i*hop+width/2)/rate
  const emit=(first:number,stop:number)=>{
    const pitchMidi=path[first]
    const part=frames.slice(first,stop).filter(f=>f.pitch && f.rms>=floor)
    const stable=part.filter(f=>Math.abs(f.pitch-pitchMidi)<.9 ||
      Math.abs(Math.abs(f.pitch-pitchMidi)-12)<.75 ||
      f.alternates.some(a=>Math.abs(a.pitch-pitchMidi)<.68))
    if(part.length<6 || stable.length<5 || stable.length<part.length*.43) return
    const confidence=stable.reduce((a,f)=>a+f.clarity,0)/stable.length
    const level=Math.sqrt(stable.reduce((a,f)=>a+f.rms**2,0)/stable.length)
    if(confidence<.7 || (part.length<10 && (confidence<.76 || level<floor*1.5))) return
    const start=Math.max(0,center(first)-.014)
    const end=Math.min(x.length/rate,center(stop)-.014)
    line.push({pitchMidi,startTimeSeconds:start,durationSeconds:end-start,
      amplitude:clamp(.61+.27*Math.sqrt(level/strong),.66,.9),
      confidence,hand:'Right',lead:true})
  }
  let start=-1
  for(let i=0;i<path.length;i++){
    if(start<0) {
      if(path[i]) start=i
      continue
    }
    const dip=frames[i].rms
    // Count a fresh syllable at the same pitch only across an energy valley.
    const repeat=(i-start)*step>.12 && i+6<frames.length &&
      dip<=frames[i-1].rms && dip<frames[i+1].rms &&
      dip<.35*Math.min(frames[i-5].rms,frames[i+5].rms)
    if(path[i]!==path[start] || repeat){
      emit(start,i)
      start=path[i]?i:-1
    }
  }
  if(start>=0) emit(start,path.length)
  const occupied=line.reduce((sum,n)=>sum+n.durationSeconds,0)
  // Sparse speech can be periodic without containing a sustained tune.
  if(line.length<3 || (!line.some(n=>n.durationSeconds>.23) && occupied<.4*x.length/rate)) return []
  return line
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
