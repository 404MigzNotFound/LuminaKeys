import {partialFragment,coupledOctave,heldFifth,sharesAttack,bassOvertone,heldBass,delayedBass,embeddedPartial,uninterrupted} from './resonance.ts'
import {probe} from './continuity.ts'
import {clamp,endOf,lowerBound,type Note} from './music.ts'

const tau=2*Math.PI
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
type Signal=Float32Array|Int16Array

// A kick can have considerable energy at a bass key for one instant.
// Estimate local frequency from overlapping windows and require a run
// of in-tune cycles, even if the model assigned a long release.
function pitched(x:Signal,f:number,t:number,duration:number) {
  const hop=.022
  const sample=probe(x,f,clamp(10/f,.075,.152))
  let a=sample(t+.012), stable=0, peak=a.amp
  const stop=Math.min(.52,duration-.012)
  for(let dt=.012+hop;dt<stop;dt+=hop){
    const b=sample(t+dt)
    peak=Math.max(peak,b.amp)
    const error=Math.abs(wrap(b.phase-a.phase))/(tau*hop*f)
    stable=error<.028 && Math.min(a.share,b.share)>.001 && b.amp>a.amp*.49 ? stable+1 : 0
    if(stable>=(duration<.14 || duration>.45 ? 2 : 3) && (duration<.12 || dt>=.09))return true
    a=b
  }
  // Resolve close bass intervals that beat inside the short window.
  if(duration<.14)return false
  const narrow=probe(x,f,clamp(25/f,.19,.30))
  const center=t+Math.min(.125,duration/2)
  if(sample(center+.015).amp<peak*.24)return false
  const left=narrow(center-.025),right=narrow(center+.025)
  return Math.min(left.share,right.share)>.002 && Math.abs(wrap(left.phase-right.phase))<tau*.05*f*.023 &&
    right.amp>left.amp*.52 && right.amp<left.amp*1.9
}

// A low thump can settle at a key after its initial pitch sweep. Require
// rapid decay with no sustained upper partials, and another sounding
// bass before treating it as percussion rather than a second bass.
function thump(x:Signal,f:number,t:number){
  const band=probe(x,f,.124)
  const peak=Math.max(band(t).amp,band(t+.052).amp)
  if(!peak || band(t+.16).amp>peak*.48 || band(t+.205).amp>peak*.24)return false
  for(const h of [2,3]){
    const overtone=probe(x,h*f,.115)
    if(Math.max(overtone(t+.056).amp,overtone(t+.115).amp)>peak*.21)return false
  }
  return true
}

// Follow the note back to the attack of its chord. Compare phase in a
// common reference frame, checking for rests, phase resets and renewed
// energy. A neighboring onset alone must never pull a rolled chord early.
function origin(x:Signal,n:Note,f:number,anchors:Note[],prior?:Note) {
  const t=n.startTimeSeconds
  const width=clamp(22/f,.084,.22),sample=probe(x,f,width)
  const after=sample(t+.036),edge=sample(t),before=sample(t-.04)
  if(after.share<.001 || before.share<.001 || after.amp>before.amp*1.45 ||
     edge.amp<Math.min(before.amp,after.amp)*.7)return
  const quick=probe(x,f,clamp(10/f,.042,.085))
  const a=quick(t-.038),b=quick(t+.038)
  if(b.amp>a.amp*1.56 || b.amp<a.amp*.6 || quick(t).amp<Math.min(a.amp,b.amp)*.68)return
  const first=Math.max(t-1.65,prior?.startTimeSeconds??0)
  if(prior && t-endOf(prior)<.035 && t-prior.startTimeSeconds>.25 && after.amp<before.amp*.68)return
  const hop=.03,limit=t-.068
  let last=after
  for(let at=t+.036-hop;at>=first-.01;at-=hop){
    const r=sample(at)
    if(r.share<.00065 || last.amp>r.amp*1.5 || r.amp<after.amp*.14 ||
      Math.abs(wrap(last.phase-r.phase))>tau*hop*f*.026)break
    last=r
    if(at>limit && (!prior || at>t-.035))continue
    if(prior && at<=endOf(prior)+.015 && at>=prior.startTimeSeconds && t-endOf(prior)<1.25)
      return prior
    if(at>t-.08)continue
    const j=lowerBound(anchors,at-width*.5)
    const head=anchors[j]
    if(!head || head.startTimeSeconds>at || head.startTimeSeconds<first ||
       head.pitchMidi===n.pitchMidi || head.startTimeSeconds<(prior?endOf(prior):0))continue
    const start=head.startTimeSeconds
    const peak=sample(start+.42*width)
    if(peak.share>.006 && peak.amp>after.amp*.6 && sample(start-.4*width).amp<peak.amp*.22 &&
       sample(start+.018).amp>peak.amp*.28)return start
  }
}

