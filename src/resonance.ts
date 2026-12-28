import {probe} from './continuity.ts'
import {clamp, endOf, type Note} from './music.ts'

type Signal=Float32Array|Int16Array
const hz=(p:number)=>440*2**((p-69)/12)
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))

// A weak upper pitch can be a lower string's partial even when the
// detector only reports the middle of its decay. Measure phase relative
// to the *measured* parent, so a detuned instrument needn't be at A440.
function follows(x:Signal,lower:Note,upper:Note,h:number){
  const nominal=hz(lower.pitchMidi)
  const start=Math.max(lower.startTimeSeconds,upper.startTimeSeconds)
  const stop=Math.min(endOf(lower),endOf(upper))
  // The accumulated tuning offset at the fifth partial can exceed
  // the width of a narrow analysis bin. Recenter both probes together.
  const width=clamp(32/nominal,.115,.2)
  const middle=(start+stop)/2,near=probe(x,nominal,width)
  const left=near(middle-.018),right=near(middle+.018)
  if(Math.min(left.share,right.share)<.025)return false
  const drift=wrap(right.phase-left.phase)/(2*Math.PI*.036)
  if(Math.abs(drift)>.026*nominal)return false
  const f=nominal+drift
  const parent=probe(x,f,width)
  const partial=probe(x,f*h,clamp(30/(f*h),.078,.14))
  const nyquist=x instanceof Int16Array ? 5512.5 : 11025
  if(f*h*2>=nyquist)return false
  const upperOctave=probe(x,2*f*h,.068)
  const odd=3*f*h<nyquist ? probe(x,3*f*h,.068) : undefined
  const head=start+width*.5
  const span=stop-head-.059
  if(span<.083)return false
  const first=partial(head)
  if(first.share<.0006 || partial(lower.startTimeSeconds-.052).amp>first.amp*.22 ||
     partial(endOf(lower)+.065).amp>first.amp*.21)return false
  let phase=0,ratio=0
  const count=Math.ceil(span/.04)
  for(let i=0;i<=count;i++){
    const t=head+i*span/count
    const a=parent(t),b=partial(t)
    const scale=b.amp/a.amp
    if(a.share<.025 || b.share<.00045 || scale>.42 || scale<.035 ||
       upperOctave(t).amp>b.amp*.18 || (odd && odd(t).amp>b.amp*.16))return false
    const angle=wrap(b.phase-h*a.phase)
    if(i===0){phase=angle;ratio=scale}
    else if(Math.abs(wrap(angle-phase))>.35 || Math.abs(scale-ratio)>.16*ratio)return false
  }
  // An entrance or cutoff inside the parent is an independent gesture.
  for(const edge of [start-.055,stop+.055]){
    if(edge<lower.startTimeSeconds+.065 || edge>endOf(lower)-.065)continue
    const a=parent(edge),b=partial(edge)
    if(a.share<.015 || Math.abs(b.amp/a.amp-ratio)>.24*ratio ||
       Math.abs(wrap(b.phase-h*a.phase-phase))>.4)return false
  }
  return true
}

export function embeddedPartial(x:Float32Array,mix:Signal,n:Note,parent:Note){
  const delta=n.pitchMidi-parent.pitchMidi
  if(n.lead || parent.lead || (n.confidence??1)>.72 || (parent.confidence??0)<.55 ||
     n.durationSeconds<.24 || n.durationSeconds>3 || parent.durationSeconds<.28 ||
     parent.startTimeSeconds>n.startTimeSeconds+.08 || endOf(n)>endOf(parent)+.06)return false
  const h=Math.round(2**(delta/12))
  if(h<2 || h>5 || Math.abs(delta-12*Math.log2(h))>.2)return false
  // An exact octave or twelfth starting together is ambiguous. Keep
  // those for the full attack/release test in the main verifier.
  if(h!==5 && n.startTimeSeconds-parent.startTimeSeconds<.12)return false
  return follows(x,parent,n,h) && (mix===x || follows(mix,parent,n,h))
}

// A continuous note under a moving chord can be split into three or
// more short detections. Check phase velocity across the whole seam,
// plus a shorter probe for a detached repeat hiding in a long window.
function continuous(x:Signal,f:number,at:number){
  const band=probe(x,f,clamp(52/f,.136,.25))
  const quick=probe(x,f,clamp(18/f,.048,.095))
  const hop=.018
  const first=band(at-.09)
  if(first.share<.005 || first.amp<1e-6)return false
  // Estimate tuning across the whole interval. One adjacent pair is
  // vulnerable to beating between two close notes in the same chord.
  const phase=[0]
  let previous=first
  for(let j=1;j<=10;j++){
    const t=at-.09+j*hop
    const r=band(t)
    if(r.share<.002 || r.amp>first.amp*1.30 || r.amp<first.amp*.61)return false
    phase.push(phase[j-1]+wrap(r.phase-previous.phase))
    previous=r
    if(j>=3 && j<=7){
      const near=quick(t)
      if(near.amp<first.amp*.46 || near.amp>first.amp*1.86)return false
    }
  }
  const slope=phase[10]/10
  if(Math.abs(slope)>.026*2*Math.PI*hop*f || phase.some((v,i)=>Math.abs(v-i*slope)>.19))return false
  return true
}

export function uninterrupted(x:Float32Array,mix:Signal,left:Note,right:Note){
  const at=right.startTimeSeconds
  if(left.lead || right.lead || right.pitchMidi<43 || right.pitchMidi>82 ||
     left.durationSeconds<.16 || Math.abs(at-endOf(left))>.06 ||
     (right.confidence??1)>.79)return false
  const f=hz(right.pitchMidi)
  return continuous(x,f,at) && (mix===x || continuous(mix,f,at))
}

// A loud neighbouring bass can start a detector window before the
// actual key arrives. Only shorten that silent prefix after finding a
// sustained fundamental at a separate, corroborated ensemble entrance.
function bassEntrance(x:Signal,f:number,t:number,at:number){
  const slow=probe(x,f,clamp(16/f,.145,.225))
  const peak=slow(at+.125)
  if(peak.share<.08 || slow(t).amp>peak.amp*.09 || slow(at-.08).amp>peak.amp*.16 ||
     slow(at-.045).amp>peak.amp*.23 || slow(at+.04).amp<peak.amp*.32)return false
  const slope=wrap(slow(at+.165).phase-slow(at+.105).phase)
  if(Math.abs(slope)>.026*2*Math.PI*f*.06)return false
  for(const u of [.085,.14,.18]){
    const s=slow(at+u)
    if(s.share<.045 || s.amp<peak.amp*.63 ||
       Math.abs(wrap(s.phase-peak.phase-slope*(u-.125)/.06))>.19)return false
  }
  const fast=probe(x,f,clamp(7/f,.062,.1))
  return fast(at-.026).amp<peak.amp*.24 && fast(at+.07).amp>peak.amp*.6
}

export function delayedBass(x:Float32Array,mix:Signal,n:Note,other:Note){
  const t=n.startTimeSeconds,at=other.startTimeSeconds
  if(n.lead || n.pitchMidi<31 || n.pitchMidi>=48 || at-t<.115 || at-t>.255 ||
     endOf(n)-at<.235 || other.pitchMidi-n.pitchMidi<12 ||
     (other.confidence??0)<.65 || other.durationSeconds<.13)return false
  const f=hz(n.pitchMidi)
  return bassEntrance(x,f,t,at) && (mix===x || bassEntrance(mix,f,t,at))
}
