import {clamp,endOf,lowerBound,type Note} from './music.ts'
import {hann} from './window.ts'

// A longer window separates neighboring chord tones. Probe phase with
// the same absolute origin even when a window crosses a file boundary.
const rate=22050
const freq=(key:number)=>440*2**((key-69)/12)
const wrap=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle))
export function probe(x:Float32Array|Int16Array,f:number,width:number) {
  const rate=x instanceof Int16Array?11025:22050
  const size=2*Math.round(width*rate/2),taper=hann(size)
  const omega=2*Math.PI*f/rate,c=2*Math.cos(omega)
  const sin=Math.sin(omega)
  return (at:number)=>{
    const pos=Math.round(at*rate)-size/2
    let a=0,b=0,energy=0
    const stop=Math.min(size,x.length-pos)
    for(let i=Math.max(0,-pos);i<stop;i++){
      const v=x[pos+i]*taper[i]
      const next=c*a-b+v
      energy+=v*v
      b=a;a=next
    }
    const power=Math.max(0,a*a+b*b-c*a*b)
    return {amp:Math.sqrt(power)/size,share:3*power/(energy*size+1e-15),
      phase:wrap(Math.atan2(b*sin,a-b*c*.5)-omega*(pos+stop-1))}
  }
}

type Probe=ReturnType<ReturnType<typeof probe>>

// Check the fastest changes separately. A short rest or a new attack
// can disappear inside the long window even at the same phase.
function articulated(x:Float32Array,f:number,t:number){
  const at=probe(x,f,clamp(11/f,.04,.083))
  const left=at(t-.042),right=at(t+.042)
  const low=Math.min(left.amp,right.amp)
  if(right.amp>left.amp*1.85 || low<1e-7)return true
  for(let j=-3;j<=3;j++)if(at(t+j*.01).amp<low*.63)return true
  return false
}

function throughGap(a:Probe[],pitch:number){
  // Fit a common tuning offset using the median phase velocity. Test
  // the accumulated error too, so vibrato cannot mask a phase reset.
  const slopes:number[]=[]
  let level=a[0].amp
  for(let i=0;i<a.length;i++){
    const r=a[i]
    if(r.share<.00025 || r.amp<1e-6 || r.amp>level*2.05 || r.amp<a[0].amp*.085)return false
    level=Math.min(level,r.amp)
    if(i)slopes.push(wrap(r.phase-a[i-1].phase))
  }
  const center=slopes.slice().sort((a,b)=>a-b)[slopes.length>>1]
  if(Math.abs(center)>2*Math.PI*freq(pitch)*.032*.04)return false
  let drift=0
  for(const v of slopes){
    if(Math.abs(v-center)>.66)return false
    drift+=v-center
    if(Math.abs(drift)>.92)return false
  }
  return true
}

export function sameSustain(x:Float32Array,left:Note,right:Note){
  const t=right.startTimeSeconds,p=right.pitchMidi
  if(left.lead || right.lead || p<43 || p>80 || t-endOf(left)>1.15 ||
     left.durationSeconds<.13 || t-left.startTimeSeconds<.14 || (right.confidence??1)>.84)return false
  const f=freq(p),width=clamp(22/f,.096,.19)
  const at=probe(x,f,width)
  const rows:Probe[]=[]
  for(let i=Math.max(3,Math.ceil((t-endOf(left)+.085)/.04));i>=-1;i--)rows.push(at(t-i*.04))
  if(!throughGap(rows,p) || articulated(x,f,t)) return false
  const early=rows.at(-3)!,late=rows.at(-1)!
  return late.amp<1.58*early.amp
}

// A masked inner voice sometimes first appears in the detector halfway
// through an existing chord. Walk back only to a measured group onset.
// Require a quiet lead-in and continuous narrow-band support all the
// way to the prediction, with no new hammer at the predicted time.
export function chordEntrance(x:Float32Array,n:Note,notes:Pick<Note,'startTimeSeconds'|'pitchMidi'>[],earliest:number){
  const p=n.pitchMidi,t=n.startTimeSeconds
  if(n.lead || p<45 || p>66 || (n.confidence??1)>.78 || t<.14)return t
  const f=freq(p),width=clamp(20/f,.115,.18)
  const at=probe(x,f,width)
  const current=at(t+.03),prior=at(t-.08)
  if(current.share<.003 || prior.share<.003 || current.amp>prior.amp*1.65 || articulated(x,f,t))return t
  for(let i=lowerBound(notes,Math.max(earliest,t-1.55));i+1<notes.length;i++){
    const start=notes[i].startTimeSeconds
    if(t-start<.135)break
    if(notes[i+1].startTimeSeconds-start>.045 || notes[i+1].pitchMidi===notes[i].pitchMidi)continue
    const head=at(start+.09)
    if(at(start+.034).amp<head.amp*.36 || head.share<.014 || head.amp<current.amp*.54 || at(start-width*.52).amp>head.amp*.15)continue
    const rows:Probe[]=[]
    for(let j=start+.08;j<=t+.04;j+=.04)rows.push(at(j))
    if(rows.length>=3 && throughGap(rows,p))return start
  }
  return t
}