// Two cuts through a single slow attack can look like a pickup and
// a second key. A real pickup has a valley, a change of phase or both.
function oneRise(x:Signal,f:number,t:number,dt:number){
  const band=probe(x,f,clamp(10/f,.045,.095))
  if(dt<.035)return false
  const step=Math.min(.015,dt*.18)
  const center=band(t)
  if(center.amp<Math.min(band(t-.025).amp,band(t+.025).amp)*.81)return false
  let last=band(t-step*3),slope=0
  if(last.share<.001)return false
  for(let j=-2;j<=3;j++){
    const r=band(t+step*j)
    const shift=wrap(r.phase-last.phase)/(tau*step*f)
    if(r.share<.001 || r.amp<last.amp*.77 || r.amp>last.amp*1.8 ||
       Math.abs(shift)>.023 || (j>-2 && Math.abs(shift-slope)>.01))return false
    last=r;slope=shift
  }
  return true
}

// Test a wider portion of the tone on both sides of a proposed strike.
// This catches a detector waking up in the tail of a long decay.
function ringing(x:Signal,f:number,t:number) {
  const band=probe(x,f,clamp(24/f,.073,.22))
  const hop=.027
  let last=band(t-hop*4),low=last.amp
  if(last.share<.001 || last.share>.45)return false
  for(let j=-3;j<=3;j++){
    const r=band(t+hop*j)
    if(r.share<.0003 || r.amp>low*1.46 || r.amp<last.amp*.61 ||
        Math.abs(wrap(r.phase-last.phase))>tau*hop*f*.022)return false
    last=r;low=Math.min(low,r.amp)
  }
  return true
}

// An octave above the bass is ambiguous while both keys are down. Look
// for the bass to release under a continuous upper note and its own second
// partial. Do not infer missing keys from the chord name or voicing.
function independentOctave(x:Float32Array,bass:Note,stop:number):Note|undefined{
  const t=bass.startTimeSeconds,f=440*2**((bass.pitchMidi-69)/12)
  const low=probe(x,f,.128),upper=probe(x,2*f,.105),partial=probe(x,4*f,.073)
  const head=upper(t+.095)
  if(head.share<.04 || upper(t-.05).amp>head.amp*.18 || head.amp<low(t+.095).amp*.48)return
  for(const dt of [.095,.21]){
    const r=upper(t+dt),s=partial(t+dt)
    if(r.share<.038 || s.share<.00065 || s.amp<r.amp*.09 || s.amp>r.amp*.65)return
  }
  const end=endOf(bass),level=low(end-.105).amp
  if(level<low(t+.095).amp*.04)return
  const at=upper(end-.085),high=partial(end-.085)
  if(at.share<.008 || high.amp<at.amp*.07)return
  let released=false
  for(let time=end-.04;time<end+.11;time+=.02){
    const a=upper(time)
    if(a.amp<at.amp*.38 || a.amp>at.amp*1.65 || partial(time).amp<high.amp*.4)return
    if(low(time).amp<level*.16)released=true
  }
  if(!released)return
  let until=end+.11
  while(until<stop && upper(until).amp>at.amp*.25 && partial(until).amp>high.amp*.19)until+=.025
  return {pitchMidi:bass.pitchMidi+12,startTimeSeconds:t,durationSeconds:Math.min(until,stop)-t,
    amplitude:bass.amplitude*.7,confidence:.62,reason:'Recovered · independent octave sustain'}
}

