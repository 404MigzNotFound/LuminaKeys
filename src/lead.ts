import { centered } from './evidence.ts'
import { clamp, endOf } from './music.ts'
import type { Note, Interpretation } from './music.ts'
import { pianoLine, type VocalTone } from './pianoLine.ts'

// Both inputs are decoded on the same 22.05 kHz timebase. Subtract before
// normalizing so centered bass and piano cancel along with the stereo bed.
const rate = 22050/4
const hop = 55
const step = hop/rate
const width = 248
export function residual(original:AudioBuffer, bed:AudioBuffer) {
  if ((original.sampleRate && original.sampleRate!==rate*4) || (bed.sampleRate && bed.sampleRate!==rate*4))
    throw new Error('Vocal analysis requires both tracks at 22050 Hz.')
  const l = original.getChannelData(0), r = original.numberOfChannels>1 ? original.getChannelData(1) : l
  const a = bed.getChannelData(0), b = bed.numberOfChannels>1 ? bed.getChannelData(1) : a
  return centered(l,r,a,b)
}

// A box average aliases cymbals down into the vocal register. Filter around
// the input timestamp so the FIR introduces no delay relative to the bed.
export function downsampleVoice(input:Float32Array) {
  const radius=32, cutoff=1950/(rate*4)
  const kernel=Float64Array.from({length:radius+1},(_,k)=>k===0 ? 2*cutoff :
    Math.sin(2*Math.PI*cutoff*k)/(Math.PI*k)*(.5+.5*Math.cos(Math.PI*k/radius)))
  const norm=2*kernel.reduce((a,b)=>a+b,0)-kernel[0]
  const x=new Float32Array(Math.floor(input.length/4))
  let last=0, hp=0
  for(let i=0;i<x.length;i++){
    const j=i*4
    let sum=input[j]*kernel[0]
    for(let k=1;k<=radius;k++) sum+=kernel[k]*((input[j-k]??0)+(input[j+k]??0))
    const now=sum/norm
    hp=now-last+.945*hp
    last=now
    x[i]=hp
  }
  return x
}

export function isolateVoice(original:AudioBuffer, bed:AudioBuffer) {
  return downsampleVoice(residual(original,bed))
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
      // Fractional periods otherwise make a high, bright vowel look less
      // reliable than its subharmonic at a near-integer lag.
      const clarity=clamp(b-.125*(a-c)**2/(a-2*b+c),0,1)
      if (!frame.pitch && b>=.63 && clarity>=.88*best) {
        frame.pitch=pitch
        frame.clarity=b
      } else if (frame.alternates.length<4) frame.alternates.push({pitch,clarity})
    }
  }
  return frames
}

