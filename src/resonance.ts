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
  if(n.startTimeSeconds-parent.startTimeSeconds>.19 && endOf(parent)-endOf(n)>.19 &&
     carriedPartial(x,parent,n,h) && (mix===x || carriedPartial(mix,parent,n,h)))return true
  if(h===5 && sharedFifth(x,parent,n) && (mix===x || sharedFifth(mix,parent,n)))return true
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

// A close neighbour can distort the fundamental's phase. A common
// third and fifth partial still disclose the same tuning and envelope.
// Unlike octaves, a tempered major third two octaves up should drift
// measurably against that fifth partial. Preserve unresolved cases.
function sharedFifth(x:Signal,lower:Note,upper:Note){
  const base=hz(lower.pitchMidi)
  const start=Math.max(lower.startTimeSeconds,upper.startTimeSeconds)
  const stop=Math.min(endOf(lower),endOf(upper))
  const mid=(start+stop)/2
  const nyquist=x instanceof Int16Array?5512.5:11025
  if(base*10.3>=nyquist || stop-start<.228)return false
  const guide=probe(x,3*base,.105)
  const drift=wrap(guide(mid+.01).phase-guide(mid-.01).phase)/(2*Math.PI*.02*3)
  if(Math.abs(drift)>base*.025)return false
  const f=base+drift
  const third=probe(x,3*f,.095),fifth=probe(x,5*f,.095)
  const root=probe(x,f,clamp(28/f,.095,.21))
  const octave=probe(x,10*f,.065)
  const next=15*f<nyquist ? probe(x,15*f,.065) : undefined
  const head=fifth(mid)
  if(head.share<.001 || head.amp<1e-6 || root(mid).amp<2.3*head.amp ||
     fifth(lower.startTimeSeconds-.052).amp>head.amp*.18 ||
     fifth(endOf(lower)+.068).amp>head.amp*.18)return false
  // Check both sides of a detector fragment, not just its centre.
  const from=Math.max(lower.startTimeSeconds+.095,start-.06)
  const to=Math.min(endOf(lower)-.075,stop+.032)
  const steps=Math.ceil((to-from)/.022)
  let a=third(from),b=fifth(from),phase=0
  const ratio=head.amp/third(mid).amp
  if(ratio<.08 || ratio>1.65)return false
  for(let i=0;i<=steps;i++){
    const t=from+(to-from)*i/steps
    const u=third(t),v=fifth(t)
    phase+=wrap(v.phase-b.phase)-5/3*wrap(u.phase-a.phase)
    if(u.share<.001 || v.share<.00045 || Math.abs(phase)>.33 ||
       Math.abs(v.amp/u.amp-ratio)>ratio*.18 || v.amp>root(t).amp*.49 ||
       octave(t).amp>v.amp*.17 || (next && next(t).amp>v.amp*.17))return false
    a=u;b=v
  }
  return true
}

// A kick can bend the apparent fundamental of an already sounding
// bass. Require two independently resolved partials to run through the
// seam without a new rise, a phase reset, or a short gap in the root.
function bassThrough(x:Signal,f:number,t:number){
  const low=probe(x,f,clamp(4/f,.05,.085))
  const before=low(t-.043),after=low(t+.043)
  if(Math.min(before.share,after.share)<.006 || after.amp>before.amp*1.52)return false
  const floor=Math.min(before.amp,after.amp)
  let last=before
  for(let i=-3;i<=4;i++){
    const row=low(t+i*.011)
    if(row.amp<floor*.57 || Math.abs(wrap(row.phase-last.phase))>.37)return false
    last=row
  }
  for(const h of [2,3]){
    const sample=probe(x,h*f,clamp(10/(h*f),.058,.118))
    const first=sample(t-.052)
    if(first.amp<floor*.105 || first.amp>before.amp*2.5)return false
    let previous=first
    for(let i=-3;i<=5;i++){
      const r=sample(t+i*.013)
      if(r.share<.001 || r.amp<first.amp*.44 || r.amp>first.amp*1.28 ||
         r.amp>previous.amp*1.145 || Math.abs(wrap(r.phase-previous.phase))>.185)return false
      previous=r
    }
  }
  return true
}

export function heldBass(x:Float32Array,mix:Signal,left:Note,right:Note){
  const p=right.pitchMidi,t=right.startTimeSeconds
  if(left.lead || right.lead || p<27 || p>=48 || left.durationSeconds<.105 ||
     right.durationSeconds<.11 || Math.abs(t-endOf(left))>.03)return false
  const f=hz(p)
  return bassThrough(x,f,t) && (x===mix || bassThrough(mix,f,t))
}

// A brief detection inside a much longer tone may have unrelated
// energy in its own harmonics. Look for changes at either edge and
// require the upper frequency to follow the measured lower string.
function carriedPartial(x:Signal,parent:Note,n:Note,h:number){
  const f=hz(parent.pitchMidi),start=n.startTimeSeconds-.112
  const stop=endOf(n)+.112
  const sr=x instanceof Int16Array?11025:22050
  if(f*h*3>=sr*.48 || f*h<180)return false
  const root=probe(x,f,.17),top=probe(x,h*f,.09)
  const second=probe(x,2*h*f,.067),third=probe(x,3*h*f,.067)
  const first=top(start)
  if(first.share<.0006 || first.amp<1e-6 || first.amp>root(start).amp*.47)return false
  let a=root(start),b=first,drift=0
  const count=Math.ceil((stop-start)/.016)
  const slope=wrap(top(start+(stop-start)/count).phase-first.phase)
  let prev=Math.max(second(start).amp,third(start).amp)
  for(let i=1;i<=count;i++){
    const t=start+(stop-start)*i/count
    const u=root(t),v=top(t)
    const step=wrap(v.phase-b.phase)
    drift+=step-h*wrap(u.phase-a.phase)
    if(u.share<.012 || v.share<.00035 || v.amp>u.amp*.5 ||
       Math.abs(drift)>1.35 || Math.abs(step-slope)>.065 ||
       v.amp<first.amp*.6 || v.amp>b.amp*1.042 || v.amp<b.amp*.93)return false
    const high=Math.max(second(t).amp,third(t).amp)
    if(high>first.amp*.13 && high>prev+first.amp*.065)return false
    prev=high
    a=u;b=v
  }
  return Math.abs(drift)<.27
}