function restoreOctaves(notes:Note[],pcm:Float32Array){
  const sorted=notes.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const held=new Map<number,number>()
  const additions:Note[]=[]
  for(const n of sorted){
    const p=n.pitchMidi,t=n.startTimeSeconds
    held.set(p,endOf(n))
    if(n.lead || p>=48 || n.durationSeconds<.38 || (held.get(p+12)??-Infinity)>t-.04)continue
    const group:Note[]=[]
    for(let j=lowerBound(sorted,t-.065);j<sorted.length && sorted[j].startTimeSeconds<=t+.065;j++){
      const k=sorted[j]
      if(!k.lead && k.pitchMidi>p && k.durationSeconds>.38)group.push(k)
    }
    if(group.length<2)continue
    const stop=Math.min(t+3,pcm.length/22050,Math.max(...group.map(endOf)))
    if(stop<endOf(n)+.15)continue
    let occupied=false
    for(let j=lowerBound(sorted,t-.065);j<sorted.length && sorted[j].startTimeSeconds<stop;j++){
      if(sorted[j].pitchMidi===p+12){occupied=true;break}
    }
    if(occupied)continue
    const upper=independentOctave(pcm,n,stop)
    if(upper){additions.push(upper);held.set(p+12,endOf(upper))}
  }
  return additions.length ? sorted.concat(additions).sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds) : sorted
}

// A harmonic locked to another key has a fixed phase relationship and
// follows its envelope, even on a detuned recording. Test the exact
// harmonic, not the nearest equal-tempered key. A separate entrance,
// release, independent partial or a changing amplitude ratio vetoes it.
function lockedPartial(x:Signal,n:Note,lower:Note,h:number) {
  const f=440*2**((lower.pitchMidi-69)/12),at=n.startTimeSeconds
  const root=probe(x,f,clamp(16/f,.09,.18))
  const partial=probe(x,h*f,clamp(21/(h*f),.076,.14))
  const odd=probe(x,3*h*f,.072)
  // A fifth partial with an independent octave above it may be a
  // real upper key. At lower orders this bin is also a strong,
  // ordinary fourth or sixth partial of the bass itself.
  const octave=h===5 ? probe(x,2*h*f,.088) : undefined
  const head=partial(at+.09)
  if(head.share<.001 || partial(at-.046).amp>head.amp*.32)return false
  let phase=0,ratio=0
  for(let i=0;i<6;i++){
    const t=at+.09+i*Math.min(.048,(n.durationSeconds-.14)/5)
    const a=root(t),b=partial(t)
    const scale=b.amp/a.amp
    if(a.share<.04 || b.share<.001 || scale>.46 || (octave && octave(t).amp>b.amp*.16) || odd(t).amp>b.amp*.1)return false
    const difference=wrap(b.phase-h*a.phase)
    if(!i){phase=difference;ratio=scale}
    else if(Math.abs(wrap(difference-phase))>.25 || Math.abs(scale-ratio)>.12*ratio)return false
  }
  // A phase-aligned octave that releases before the bass may agree for
  // the entire opening window. Check the far edge before discarding it.
  if(h===2 && endOf(lower)>endOf(n)+.15){
    const tail=endOf(n)+.082,a=root(tail),b=partial(tail)
    if(a.share<.02 || Math.abs(b.amp/a.amp-ratio)>ratio*.16 ||
       Math.abs(wrap(b.phase-2*a.phase-phase))>.3)return false
  }
  // A key continuing beyond the bass, even faintly, is independent.
  const release=endOf(lower)+.08
  return partial(release).amp<head.amp*.19 && root(release).amp<root(at+.09).amp*.22
}

// A kick can briefly supply the otherwise absent low pitch implied by
// two sustained upper keys. Require a different, sustained bass in the
// same chord and verify the dropout after the drum in both signals.
function impliedBass(x:Signal,f:number,t:number,d:number){
  const low=probe(x,f,.15),second=probe(x,2*f,.12),third=probe(x,3*f,.1)
  for(const dt of [.14,.19,Math.min(.36,d-.045)]){
    const time=t+dt
    if(low(time).share>.002 || second(time).share<.018 || third(time).share<.018)return false
  }
  return true
}