// Fractional semitones live on a circle. Give each distinct key one
// vote so a single long bent vowel cannot retune the whole performance.
function tuningOf(frames:Frame[],floor:number) {
  const groups=new Map<number,number[]>()
  for(let i=2;i<frames.length-2;i++){
    const f=frames[i]
    if(!f.pitch || f.clarity<.9 || f.rms<2*floor ||
       Math.max(Math.abs(f.pitch-frames[i-2].pitch),Math.abs(f.pitch-frames[i+2].pitch))>.11) continue
    const key=Math.round(f.pitch)
    if(!groups.has(key)) groups.set(key,[])
    groups.get(key)!.push(f.pitch-key)
  }
  let a=0,b=0,count=0
  for(const values of groups.values()) {
    if(values.length<9) continue
    const angle=2*Math.PI*median(values)
    a+=Math.cos(angle)
    b+=Math.sin(angle)
    count++
  }
  const delta=Math.atan2(b,a)/(2*Math.PI)
  return count>=4 && Math.hypot(a,b)>.83*count && Math.abs(delta)>.12 && Math.abs(delta)<.45 ? delta : 0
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

// Several simultaneous voices can have a common period an octave or two
// below any audible fundamental. Check the actual energy of outliers before
// choosing another octave. A real low note with a clear fundamental wins.
function resolveRegister(notes:Note[],x:Float32Array,frames:Frame[],tuning:number) {
  const middle=median(notes.map(n=>n.pitchMidi))
  for(const [index,n] of notes.entries()) {
    const first=Math.max(0,Math.round(n.startTimeSeconds/step))
    const last=Math.min(frames.length,Math.round(endOf(n)/step))
    const raw=median(frames.slice(first,last).map(f=>f.pitch).filter(Boolean))
    const candidate=Math.round(raw || n.pitchMidi)
    const distance=Math.abs(candidate-middle)
    if(distance<9 && Math.abs(n.pitchMidi-middle)<9) continue
    const samples=Math.min(Math.round(.108*rate),Math.floor(n.durationSeconds*rate))
    const from=Math.max(0,Math.round((n.startTimeSeconds+n.durationSeconds*.5)*rate-samples/2))
    const energy=(pitch:number)=>{
      let best=0
      for(const bend of [-.35,0,.35]) {
        const hz=440*2**((pitch+tuning+bend-69)/12)
        let a=0,b=0,power=0
        const factor=2*Math.cos(2*Math.PI*hz/rate)
        for(let i=0;i<samples;i++) {
          const sample=x[from+i]*(.5-.5*Math.cos(2*Math.PI*i/samples))
          const v=sample+factor*a-b
          power+=sample*sample
          b=a
          a=v
        }
        best=Math.max(best,(a*a+b*b-factor*a*b)*3/(samples*power+1e-12))
      }
      return best
    }
    const measured=energy(n.pitchMidi)
    if(measured>.085 && distance<12) continue
    let score=Math.max(.04,measured*1.8), choice=n.pitchMidi
    for(const octaves of [1,2]) {
      const p=candidate+12*octaves*Math.sign(middle-candidate)
      const d=Math.abs(p-middle)
      if(d>8 || d>=distance-3 || p<39 || p>84) continue
      const weight=energy(p)/(1+.12*d)
      if(weight>score){score=weight;choice=p}
    }
    // Doubled voices can share a spurious long period (a low common
    // subharmonic). Require an audible fundamental and an independent
    // harmonic near the surrounding phrase before changing pitch class.
    if(choice<middle-10 && measured<.018) {
      const neighbors=[notes[index-1],notes[index+1]].filter(m=>m &&
        Math.abs(m.startTimeSeconds-n.startTimeSeconds)<1 && Math.abs(m.pitchMidi-middle)<9)
      if(neighbors.length) {
        const target=neighbors.reduce((a,m)=>a+m.pitchMidi,0)/neighbors.length
        let support=.085
        for(let p=Math.max(39,middle-6);p<=Math.min(84,middle+6);p++) {
          const fundamental=energy(p)
          if(fundamental<.036 || Math.abs(target-p)>6) continue
          const harmonic=Math.max(energy(p+12),energy(p+19.02))
          if(harmonic<.026) continue
          const rank=Math.sqrt(fundamental*harmonic)/(1+.15*Math.abs(target-p))
          if(rank>support){ choice=p;support=rank }
        }
      }
    }
    n.pitchMidi=choice
  }
}

// A continuous glide can briefly pass through a key without a new syllable.
// Require close timing on both sides, a semitone step and a short excursion.
// Deliberate repeats with an energy valley and detached notes stay separate.
function settleSlides(notes:VocalTone[]) {
  const result:VocalTone[]=[]
  for(let i=0;i<notes.length;i++) {
    const n=notes[i],left=result.at(-1),right=notes[i+1]
    if(left && right && n.durationSeconds<.115 && (n.onsetDip??1)>.34 && (right.onsetDip??1)>.34 &&
       n.startTimeSeconds-endOf(left)<.022 && right.startTimeSeconds-endOf(n)<.022) {
      const a=n.pitchMidi-left.pitchMidi,b=right.pitchMidi-n.pitchMidi
      if(Math.abs(a)===1 && (Math.sign(a)===Math.sign(b) || b===-a)){
        left.durationSeconds=endOf(n)-left.startTimeSeconds
        if(b===-a) {
          left.durationSeconds=endOf(right)-left.startTimeSeconds
          i++
        }
        continue
      }
    }
    result.push(n)
  }
  return result
}

// Multiple voices may share no reliable autocorrelation peak. Search only
// bounded holes in established singing for consecutive short windows with
// both an audible fundamental and a matching upper partial. Silence and
// single resonances have no path through this second pass.
function harmonicGaps(line:VocalTone[],x:Float32Array,floor:number,strong:number,tuning:number) {
  if(line.length<12) return line
  const middle=median(line.map(n=>n.pitchMidi))
  const found:VocalTone[]=[]
  const width=440, step=110
  const window=new Float32Array(width)
  for(let k=1;k<line.length;k++) {
    const a=line[k-1],b=line[k],start=endOf(a),span=b.startTimeSeconds-start
    if(span<.18 || span>1.35 || Math.min(Math.abs(a.pitchMidi-middle),Math.abs(b.pitchMidi-middle))>7) continue
    let current=0,first=0,count=0,power=0
    function emit() {
      if(!current || count<4 || (Math.abs(current-middle)>7 && count<7)) return
      const from=first/rate,until=Math.min(b.startTimeSeconds,(first+(count-1)*step+width)/rate)
      if((current===a.pitchMidi && from-start<.07) || (current===b.pitchMidi && b.startTimeSeconds-until<.07)) return
      const strength=power/count/strong
      const at=Math.max(from,endOf(found.at(-1)??a))
      if(until-at>=.115) found.push({pitchMidi:current,startTimeSeconds:at,durationSeconds:until-at,
        strength,center:current,amplitude:clamp(.56+.23*Math.sqrt(strength),.61,.78),
        confidence:.48,lead:true,hand:'Right'})
    }
    for(let pos=Math.ceil(start*rate);pos+width<b.startTimeSeconds*rate;pos+=step) {
      let total=0
      for(let i=0;i<width;i++){
        window[i]=x[pos+i]*(.5-.5*Math.cos(2*Math.PI*i/width))
        total+=window[i]**2
      }
      const rms=Math.sqrt(total/width/.375)
      const energy=(p:number)=>{
        const w=2*Math.PI*440*2**((p+tuning-69)/12)/rate
        const coeff=2*Math.cos(w)
        let u=0,v=0
        for(const value of window) {
          const old=u
          u=value+coeff*u-v
          v=old
        }
        return (u*u+v*v-coeff*u*v)*3/(width*total+1e-9)
      }
      let pitch=0,best=.075
      if(rms>Math.max(floor*2,strong*.17)) {
        // A doubled passage can bias the global register downward.
        // Just outside its range follow the local phrase, but demand
        // a longer, clearer fundamental and a matching overtone.
        for(let p=Math.max(42,middle-12);p<=Math.min(79,middle+12);p++) {
          const outside=Math.abs(p-middle)>7
          if(outside && Math.min(Math.abs(p-a.pitchMidi),Math.abs(p-b.pitchMidi))>4)continue
          const base=energy(p)
          if(base<(outside?.16:.028)) continue
          const partial=Math.max(energy(p+12),energy(p+19.02))
          if(partial<(outside?.09:.034)) continue
          const score=Math.sqrt(base*partial)/(1+.04*Math.abs(p-middle))
          if(score>best) {pitch=p;best=score}
        }
      }
      if(pitch!==current){ emit();current=pitch;first=pos;count=0;power=0 }
      count++
      power+=rms
    }
    emit()
  }
  return [...line,...found].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
}

// A frame can see a vowel before its attack. Find the last real closure
// before the stable body. Never move a connected slide onto a fixed grid.
export function vocalAttack(x:Float32Array,at:number,until:number) {
  if(until-at<.075) return at
  const block=Math.round(.006*rate)
  const start=Math.round(at*rate)
  const power=(i:number)=>{
    let sum=0
    for(let k=Math.max(0,i);k<Math.min(i+block,x.length);k++) sum+=x[k]*x[k]
    return sum
  }
  let best=0,target=at
  for(let i=start-2*block;i<=start+7*block;i+=Math.round(block/2)) {
    if(i<block) continue
    const before=power(i-block)
    const after=Math.min(power(i+block),power(i+2*block))
    if(after>1e-6 && before<.12*after && power(i)>.025*after && after-before*5>best) {
      best=after-before*5
      target=i/rate
    }
  }
  return target
}

export function extractLead(x:Float32Array) {
  const frames=track(x)
  const levels=frames.filter(f=>f.pitch).map(f=>f.rms).sort((a,b)=>a-b)
  if(!levels.length) return []
  const strong=levels[Math.floor(.9*levels.length)]
  const floor=Math.max(.0025,strong*.065)
  const tuning=tuningOf(frames,floor)
  if(tuning) for(const frame of frames) {
    if(frame.pitch) frame.pitch-=tuning
    for(const peak of frame.alternates) peak.pitch-=tuning
  }
  const path=follow(frames,floor)
  const line:VocalTone[]=[]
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
    // The middle of a vowel is a better guide to its intended note than
    // consonants or the tail of a bend. Measure articulation separately.
    const values=stable.map(f=>f.pitch).filter(p=>Math.abs(p-pitchMidi)<1.3)
    const trim=Math.floor(values.length*.16)
    const body=values.slice(trim,values.length-trim)
    const measured=median(body)??pitchMidi
    const spread=body.length ? body[Math.floor(body.length*.85)]-body[Math.floor(body.length*.15)] : 1
    let dip=Infinity
    for(let i=Math.max(first-2,0);i<=Math.min(first+2,frames.length-1);i++)
      dip=Math.min(dip,frames[i].rms)
    const edge=Math.min(frames[Math.max(first-5,0)].rms,frames[Math.min(first+5,frames.length-1)].rms)
    const onsetDip=closures.has(first)?0:dip/Math.max(edge,1e-7)
    const start=Math.max(0,center(first)-.014)
    const end=Math.min(x.length/rate,center(stop)-.014)
    line.push({pitchMidi,startTimeSeconds:start,durationSeconds:end-start,
      amplitude:clamp(.61+.27*Math.sqrt(level/strong),.66,.9),
      confidence,hand:'Right',lead:true,center:measured,spread,strength:level/strong,onsetDip})
  }
  // A 45 ms pitch frame can span both vowels. Look inside it for a
  // near-silent 12 ms closure, with stable pitch on both sides. Wide
  // windows alone miss this attack, especially in a quick repeated run.
  const closures=new Set<number>()
  const narrow=(i:number,shift=0)=>{
    const mid=i*hop+width/2+shift
    let power=0
    for(let j=mid-33;j<mid+33;j++) power+=x[j]**2
    return Math.sqrt(power/66)
  }
  let start=-1
  for(let i=0;i<path.length;i++){
    if(start<0) {
      if(path[i]) start=i
      continue
    }
    const dip=frames[i].rms
    // Count a fresh syllable at the same pitch only across an energy valley.
    const eligible=(i-start)*step>.12 && i+6<frames.length
    // A syllable boundary may fall halfway between two pitch hops.
    // Search a 2 ms grid within the hop. Only deep closures with the
    // same periodic center on both sides can shorten the refractory time.
    let closure=false
    if(i-start>=8 && i+6<frames.length && path[i-4]===path[start] && path[i+4]===path[start] &&
       frames[i-4].clarity>.77 && frames[i+4].clarity>.77) {
      const edge=Math.min(narrow(i-4),narrow(i+4))
      if(edge>floor && narrow(i)<edge*.65 && narrow(i)<=narrow(i-1) && narrow(i)<narrow(i+1)) {
        let minimum=narrow(i)
        for(let shift=-33;shift<=33;shift+=11) minimum=Math.min(minimum,narrow(i,shift))
        closure=minimum<edge*.12
      }
    }
    if(closure) closures.add(i)
    const repeat=closure || (eligible && dip<=frames[i-1].rms && dip<frames[i+1].rms &&
      dip<.35*Math.min(frames[i-5].rms,frames[i+5].rms))
    if(path[i]!==path[start] || repeat){
      emit(start,i)
      start=path[i]?i:-1
    }
  }
  if(start>=0) emit(start,path.length)
  const occupied=line.reduce((sum,n)=>sum+n.durationSeconds,0)
  // Sparse speech can be periodic without containing a sustained tune.
  if(line.length<3 || (!line.some(n=>n.durationSeconds>.23) && occupied<.4*x.length/rate)) return []
  if(line.length<8 && occupied<.35*x.length/rate && !line.some(n=>n.durationSeconds>.4)) return []
  // Strong vowel periodicity alone also describes speech. For sparse
  // passages, require multiple steady pitch centers before gap recovery.
  const held=line.filter(n=>n.durationSeconds>=.16 && (n.spread??1)<.75 && (n.confidence??0)>.77)
  if(occupied<.42*x.length/rate && held.length<Math.max(2,line.length*.15)) return []
  // Once there is clear evidence of singing, revisit gaps in the accepted
  // line. Require a stable sequence of voiced frames and nearby real notes.
  // This recovers quieter syllables without turning speech into a song.
  const recovered:VocalTone[]=[]
  for(let j=1;j<line.length;j++){
    const a=line[j-1],b=line[j]
    const gap=b.startTimeSeconds-endOf(a)
    if(gap<.125 || gap>1.35) continue
    let left=Math.max(0,Math.round((endOf(a)-center(0)+.014)/step))
    const right=Math.min(path.length,Math.round((b.startTimeSeconds-center(0)+.014)/step))
    while(left<right) {
      const p=path[left]
      let stop=left+1
      while(stop<right && path[stop]===p) stop++
      if(p && stop-left>=9 && Math.min(Math.abs(p-a.pitchMidi),Math.abs(p-b.pitchMidi))<=5) {
        const voiced=frames.slice(left,stop).filter(f=>f.rms>=floor && Math.abs(f.pitch-p)<.55)
        const confidence=voiced.reduce((s,f)=>s+f.clarity,0)/Math.max(1,voiced.length)
        const strength=voiced.reduce((s,f)=>s+f.rms,0)/(Math.max(1,voiced.length)*strong)
        if(voiced.length>=.7*(stop-left) && confidence>.66 && strength>.09){
          const at=center(left)-.014
          recovered.push({pitchMidi:p,startTimeSeconds:at,durationSeconds:(stop-left)*step,
            hand:'Right',lead:true,confidence,amplitude:.69,center:median(voiced.map(f=>f.pitch)),strength})
        }
      }
      left=stop
    }
  }
  line.push(...recovered)
  line.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  resolveRegister(line,x,frames,tuning)
  for(const n of line) if(Math.abs((n.center??n.pitchMidi)-n.pitchMidi)>1.4) n.center=n.pitchMidi
  const phrases=settleSlides(harmonicGaps(line,x,floor,strong,tuning))
  for(const [i,n] of phrases.entries()) {
    const prior=phrases[i-1]
    const end=endOf(n)
    const at=vocalAttack(x,n.startTimeSeconds,end)
    if(Math.abs(at-n.startTimeSeconds)<.003 || (prior && at<endOf(prior))) continue
    if(at-n.startTimeSeconds>.007) n.onsetDip=0
    n.startTimeSeconds=at
    n.durationSeconds=end-at
    n.reason='Corrected · measured vocal attack'
  }
  return phrases
}