// Follow an inner voice that fell below the detector threshold. Require
// a resolved release, not just energy in the same frequency bin. Stop
// searching at the first reversal, loss of phase, or same-key attack.
export function sustainedEnd(x:Float32Array,n:Note,next:number){
  const end=endOf(n),p=n.pitchMidi
  if(n.lead || p<43 || p>66 || n.durationSeconds<.12 || next-end<.085)return end
  const f=freq(p),width=clamp(24/f,.115,.21),at=probe(x,f,width)
  const first=at(end-.065)
  if(first.share<.003 || first.amp<1e-5)return end
  let last=at(end-.03),drift=wrap(last.phase-first.phase)
  if(Math.abs(drift)>2*Math.PI*f*.032*.035 || last.amp>first.amp*1.45)return end
  const stop=Math.min(next,x.length/rate,end+1.65)
  for(let t=end+.005;t<stop;t+=.035){
    const row=at(t)
    if(row.amp<last.amp*.76){
      const after=at(t+.07)
      if(t>end+.055 && after.amp<last.amp*.23 && at(t+.105).amp<last.amp*.24){
        const offset=clamp(row.amp/last.amp-.5,-.5,.5)*width*.58
        return Math.min(stop,t+offset)
      }
      break
    }
    const step=wrap(row.phase-last.phase)
    if(row.share<.00055 || row.amp<first.amp*.08 || row.amp>last.amp*1.32 ||
       Math.abs(wrap(step-drift))>.38)break
    drift+=wrap(step-drift)*.15
    last=row
  }
  return end
}

// A slowly swelling key can have several rejected onset fragments
// before the first usable sustain. A second entry point is a chord
// where the detector only acquired the key well into the held sound.
// Neither candidate can move a note without a measured rise and a
// continuous phase trajectory through the reported attack.
export function attackPrefix(x:Float32Array,n:Note,hint:number,earliest:number){
  const p=n.pitchMidi,t=n.startTimeSeconds
  if(n.lead || p<52 || p>80 || t-hint<.05 || t-hint>.85 || n.durationSeconds<.1)return
  const f=freq(p),width=clamp(16/f,.055,.084)
  const band=probe(x,f,width)
  const begin=band(hint+.043),body=band(t+.025)
  if(begin.share<.018 || body.share<.015 || begin.amp<body.amp*.56 ||
     begin.amp>body.amp*1.65 || band(hint-.065).amp>begin.amp*.15)return
  const overtone=probe(x,2*f,.064)
  if(overtone(hint+.048).amp<begin.amp*.09 || overtone(t+.023).amp<body.amp*.08)return
  const start=hint+.041
  const steps=Math.ceil((t+.035-start)/.014)
  const hop=(t+.035-start)/steps
  let prev=band(start),angle=0
  const phase=[0]
  for(let i=1;i<=steps;i++){
    const row=band(start+i*hop)
    if(row.share<.008 || row.amp<prev.amp*.78 || row.amp>prev.amp*1.46 ||
        row.amp<begin.amp*.56)return
    angle+=wrap(row.phase-prev.phase)
    phase.push(angle)
    prev=row
  }
  if(Math.abs(angle)>2*Math.PI*f*.024*hop*steps ||
     phase.some((v,i)=>Math.abs(v-i*angle/steps)>.24))return
  const quick=probe(x,f,clamp(15/f,.061,.079))
  const peak=quick(hint+.047).amp
  for(let k=-15;k<=11;k++){
    const at=hint+k*.004
    if(at<earliest || t-at<.045)continue
    if(quick(at).amp>=.21*peak && quick(at-.022).amp<.095*peak &&
       quick(at+.04).amp>.67*peak && quick(at+.055).amp>.69*peak)return at
  }
}

// A slow attack can cross the detector threshold at a different point
// on every bow stroke. Follow the fundamental back to a quiet interval,
// then require a second, narrower band to rise with it. Work in seconds
// so a change in subdivision or tempo has no bearing on this test.
export function gradualAttack(x:Float32Array,n:Note,previous?:Note){
  const at=n.startTimeSeconds,f=freq(n.pitchMidi)
  if(n.lead || n.continuationOf!==undefined || f<170 || n.durationSeconds<.07 || at<.1)return
  const tone=probe(x,f,Math.min(.07,16/f))
  const v=Array.from({length:18},(_,i)=>tone(at+.01*(i-10)))
  const peak=Math.max(...v.slice(10).map(r=>r.amp))
  if(v[10].amp<peak*.21 || v[10].share<.02 || v[12].amp<peak*.58)return
  let low=9
  while(low>=2 && v[low].amp>=peak*.185)low--
  if(low<2 || low>8 || v[low-1].amp>peak*.18 || v[low-2].amp>peak*.19)return
  const start=at+(low-10)*.01
  if(previous && start<previous.startTimeSeconds+.074)return
  let climb=0
  for(let i=low+1;i<15;i++){
    const a=v[i-1],b=v[i]
    if(i>=13 && b.amp<a.amp*.88)break
    if(i>low+1 && (b.amp<a.amp*.88 || Math.abs(wrap(b.phase-a.phase))>f*.0018))return
    if(b.amp-a.amp>peak*.215)return
    if(b.amp-a.amp>peak*.047)climb++
  }
  if(climb<5)return
  const harmonic=probe(x,2*f,Math.min(.05,16/f)),high=harmonic(at+.021)
  if(high.amp<peak*.065 || high.share<.0008 || harmonic(start-.01).amp>high.amp*.5 ||
     harmonic(at).amp<high.amp*.18)return
  return start
}