// Two heads can divide a short decay on its way down. Inspect a much
// shorter window than the bass probe so a second hammer or phase reset
// remains visible, even when the pitches are identical.
function fallingTail(x:Signal,f:number,t:number){
  const at=probe(x,f,clamp(9/f,.025,.046))
  const before=at(t-.028)
  if(before.share<.025)return false
  let last=before
  for(let i=-2;i<=1;i++){
    const r=at(t+i*.009)
    if(r.amp<before.amp*.42 || r.amp>last.amp*1.2 ||
       Math.abs(wrap(r.phase-last.phase))>.32)return false
    last=r
  }
  return at(t+.047).amp<before.amp*.32 && at(t+.068).amp<before.amp*.28
}

// A long bass detection may bridge two attacks. Require a real valley,
// a reset in phase and a sustained fundamental on both sides. A pulse
// alone (or a kick over a held bass) cannot split a key.
function bassBreak(x:Signal,f:number,t:number){
  const at=probe(x,f,clamp(5/f,.065,.1))
  const left=at(t-.127),right=at(t+.105)
  if(left.share<.055 || right.share<.055 || Math.abs(wrap(left.phase-right.phase))<1)return
  const level=Math.min(left.amp,right.amp)
  if(at(t-.16).amp<level*.6 || at(t+.155).amp<level*.6 ||
     Math.abs(wrap(at(t+.155).phase-right.phase))>.48 ||
     Math.abs(wrap(at(t-.16).phase-left.phase))>.48)return
  let gap=0,release=0
  for(let i=1;i<=8;i++){
    if(at(t-.01*i).amp<level*.14){gap++;release=t-.01*i}
    else if(gap>=2)break
    else gap=0
  }
  if(gap<2 || at(t+.022).amp<level*.56)return
  return release
}

// In close bass harmony a neighbouring key leaks into a short window.
// Use a longer window for pitch isolation, and require two independently
// stable partials to change phase across a deep, short valley.
function maskedBassBreak(x:Float32Array,f:number,t:number){
  const root=probe(x,f,.102),third=probe(x,3*f,.084)
  for(const band of [root,third]){
    const a=band(t-.12),b=band(t+.115)
    const floor=band===root?.065:.0015
    if(a.share<floor || b.share<floor || b.amp<a.amp*.62 || b.amp>a.amp*3 ||
       Math.abs(wrap(a.phase-b.phase))<.85)return
    for(const offset of [-.032,.032]){
      if(Math.abs(wrap(band(t-.12+offset).phase-a.phase))>.18 ||
         Math.abs(wrap(band(t+.115+offset).phase-b.phase))>.18)return
    }
  }
  const level=Math.min(root(t-.12).amp,root(t+.115).amp)
  let low=Infinity,at=t
  for(let i=1;i<14;i++){
    const time=t-.005*i,a=root(time).amp
    if(a<low){low=a;at=time}
  }
  if(low>level*.25 || root(at-.005).amp>level*.32 || root(at+.005).amp>level*.32 ||
     root(t+.03).amp<level*.67)return
  return at
}