// A shared pitch needs only one hammer. Preserve real accompaniment attacks
// and their original timing, while making coincident lead tones audible.
export function addLead(bed:Note[],line:Note[]) {
  const absorbed=new Set<Note>()
  const merged:Note[]=[]
  let first=0
  for(const sung of line) {
    const at=sung.startTimeSeconds
    while(first<bed.length && bed[first].startTimeSeconds<at-.115) first++
    let unison:Note|undefined, distance=Infinity
    for(let j=first;j<bed.length && bed[j].startTimeSeconds<=at+.115;j++){
      const n=bed[j]
      if(absorbed.has(n)) continue
      const delta=Math.abs(n.startTimeSeconds-at)
      const overlap=Math.min(endOf(n),endOf(sung))-Math.max(n.startTimeSeconds,at)
      if(n.pitchMidi===sung.pitchMidi && delta<distance &&
         (delta<=.065 || overlap>=.04)){
        unison=n
        distance=delta
      }
      // A separator can leak the same syllable into the bed just
      // before the singer. Preserve confident and separately struck keys.
      if(n.pitchMidi===sung.pitchMidi && n.startTimeSeconds<at && overlap>-.018 &&
          n.durationSeconds<.115 && (n.confidence??1)<.52 && (sung.confidence??0)>.8 &&
          n.amplitude<.6*sung.amplitude) absorbed.add(n)
      // Only suppress a short, uncertain adjacent trace embedded in a
      // clearer vocal onset. A sustained semitone can be a real chord.
      if(Math.abs(n.pitchMidi-sung.pitchMidi)===1 && delta<.045 &&
         n.durationSeconds<.115 && overlap>.7*n.durationSeconds &&
         (n.confidence??1)<.5 && (sung.confidence??0)>.84 && n.amplitude<.6*sung.amplitude)
        absorbed.add(n)
    }
    const note={...sung,lead:true,hand:'Right' as const}
    if(unison) {
      absorbed.add(unison)
      // Keep the lead on its syllable instead of pulling it up to 115 ms
      // early when the bed was already sounding.
      note.startTimeSeconds=distance<.04 ? Math.min(at,unison.startTimeSeconds) : at
      note.durationSeconds=Math.max(endOf(sung),endOf(unison))-note.startTimeSeconds
      note.amplitude=Math.max(sung.amplitude,unison.amplitude)
    }
    merged.push(note)
  }
  // Match only once across sources. Repeated syllables and deliberate
  // backing re-attacks remain independent even after a unison.
  const all=bed.filter(n=>!absorbed.has(n)).map(n=>({...n})).concat(merged)
  all.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
  const last=new Map<number,Note>()
  for(const n of all) {
    const prev=last.get(n.pitchMidi)
    if(prev && endOf(prev)>n.startTimeSeconds) prev.durationSeconds=n.startTimeSeconds-prev.startTimeSeconds
    last.set(n.pitchMidi,n)
  }
  return all.filter(n=>n.durationSeconds>0)
}

