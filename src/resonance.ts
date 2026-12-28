import {probe} from './continuity.ts'
import {clamp, endOf, lowerBound, type Note} from './music.ts'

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
function sharedFifth(x:Signal,lower:Note,upper:Note,mask?:Note){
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
  if(ratio<.08 || ratio>(mask?2:1.65))return false
  // An earlier octave contributes its own fifth harmonic here. It must
  // already be sounding and then disappear while the proposed key and
  // the lower string still ring in phase.
  if(mask && (octave(start-.052).amp<head.amp*.5 ||
      octave(stop-.046).amp>head.amp*.12 || fifth(stop-.046).amp<head.amp*.42))return false
  for(let i=0;i<=steps;i++){
    const t=from+(to-from)*i/steps
    const u=third(t),v=fifth(t)
    phase+=wrap(v.phase-b.phase)-5/3*wrap(u.phase-a.phase)
    if(u.share<.001 || v.share<.00045 || Math.abs(phase)>.33 ||
       Math.abs(v.amp/u.amp-ratio)>ratio*.18 || v.amp>root(t).amp*.49 ||
       (octave(t).amp>v.amp*.17 && (!mask || t>endOf(mask)+.025)) ||
       (next && next(t).amp>v.amp*.17))return false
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

// After the attack transient, test a simultaneous partial
// against the measured tuning of the bass. A drum, a staggered attack,
// independently moving overtones or a different release veto the match.
export function sharesAttack(x:Signal,upper:Note,lower:Note,neighbors:Note[]){
  const h=Math.round(2**((upper.pitchMidi-lower.pitchMidi)/12))
  const start=Math.max(upper.startTimeSeconds,lower.startTimeSeconds)
  const end=Math.min(endOf(upper),endOf(lower))
  if(h<2 || h>5 || Math.abs(upper.pitchMidi-lower.pitchMidi-12*Math.log2(h))>.2 ||
     Math.abs(upper.startTimeSeconds-lower.startTimeSeconds)>.058 || end-start<.31 ||
     endOf(upper)>endOf(lower)+.085 || lower.lead || upper.lead ||
     lower.pitchMidi>60 || (lower.confidence??0)<.56 || (upper.confidence??1)>.84)return false
  const f=hz(lower.pitchMidi),width=clamp(25/f,.13,.255)
  const mid=(start+end)/2,center=probe(x,f,width)
  const drift=wrap(center(mid+.02).phase-center(mid-.02).phase)/(.04*2*Math.PI)
  if(Math.abs(drift)>f*.026 || (f+drift)*h*3>=(x instanceof Int16Array?5512:11025))return false
  const root=probe(x,f+drift,width)
  const partial=probe(x,(f+drift)*h,width)
  const second=probe(x,(f+drift)*h*2,width)
  const third=probe(x,(f+drift)*h*3,width)
  const body=partial(mid),base=root(mid)
  const scale=body.amp/base.amp
  if(base.share<.055 || body.share<.001 || scale<.045 || scale>.52)return false
  const from=start+Math.max(.14,width*.62),to=end-width*.47
  if(to-from<.075)return false
  // At the fifth harmonic the next two partials can be the fifths
  // of the octave and twelfth already ringing in the chord. Require
  // those pitches to outlast this candidate before discounting them.
  const masks=(interval:number)=>h===5 && neighbors.some(n=>
    n.pitchMidi===lower.pitchMidi+interval && n.startTimeSeconds<=from &&
    endOf(n)>end+.12 && (n.confidence??0)>.55)
  const octave=masks(12),twelfth=masks(19)
  const phase=body.phase-h*base.phase
  const count=Math.ceil((to-from)/.036)
  for(let i=0;i<=count;i++){
    const t=from+(to-from)*i/count
    const a=root(t),b=partial(t)
    if(a.share<.02 || b.share<.0006 || Math.abs(b.amp/a.amp-scale)>scale*.14 ||
       Math.abs(wrap(b.phase-h*a.phase-phase))>.24 ||
       (!octave && second(t).amp>b.amp*.16) || (!twelfth && third(t).amp>b.amp*.16))return false
  }
  const edge=probe(x,(f+drift)*h,.1)
  const attack=lower.startTimeSeconds,release=endOf(lower)
  if(edge(attack-.064).amp>body.amp*.16 || edge(release+.09).amp>body.amp*.2)return false
  return root(release+.115).amp<base.amp*.2
}

// Some wound bass strings have a much louder second partial than
// fundamental. Fit the stretch from odd harmonics (unaffected by an
// octave doubling), then verify the even ones against the same string.
// For small inharmonicity, partial frequency / index is linear in index².
function oneString(x:Signal,lower:Note,offset=0){
  const f=hz(lower.pitchMidi),t=lower.startTimeSeconds,d=lower.durationSeconds
  const width=clamp(13/f,.185,.24)
  const start=t+.5*width+.025+offset,stop=t+Math.min(.295+offset,d-.5*width-.022)
  const slope=[0],level=[0]
  if(stop-start<.12)return false
  for(let h=1;h<=7;h++){
    const band=probe(x,h*f,width),a=band(start),b=band(stop)
    // A missing fundamental has no usable phase. Its amplitude still
    // bounds this case. Odd partials 3, 5 and 7 establish the string.
    if(h===1){level.push(a.amp);slope.push(0);continue}
    if(a.share<.00025 || b.share<.00012 || b.amp>a.amp*1.7 || b.amp<a.amp*.21)return false
    const count=Math.ceil((stop-start)/.036)
    let last=a,phase=0
    const path=[]
    for(let j=1;j<=count;j++){
      const row=band(start+(stop-start)*j/count)
      if(row.amp<last.amp*.73 || row.amp>last.amp*1.19)return false
      phase+=wrap(row.phase-last.phase)
      path.push(phase)
      last=row
    }
    if(path.some((v,i)=>Math.abs(v-phase*(i+1)/count)>.31))return false
    slope.push(phase/(2*Math.PI*h*(stop-start)))
    level.push(a.amp)
  }
  if(level[1]>.2*level[2] || level[4]>.52*level[2] || level[6]>.22*level[2] ||
     level[3]<.1*level[2] || level[5]<.07*level[2] || level[7]<.04*level[2])return false
  const stretch=(slope[7]-slope[3])/40
  if(stretch<.0004 || stretch>.014 || Math.abs(slope[3])>.025*f)return false
  for(const h of [2,4,5,6])
    if(Math.abs(slope[h]-slope[3]-(h*h-9)*stretch)>.12)return false
  // Both ends must agree. Do not collapse an octave entering or
  // continuing on its own, even if most of the sustain is shared.
  const top=probe(x,2*f,.13)
  const center=top(t+.13)
  let prior=center
  if(prior.amp<level[2]*.45)return false
  for(let at=t+.165;at<t+d-.055;at+=.035){
    const sample=top(at)
    // A second string can enter after the fit and beat against a
    // louder partial without making an obvious amplitude valley.
    const expected=(at-t-.13)*4*Math.PI*slope[2]
    if(sample.amp>level[2]*.25 &&
       Math.abs(wrap(sample.phase-center.phase-expected))>.34)return false
    if(sample.amp>prior.amp*1.35 && sample.amp>level[2]*.18)return false
    if(sample.amp>level[2]*.2 && Math.abs(wrap(sample.phase-prior.phase))>.56)return false
    prior=sample
  }
  return top(t-.069).amp<.1*level[2] && top(t+d+.095).amp<.12*level[2]
}

export function bassOvertone(x:Signal,upper:Note,lower:Note){
  return !upper.lead && !lower.lead && lower.pitchMidi<45 && lower.pitchMidi>=25 &&
    upper.pitchMidi===lower.pitchMidi+12 && Math.abs(upper.startTimeSeconds-lower.startTimeSeconds)<.058 &&
    lower.durationSeconds>.4 && lower.durationSeconds<2.5 &&
    Math.abs(endOf(upper)-endOf(lower))<.145 &&
    // A pluck or a beating neighbour may contaminate the first fit.
    // Move the fit only. The attack and release checks stay in place.
    [0,.06,.12,.18].some(offset=>{
      const start=Math.min(upper.startTimeSeconds,lower.startTimeSeconds)
      return oneString(x,{...lower,startTimeSeconds:start,durationSeconds:Math.max(endOf(lower),endOf(upper))-start},offset)
    })
}

// A quiet fifth partial can outlast several other chord changes.
// Estimate tuning from the upper signal itself, then require the root
// to follow it through both boundaries. Use narrow, recentered probes
// to separate a near miss in the tenth or fifteenth harmonic.
export function heldFifth(x:Float32Array,lower:Note,upper:Note,rivals:Note[]){
  if(lower.lead || upper.lead || upper.pitchMidi-lower.pitchMidi!==28 ||
     (lower.confidence??0)<.55 || (upper.confidence??1)>.72 || upper.durationSeconds<.24)return false
  if(Math.abs(lower.startTimeSeconds-upper.startTimeSeconds)<.08 &&
     Math.abs(endOf(lower)-endOf(upper))<.08){
    const mask=rivals.find(k=>k.pitchMidi===lower.pitchMidi+12 && (k.confidence??0)>.55 &&
      k.startTimeSeconds<upper.startTimeSeconds-.02 && endOf(k)>upper.startTimeSeconds+.06 &&
      endOf(k)<Math.min(endOf(lower),endOf(upper))-.1)
    if(mask && sharedFifth(x,lower,upper,mask))return true
  }
  const start=upper.startTimeSeconds-.115,stop=endOf(upper)+.115
  if(start<lower.startTimeSeconds+.095 || stop>endOf(lower)-.095)return false
  const base=hz(lower.pitchMidi)
  if(base*15>10500)return false
  const fine=probe(x,5*base,.082)
  const drift=wrap(fine(start+.017).phase-fine(start-.017).phase)/(.034*2*Math.PI*5)
  if(Math.abs(drift)>base*.025)return false
  const f=base+drift,root=probe(x,f,.184),band=probe(x,5*f,.104)
  const octave=probe(x,10*f,.148),third=probe(x,15*f,.148)
  const a=root(start),b=band(start),ratio=b.amp/a.amp
  if(a.share<.02 || b.share<.0008 || ratio<.04 || ratio>.38)return false
  const count=Math.ceil((stop-start)/.018)
  // The upper key's third partial can be the fifth of a sounding
  // twelfth. Only discount it when we can see the competing key and
  // measure sustained phase drift away from the proposed upper key.
  const other=rivals.find(n=>n.pitchMidi===lower.pitchMidi+19 &&
    n.startTimeSeconds<stop && endOf(n)>start && (n.confidence??0)>.55)
  let prev=b,prior=third(start),strong=0,apart=0
  for(let i=1;i<=count;i++){
    const t=start+(stop-start)*i/count
    const u=root(t),v=band(t)
    if(u.share<.012 || v.share<.00045 || Math.abs(v.amp/u.amp-ratio)>ratio*.12 ||
       Math.abs(wrap(v.phase-b.phase-5*(u.phase-a.phase)))>.3 ||
       Math.abs(wrap(v.phase-prev.phase))>.067 || v.amp>prev.amp*1.05 || v.amp<prev.amp*.92 ||
       octave(t).amp>v.amp*.14)return false
    const high=third(t)
    if(high.amp>v.amp*.14){
      if(!other || t<other.startTimeSeconds-.075 || t>endOf(other)+.075)return false
      strong++
      if(prior.amp>prev.amp*.14 && Math.abs(wrap(high.phase-prior.phase-3*(v.phase-prev.phase)))>.16)apart++
    }
    prior=high
    prev=v
  }
  return strong===0 || (strong>=6 && apart>strong*.7)
}

// A sustained key two octaves above a bass note can mask the usual
// upper-partial veto. Follow the low note and its octave on both sides
// of the reported fragment. Only discount a competing band if it is
// already ringing or is independently accounted for by a longer key.
function followsBass(x:Signal,bass:Note,octave:Note,neighbors:Note[]){
  const f=hz(bass.pitchMidi),start=bass.startTimeSeconds,stop=endOf(bass)
  const width=clamp(12/f,.13,.205)
  const root=probe(x,f,width),upper=probe(x,2*f,width),third=probe(x,3*f,width)
  const from=start+Math.max(.155,width*.83),to=Math.min(stop-width*.54,endOf(octave)-.043)
  if(to-from<.12 || to-from>4)return false
  const base=root(from),body=upper(from),ratio=body.amp/base.amp
  if(base.share<.04 || body.share<.002 || ratio<.075 || ratio>.47 ||
    third(from).amp<base.amp*.065)return false
  const phase=body.phase-2*base.phase
  const overtones=[4,6].map(h=>{
    const band=probe(x,h*f,.108)
    const other=neighbors.some(k=>k.pitchMidi===bass.pitchMidi+(h===4?24:31) &&
      k.startTimeSeconds<from && endOf(k)>endOf(octave)+.09)
    return {band,masked:band(start-.065).amp>body.amp*.34 || other}
  })
  const count=Math.ceil((to-from)/.033)
  let last=body
  for(let i=0;i<=count;i++){
    const t=from+(to-from)*i/count
    const a=root(t),b=upper(t)
    if(a.share<.01 || b.share<.0007 || Math.abs(b.amp/a.amp-ratio)>ratio*.145 ||
       Math.abs(wrap(b.phase-2*a.phase-phase))>.27 ||
       Math.abs(wrap(b.phase-last.phase))>.038*2*Math.PI*f*.033 ||
       b.amp>last.amp*1.25 || b.amp<last.amp*.68)return false
    for(const {band,masked} of overtones){
      const level=band(t).amp/b.amp
      if(level>.14 && !(masked && level>1.05))return false
    }
    last=b
  }
  // Listen on the far side of an early key-up too. A genuine octave
  // cutting off while the parent continues breaks their level ratio.
  if(stop-endOf(octave)>.16){
    const at=endOf(octave)+.084,a=root(at),b=upper(at)
    if(a.share<.02 || Math.abs(b.amp/a.amp-ratio)>ratio*.14 ||
       Math.abs(wrap(b.phase-2*a.phase-phase))>.28)return false
  }
  const edge=probe(x,2*f,.093)
  if(edge(start-.06).amp>body.amp*.19)return false
  // A bass detector can end early. Allow a common tail only while
  // the same phase and level relation survives past the estimated end.
  for(const dt of [.07,.15,.25]){
    const t=stop+dt
    const a=root(t),b=upper(t)
    if(b.amp<body.amp*.18)return a.amp<base.amp*.29
    if(Math.abs(b.amp/a.amp-ratio)>ratio*.17 || Math.abs(wrap(b.phase-2*a.phase-phase))>.3)return false
  }
  return false
}

export function coupledOctave(x:Float32Array,mix:Signal,n:Note,bass:Note,neighbors:Note[]){
  if(n.lead || bass.lead || n.pitchMidi-bass.pitchMidi!==12 || bass.pitchMidi>=49 ||
     (bass.confidence??0)<.48 || Math.abs(n.startTimeSeconds-bass.startTimeSeconds)>.074 ||
     endOf(n)>endOf(bass)+.09 || bass.durationSeconds<.36)return false
  return followsBass(x,bass,n,neighbors) && (mix===x || followsBass(mix,bass,n,neighbors))
}

// A detector can report just a slice of a ringing octave or twelfth.
// Measure the band through the proposed boundaries. A distinct short
// attack, beating partial or independent release must remain playable.
function partialTrack(x:Signal,n:Note,k:Note,h:number) {
  const f=hz(k.pitchMidi),start=n.startTimeSeconds,stop=endOf(n)
  const width=clamp(14/f,.092,.162)
  const a=probe(x,f,width),b=probe(x,f*h,width)
  const from=Math.max(k.startTimeSeconds+width*.65,start-.09)
  const to=Math.min(endOf(k)-width*.54,stop+.09)
  if(to-from<.1)return false
  const lead=start-k.startTimeSeconds>.16
  const tail=endOf(k)-stop>.16
  const mid=(from+to)/2,A=a(mid),B=b(mid)
  const ratio=B.amp/A.amp,phase=B.phase-h*A.phase
  if(A.share<.024 || B.share<.0005 || ratio>.54 || ratio<.02)return false
  const limit=x instanceof Int16Array?5512:11025
  const others=[2,3].filter(m=>m*h*f<limit).map(m=>probe(x,m*h*f,.076))
  if(!others.length)return false
  const count=Math.ceil((to-from)/.024)
  for(let i=0;i<=count;i++){
    const t=from+(to-from)*i/count,u=a(t),v=b(t)
    if(u.share<.012 || v.share<.00027 || Math.abs(v.amp/u.amp-ratio)>ratio*.22 ||
      Math.abs(wrap(v.phase-h*u.phase-phase))>.39)return false
    if(others.some(c=>c(t).amp>v.amp*.22))return false
  }
  if(!lead && b(k.startTimeSeconds-.067).amp>B.amp*.25)return false
  if(!tail && b(endOf(k)+.081).amp>B.amp*.25)return false
  return true
}
export function partialFragment(x:Float32Array,mix:Signal,n:Note,notes:Note[]){
  if(n.lead || (n.confidence??1)>.79 || n.durationSeconds>1.6)return false
  const t=n.startTimeSeconds
  const nearby=notes.slice(lowerBound(notes,t-2),lowerBound(notes,t+.065))
  return nearby.some(k=>{
    const delta=n.pitchMidi-k.pitchMidi
    const h=delta===12?2:delta===19?3:0
    return h!==0 && !k.lead && endOf(k)>endOf(n)-.045 &&
      k.durationSeconds>.24 && (k.confidence??0)>.42 &&
      partialTrack(x,n,k,h) && (mix===x || partialTrack(mix,n,k,h))
  })
}