// A short bass prediction can cover the *release* of the preceding
// bass. Only dismiss it if there is no rising fundamental or upper
// partial, a clear gap, and a separate strong entrance in the chord.
function bassPrecursor(x:Float32Array,n:Note,notes:Note[],index:number){
  const t=n.startTimeSeconds,p=n.pitchMidi
  if(n.lead || p>=48 || n.durationSeconds>.115 || (n.confidence??1)>.68)return false
  let next:Note|undefined,other=false
  for(let j=index+1;j<notes.length && notes[j].startTimeSeconds<=t+.13;j++){
    const k=notes[j]
    if(k.pitchMidi===p)next??=k
    else if(k.pitchMidi>p && Math.abs(k.startTimeSeconds-endOf(n))<.027)other=true
  }
  if(!next || !other || next.startTimeSeconds-t<.06 || Math.abs(next.startTimeSeconds-endOf(n))>.021 ||
     next.durationSeconds<.28 || (next.confidence??0)<.75)return false
  let fading=false
  for(let j=index-1;j>=0 && notes[j].startTimeSeconds>=t-2;j--){
    const earlier=notes[j]
    if(earlier.pitchMidi!==p && earlier.pitchMidi<48 && !earlier.lead &&
       endOf(earlier)>=t-.015 && endOf(earlier)<next.startTimeSeconds){
      fading=true
      break
    }
  }
  if(!fading)return false
  const at=next.startTimeSeconds,f=440*2**((p-69)/12)
  const root=probe(x,f,.078),body=root(at+.08)
  if(body.share<.065 || root(at+.13).amp<body.amp*.64 || root(t).amp>body.amp*.18)return false
  const gap=probe(x,f,.036)
  if(Math.min(gap(at-.036).amp,gap(at-.029).amp)>body.amp*.038)return false
  for(const h of [1,2,3]){
    const a=probe(x,f*h,h===1?.063:.045)
    let prior=a(t-.014).amp
    for(let time=t;time<at-.027;time+=.009){
      const value=a(time).amp
      if(value>body.amp*(h===1?.17:.060) || value>prior+body.amp*.025)return false
      prior=value
    }
  }
  return true
}

function restoreBassAttacks(notes:Note[],pcm:Float32Array,mix:Signal){
  const result:Note[]=[]
  for(const n of notes){
    let current=n
    if(!n.lead && n.pitchMidi<48 && n.durationSeconds>.55){
      const f=440*2**((n.pitchMidi-69)/12)
      for(let j=lowerBound(notes,n.startTimeSeconds+.24);j<notes.length;j++){
        const t=notes[j].startTimeSeconds
        if(t>endOf(n)-.21)break
        if(t-current.startTimeSeconds<.24 || notes[j].pitchMidi<=n.pitchMidi)continue
        const release=bassBreak(pcm,f,t)??(pcm===mix?maskedBassBreak(pcm,f,t):undefined)
        if(!release || (mix!==pcm && !bassBreak(mix,f,t)))continue
        result.push({...current,durationSeconds:release-current.startTimeSeconds})
        current={...n,startTimeSeconds:t,durationSeconds:endOf(n)-t,reason:'Recovered · bass reattack'}
      }
    }
    result.push(current)
  }
  return result
}

// A new bass stroke can change the phase and level of a held key's
// fundamental when they share a partial. Look above that collision for
// an uninterrupted, decaying partial with a single tuning slope.
function acrossBass(x:Signal,t:number,bass:number,upper:number,h:number){
  const low=probe(x,440*2**((bass-69)/12),.115)
  const body=low(t+.08)
  if(body.share<.05 || low(t-.05).amp>body.amp*.2 || low(t+.13).amp<body.amp*.6)return false
  const f=440*2**((upper-69)/12)
  const key=probe(x,f,.092)
  const level=key(t-.13)
  if(level.share<.008 || key(t+.13).share<.006)return false
  const edge=probe(x,f,.045)
  let quiet=0
  for(let i=-5;i<=3;i++){
    quiet=edge(t+.012*i).amp<level.amp*.16 ? quiet+1 : 0
    if(quiet>=2)return false
  }
  const at=probe(x,h*f,.115)
  const first=at(t-.16),last=at(t+.16)
  if(first.amp<level.amp*.08 || first.amp>level.amp*.85 || last.amp>first.amp)return false
  const slope=wrap(last.phase-first.phase)/16
  let prev=first
  for(let i=0;i<=16;i++){
    const r=at(t-.16+i*.02)
    if(r.share<.002 || r.amp<first.amp*.55 || r.amp>prev.amp*1.08 ||
       Math.abs(wrap(r.phase-first.phase-i*slope))>.15)return false
    prev=r
  }
  return true
}