// A separator may assign part of a bass chord to the vocal stem. Keep its
// real low key in the accompaniment when multiple registers confirm it.
// Learn the range from this performance rather than assuming a singer type.
export function scoreParts(instruments:Note[],tracked:Note[],mode:Interpretation='Natural') {
  const bed=instruments.slice()
  const retained:Note[]=[]
  if(tracked.length<12 || !bed.length) {
    const vocalLine=pianoLine(bed,tracked,mode)
    return {accompaniment:bed,vocalLine,notes:addLead(bed,vocalLine)}
  }
  const range=tracked.map(n=>n.pitchMidi).sort((a,b)=>a-b)
  const low=range[Math.floor(.05*range.length)], high=range[Math.floor(.95*range.length)]
  const middle=range[range.length>>1]
  let cursor=0
  const bass=new Map<number,number>()
  for(const note of tracked) {
    const m=note.pitchMidi, at=note.startTimeSeconds
    if(note.durationSeconds<.25 && at-(bass.get(m-12)??-Infinity)<.35) continue
    if(m>=low-2 && m<=high+2){retained.push(note);continue}
    while(cursor<instruments.length && instruments[cursor].startTimeSeconds<at-.13) cursor++
    const octaves=new Set<number>()
    for(let j=cursor;j<instruments.length && instruments[j].startTimeSeconds<=at+.13;j++){
      const d=instruments[j].pitchMidi-m
      if(d%12===0) octaves.add(d)
    }
    if(m<low-2 && m<=middle-12 && octaves.has(12) && (octaves.has(24)||octaves.has(0))){
      if(!octaves.has(0)) {
        const n={...note,hand:'Left' as const,amplitude:Math.min(.7,note.amplitude)}
        delete n.lead
        bed.push(n)
      }
      bass.set(m,at)
      continue
    }
    // Short upper partials of the same onset do not belong in the solo.
    if(note.durationSeconds<.25 && ((m>=middle+10 && octaves.has(-12)) ||
      (m<low-3 && octaves.has(-12) && octaves.has(0)))) continue
    retained.push(note)
  }
  bed.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
  const vocalLine=pianoLine(bed,retained,mode)
  return {accompaniment:bed,vocalLine,notes:addLead(bed,vocalLine)}
}