function collides(p:number,b:Note){
  const interval=p-b.pitchMidi
  return b.pitchMidi<48 && !b.lead && b.durationSeconds>=.22 && (interval===19 || interval===12)
}

function joinMasked(notes:Note[],pcm:Float32Array,mix:Signal){
  const out:Note[]=[],held=new Map<number,Note>()
  for(const n of notes.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)){
    const p=n.pitchMidi,t=n.startTimeSeconds,prior=held.get(p)
    if(prior && !prior.lead && !n.lead && (n.confidence??1)<.8 &&
       n.durationSeconds>=.22 && prior.durationSeconds>=.22 &&
       t-prior.startTimeSeconds>=.22 && Math.abs(t-endOf(prior))<=.08){
      const chord=notes.slice(lowerBound(notes,t-.04),lowerBound(notes,t+.04))
      const masked=chord.some(b=>{
        const k=b.pitchMidi
        if(!collides(p,b))return false
        for(const h of [2,3]){
          const overtone=p+(h===2?12:19)
          // A third key could itself supply that partial.
          const old=held.get(overtone)
          if(old && endOf(old)>t-.22)continue
          const next=lowerBound(notes,t)
          let shared=false
          for(let i=next;i<notes.length && notes[i].startTimeSeconds<t+.22;i++)
            if(notes[i].pitchMidi===overtone){shared=true;break}
          if(shared)continue
          if(acrossBass(pcm,t,k,p,h) && (pcm===mix || acrossBass(mix,t,k,p,h)))return true
        }
        return false
      })
      if(masked){
        prior.durationSeconds=Math.max(endOf(prior),endOf(n))-prior.startTimeSeconds
        prior.reason='Merged · upper partial held over bass'
        continue
      }
    }
    out.push(n)
    held.set(p,n)
  }
  return out
}

export function reviewAttacks(notes:Note[],pcm:Float32Array,mix:Signal) {
  const sorted=notes.slice().sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const out:Note[]=[],last=new Map<number,Note>()
  for(const [i,n] of sorted.entries()){
    const p=n.pitchMidi,t=n.startTimeSeconds,f=440*2**((p-69)/12)
    const prev=last.get(p)
    const confidence=n.confidence??1
    if(!n.lead && confidence<=.72 && n.durationSeconds>=.24){
      const rivals=sorted.slice(lowerBound(sorted,t-1.5),lowerBound(sorted,t+.081))
      if(rivals.some(parent=>embeddedPartial(pcm,mix,n,parent)))continue
    }
    if(prev && heldBass(pcm,mix,prev,n)){
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · continuous bass harmonics'
      continue
    }
    if(prev && uninterrupted(pcm,mix,prev,n)){
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · continuous phase and level'
      continue
    }
    if(!n.lead && confidence<.79 && n.durationSeconds>=.24 && p<73){
      const group=sorted.slice(lowerBound(sorted,t-.07),lowerBound(sorted,t+.07))
      if(p>=30 && p<48 && group.some(k=>k.pitchMidi===p+12 && k.durationSeconds>.2) &&
         group.some(k=>k.pitchMidi===p+19 && k.durationSeconds>.2) &&
         group.some(k=>k.pitchMidi<p && p-k.pitchMidi<=6 && k.durationSeconds>.3 &&
           pitched(pcm,440*2**((k.pitchMidi-69)/12),t,k.durationSeconds)) &&
         impliedBass(pcm,f,t,n.durationSeconds) && (pcm===mix || impliedBass(mix,f,t,n.durationSeconds)))continue
      if(p>=42 && group.some(k=>{
        const h=Math.round(2**((p-k.pitchMidi)/12))
        return h>=2 && h<=5 && Math.abs(12*Math.log2(h)+k.pitchMidi-p)<.25 &&
          k.durationSeconds>=.32 && endOf(k)>=endOf(n)-.045 && !k.lead &&
          lockedPartial(pcm,n,k,h) && (pcm===mix || lockedPartial(mix,n,k,h))
      }))continue
    }
    if(!n.lead && confidence<.81 && f<100 && n.durationSeconds<.48 &&
       thump(pcm,f,t) && (pcm===mix || thump(mix,f,t)) &&
       sorted.slice(Math.max(0,i-12),i+10).some(k=>!k.lead && k.pitchMidi>p && k.pitchMidi<49 &&
         k.durationSeconds>.32 && k.startTimeSeconds<t+.11 && endOf(k)>t+.15))continue
    if(!n.lead && confidence<.83 && f<140 && n.durationSeconds>=.075 &&
       !pitched(pcm,f,t,n.durationSeconds) && (pcm===mix || !pitched(mix,f,t,n.durationSeconds))){
      // Retain missing fundamentals when two upper harmonics have
      // matching attacks of their own, independent of a moving bass.
      const partials=[2,3].every(h=>{
        const sample=probe(pcm,f*h,clamp(20/(f*h),.065,.14))
        const body=sample(t+.063)
        return body.share>.009 && body.amp>sample(t-.05).amp*2 && pitched(pcm,h*f,t,n.durationSeconds)
      })
      if(!partials)continue
    }
    if(prev && !n.lead && !prev.lead && t-endOf(prev)<.018 && t-prev.startTimeSeconds<.16){
      const interval=t-prev.startTimeSeconds
      const single=(x:Signal)=>oneRise(x,f,t,interval) ||
        (p>=57 && n.durationSeconds<.11 && fallingTail(x,f,t))
      if(single(pcm) && (pcm===mix || single(mix))){
        prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
        prev.reason='Merged · single attack envelope'
        continue
      }
    }
    let note=n
    if(!n.lead && confidence<.85 && t>.1 && f<680){
      if(pcm!==mix){
        const band=probe(mix,f,clamp(13/f,.055,.15))
        const after=band(t+.046)
        if(after.share>.004 && after.amp>band(t-.046).amp*2){
          out.push(n)
          last.set(p,n)
          continue
        }
      }
      const start=origin(pcm,n,f,sorted,prev)
      if(typeof start==='number'){
        note={...n,startTimeSeconds:start,durationSeconds:endOf(n)-start,reason:'Corrected · sustained chord entrance'}
      }else if(start){
        // A separator can smear a bass partial across the seam. On a
        // separated track verify continuity above it in both signals.
        if(pcm!==mix && Math.abs(t-endOf(start))<=.08 &&
           (origin(mix,n,f,sorted,prev)!==start ||
            (n.durationSeconds>=.22 && start.durationSeconds>=.22 &&
             sorted.slice(lowerBound(sorted,t-.04),lowerBound(sorted,t+.04)).some(k=>collides(p,k))))){
          out.push(n)
          last.set(p,n)
          continue
        }
        start.durationSeconds=Math.max(endOf(start),endOf(n))-start.startTimeSeconds
        start.reason='Merged · no second attack'
        continue
      }else if(t>.15 && confidence<.68 && ringing(pcm,f,t) && (pcm===mix || ringing(mix,f,t)) &&
         (!prev || t-endOf(prev)>.04)){
        // A new tone can have its fundamental masked by an existing
        // key. Give its second and third partials an independent vote.
        const fresh=[2,3].some(h=>{
          const band=probe(pcm,h*f,clamp(19/(h*f),.055,.13))
          const tail=band(t+.05)
          return tail.share>.001 && tail.amp>band(t-.05).amp*1.9
        })
        if(!fresh)continue
      }
    }
    out.push(note)
    last.set(p,note)
  }
  // Resolve the supporting voices before judging their neighbours.
  // A split upper key may only reveal its sustained onset after joining.
  out.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const resolved:Note[]=[]
  for(const n of out){
    const t=n.startTimeSeconds
    if(!n.lead && n.pitchMidi<48 && n.durationSeconds>.35){
      const later=out.slice(lowerBound(out,t+.115),lowerBound(out,t+.256))
        .find(k=>delayedBass(pcm,mix,n,k))
      if(later){
        const start=later.startTimeSeconds
        resolved.push({...n,startTimeSeconds:start,durationSeconds:endOf(n)-start,reason:'Corrected · delayed bass rise'})
        continue
      }
    }
    if(!n.lead && (n.confidence??1)<=.72 && n.durationSeconds>=.24 &&
       out.slice(lowerBound(out,t-1.5),lowerBound(out,t)).some(parent=>
         parent.reason?.startsWith('Merged') && embeddedPartial(pcm,mix,n,parent)))continue
    resolved.push(n)
  }
  const restored=restoreBassAttacks(resolved.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds),pcm,mix)
  const voices=restoreOctaves(joinMasked(restored,pcm,mix),pcm)
  // Evaluate both sides of a simultaneous chord, including a lower
  // key reported a few frames later. Keep raw detector events intact.
  return voices.filter((n,i)=>{
    if(pcm===mix && bassPrecursor(pcm,n,voices,i))return false
    if(n.lead)return true
    const t=n.startTimeSeconds
    if(unsupportedTransient(pcm,mix,n,voices) || partialFragment(pcm,mix,n,voices))return false
    if(n.pitchMidi<61){
      const nearby=voices.slice(lowerBound(voices,t-.083),lowerBound(voices,t+.083))
      if(nearby.some(b=>coupledOctave(pcm,mix,n,b,nearby)))return false
    }
    if(n.durationSeconds<.24)return true
    if(pcm===mix && (n.confidence??1)<=.72){
      const rivals=voices.slice(lowerBound(voices,t-1.5),lowerBound(voices,t+.081))
      if(rivals.some(k=>heldFifth(pcm,k,n,rivals)))return false
    }
    if(n.durationSeconds<.31)return true
    const group=voices.slice(lowerBound(voices,t-.058),lowerBound(voices,t+.058))
    return !group.some(k=>k.pitchMidi<=n.pitchMidi-12 && (
      (sharesAttack(pcm,n,k,group) && (pcm===mix || sharesAttack(mix,n,k,group))) ||
      (bassOvertone(pcm,n,k) && (pcm===mix || bassOvertone(mix,n,k)))))
  })
}

// A short, sliding low-frequency transient can borrow the partials of
// an already ringing key. Test the proposed fundamental independently.
function transientOnly(x:Signal,n:Note){
  const t=n.startTimeSeconds,f=440*2**((n.pitchMidi-69)/12)
  const band=probe(x,f,clamp(10/f,.035,.14)),hop=.011
  let last=band(t-.018),run=0,peak=0
  for(let dt=-.007;dt<n.durationSeconds+.012;dt+=hop){
    const r=band(t+dt)
    const drift=Math.abs(wrap(r.phase-last.phase))/(hop*f*tau)
    peak=Math.max(peak,r.share)
    run=drift<.037 && Math.min(r.share,last.share)>.0008 ? run+1 : 0
    if(run>=5)return false
    last=r
  }
  if(peak>.27)return false
  // A separate rise in any stable upper band could belong to a real
  // short strike with a masked fundamental. Require no such entrance.
  for(const h of [2,3,4]){
    const partial=probe(x,f*h,clamp(16/(f*h),.06,.15))
    const prior=partial(t-.07)
    let high=0,support=0
    for(let dt=.015;dt<n.durationSeconds+.02;dt+=.024){
      const v=partial(t+dt)
      high=Math.max(high,v.amp)
      support=Math.max(support,v.share)
    }
    if(support>.001 && high>prior.amp*1.9)return false
  }
  return true
}

function unsupportedTransient(x:Float32Array,mix:Signal,n:Note,notes:Note[]){
  if(n.lead||n.pitchMidi>=72||n.durationSeconds>.32||(n.confidence??1)>.72)return false
  const t=n.startTimeSeconds
  const nearby=notes.slice(lowerBound(notes,t-3),lowerBound(notes,t+.09))
  if(!nearby.some(k=>k!==n&&endOf(k)>=t+.03&&k.durationSeconds>.14&&
    (k.pitchMidi===n.pitchMidi+12 || k.pitchMidi===n.pitchMidi+19 ||
      (k.startTimeSeconds<t-.065 && (k.confidence??0)>.57))))return false
  return transientOnly(x,n) && (mix===x || transientOnly(mix,n))
}
