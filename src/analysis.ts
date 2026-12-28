import { reviewAttacks } from './attacks.ts'
import {attackPrefix,chordEntrance,gradualAttack} from './continuity.ts'
import {hann} from './window.ts'
import { sustain } from './sustain.ts'
import { displacedBass, measuredAttack } from './partials.ts'
import { clamp, endOf, lowerBound, type Note } from './music.ts'
import type { Pulse } from './evidence.ts'

const rate=22050
const median=(v:number[])=>v.sort((a,b)=>a-b)[v.length>>1]??0
export type Alignment={offset:number,slope:number,anchors:number}

// Match one strong model onset per isolated non-noisy transient. Compare
// robust offsets in distant parts of the file before trusting a trend.
export function alignment(notes:Note[],pulses:Pulse[]):Alignment {
  const pairs:{t:number,d:number}[]=[]
  let i=0,possible=0
  for(const p of pulses) {
    if(p.noise || p.strength<4) continue
    while(i<notes.length && notes[i].startTimeSeconds<p.time-.085) i++
    if(!notes[i] || notes[i].startTimeSeconds>p.time+.085) continue
    const offsets:number[]=[]
    for(;i<notes.length && notes[i].startTimeSeconds<=p.time+.085;i++){
      const n=notes[i]
      if((n.confidence??1)>=.46 && n.durationSeconds>=.11) offsets.push(p.time-n.startTimeSeconds)
    }
    if(!offsets.length) continue
    possible++
    const d=median(offsets)
    if(offsets.at(-1)!-offsets[0]<.042) pairs.push({t:p.time,d})
  }
  const anchors=pairs.length
  const empty={anchors,offset:0,slope:0}
  if(anchors<9 || anchors<possible*.7) return empty
  const size=Math.floor(anchors/3)
  const first=pairs.slice(0,size),last=pairs.slice(-size)
  const mid=(group:typeof pairs)=>median(group.map(p=>p.d))
  const span=last[size>>1].t-first[size>>1].t
  const trend=mid(last)-mid(first)
  const slope=span>40 && Math.abs(trend)>.019 && Math.abs(trend/span)<.001 ? trend/span : 0
  const offset=median(pairs.map(p=>p.d-p.t*slope))
  const residuals=pairs.map(p=>Math.abs(p.d-offset-p.t*slope))
  if(median(residuals)>.009 || residuals.filter(r=>r<.015).length<anchors*.74) return empty
  if(!slope && Math.abs(offset)<.018) return empty
  return {anchors,offset,slope}
}

// The original is decimated with a low-pass box filter for corroboration.
// Full-rate piano and bass decisions always use the separated signal.
export function compactReference(x:Float32Array,y:Float32Array=x) {
  const ref=new Int16Array(Math.floor(x.length/2))
  for(let j=0;j<ref.length;j+=1024){
    const end=Math.min(j+1024,ref.length)
    let power=0,cross=0
    if(x!==y) for(let i=j*2;i<end*2;i++){
      power+=x[i]**2+y[i]**2
      cross+=x[i]*y[i]
    }
    // Match the polarity safeguard used by both pitch trackers without
    // allocating a second full-length float signal.
    const right=2*cross<-.65*power?x:y
    for(let i=j;i<end;i++)
      ref[i]=Math.round(clamp((x[2*i]+x[2*i+1]+right[2*i]+right[2*i+1])*.5,-2,2)*16383)
  }
  return ref
}
type Signal=Float32Array|Int16Array
function energy(x:Signal,at:number,length:number) {
  const sr=x instanceof Int16Array ? rate/2 : rate
  const a=Math.max(0,Math.round(at*sr)),b=Math.min(x.length,Math.round((at+length)*sr))
  let power=0
  for(let i=a;i<b;i++) power+=x[i]*x[i]
  return power/Math.max(1,b-a)/(x instanceof Int16Array ? 32768**2 : 1)
}

// Short and sustained pitch evidence normalized to local broadband energy.
// The absolute component distinguishes a newly struck key from decay.
function band(x:Signal,pitch:number,at:number,width:number) {
  const sr=x instanceof Int16Array ? rate/2 : rate
  const a=Math.max(0,Math.round(at*sr)),b=Math.min(x.length,Math.round((at+width)*sr))
  const f=440*2**((pitch-69)/12)
  if(b-a<sr*.022 || f>sr*.48) return {share:0,power:0}
  const c=2*Math.cos(2*Math.PI*f/sr),taper=hann(b-a)
  let p=0,q=0,sum=0
  for(let i=a;i<b;i++) {
    const v=x[i]*taper[i-a]
    const s=v+c*p-q
    q=p;p=s;sum+=v*v
  }
  const total=Math.max(0,p*p+q*q-c*p*q)
  return {share:sum<1e-10 ? 0 : total*3/((b-a)*sum),power:total/(b-a)**2}
}

// A long final reverberation can dip below the separator's noise floor
// and return in pitch windows. Check the unseparated envelope on a slower
// timescale. Require recurring fragments, a large decay and no new stroke.
function closingSustain(notes:Note[],mix:Signal,duration:number) {
  const first=lowerBound(notes,Math.max(0,duration-12))
  for(let i=first;i<notes.length-4;i++) {
    const start=notes[i].startTimeSeconds
    if(duration-start<2.4) break
    if(i && start-notes[i-1].startTimeSeconds<.14) continue
    const rest=notes.slice(i).filter(n=>!n.lead && n.durationSeconds>0)
    const pitches=new Set(rest.map(n=>n.pitchMidi))
    if(rest.length<6 || pitches.size>6 || rest.length<pitches.size*2) continue
    const peak=energy(mix,start,.38)
    if(peak<.00001 || energy(mix,duration-.48,.45)>peak*.045) continue
    let rising=false,last=peak
    for(let t=start+.32;t<duration-.1;t+=.14) {
      const value=energy(mix,t,.21)
      if(value>peak*1.15 || value>Math.max(peak*.004,last*3.2)) {rising=true;break}
      last=value
    }
    if(rising) continue
    const sustained=new Map<number,Note>()
    for(const n of rest) {
      const p=n.pitchMidi,at=n.startTimeSeconds
      if(at-start<.24){sustained.set(p,n);continue}
      const power=energy(mix,at,.15)
      const here=band(mix,p,at,.15)
      const attack=band(mix,p,start+.08,.2)
      const prior=band(mix,p,at-.17,.16)
      const held=sustained.get(p)
      if(power>peak*.003 && (here.power>Math.max(attack.power*.05,prior.power*4) ||
         power>energy(mix,at-.17,.15)*2.4)) {sustained.set(p,n);continue}
      if(held && (prior.share>.002 || power<peak*.018)) {
        held.durationSeconds=Math.max(endOf(held),endOf(n))-held.startTimeSeconds
        held.reason='Merged · ringing final chord'
        n.durationSeconds=0
      } else if(!held && at-start>.42 && attack.share>.012 && attack.power>here.power*1.5) {
        n.durationSeconds=endOf(n)-start
        n.startTimeSeconds=start
        n.reason='Corrected · sustained chord tone'
        sustained.set(p,n)
      } else if(!held && power<peak*.009 && here.power<attack.power) n.durationSeconds=0
    }
    break
  }
}

// Find a sustained chord even if the separator creates gaps in the bed.
// End a run at a real rest, a fresh attack, or a change in harmonic content.
export function settleDecay(notes:Note[],pcm:Float32Array,pulses:Pulse[],reference:Signal=pcm) {
  const out=notes.map(n=>({...n}))
  const duration=pcm.length/rate
  closingSustain(out,reference,duration)
  out.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  let consumed=-1
  for(const {time:t,strength} of pulses) {
    if(strength<4 || t<consumed) continue
    const a=lowerBound(out,Math.max(0,t-.09)),b=lowerBound(out,t+1.95)
    if(b-a<3 && (out[b]?.startTimeSeconds??Infinity)>t+4) continue
    const peak=energy(reference,t,.27)
    if(peak<.00002) continue
    let last=peak,until=t+.25
    for(;until<Math.min(duration-.09,t+12);until+=.09) {
      const power=energy(reference,until,.09)
      if(power<peak*.000005 || power>peak*1.5 || (power>last*2.6 && power>peak*.002)) break
      last=power
    }
    if(until-t<1.8 || last>peak*.21) continue
    const group=out.slice(a,lowerBound(out,until+.02)).filter(n=>!n.lead && n.durationSeconds>0)
    if(group.length<4 || new Set(group.map(n=>n.pitchMidi)).size>7) continue
    const held=new Map<number,Note>()
    for(const n of group) {
      const p=n.pitchMidi,at=n.startTimeSeconds
      if(at<t+.19){held.set(p,n);continue}
      const attack=band(reference,p,t+.04,.16)
      const before=band(reference,p,at-.12,.115),now=band(reference,p,at,.115)
      const old=held.get(p)
      if(attack.share<.007 || now.power>attack.power*2 || now.power>before.power*2.6 ||
         (now.power>attack.power*.14 && energy(reference,at,.06)>energy(reference,at-.08,.07)*1.7)) {
        held.set(p,n);continue
      }
      if(old && (before.share>.009 || now.power<attack.power*.015)) {
        old.durationSeconds=Math.max(endOf(old),endOf(n))-old.startTimeSeconds
        old.reason='Merged · continuous decay'
        n.durationSeconds=0
      } else if(!old && at-t>.38 && attack.power>now.power*2 && before.share>.003) {
        const supported=band(pcm,p,t+.025,.17).share
        if(attack.share>.035 && supported>.018) {
          n.durationSeconds=endOf(n)-t
          n.startTimeSeconds=t
          n.reason='Corrected · earlier chord attack'
          held.set(p,n)
        } else if(now.power<attack.power*.1) n.durationSeconds=0
      }
    }
    consumed=until
  }
  return out.filter(n=>n.durationSeconds>0).sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
}

// Test the complex phase of a sustained inner voice across a detector
// dropout, even when the bass or lead strikes simultaneously. The test
// fails closed on gaps, amplitude resets and independently moving tones.
function coherent(x:Float32Array,pitch:number,left:number,right:number,mode:'normal'|'moving'|'octave'|'masked'='normal') {
  const w=2*Math.PI*440*2**((pitch-69)/12)/rate
  const dx=Math.cos(w),dy=Math.sin(w)
  const fast=mode==='moving', octave=mode==='octave',masked=mode==='masked'
  const width=Math.floor(rate*(fast?.032:masked?.128:pitch<50?.145:.115))
  const a=Math.round(left*rate)-width, b=Math.round(right*rate)
  if(a<0 || b+width>x.length) return false
  const taper=hann(width)
  let prior=0,px=0,py=0,first=0
  const steps=Math.ceil((b-a)/(width/(fast?5:3)))
  for(let j=0;j<=steps;j++) {
    const offset=a+Math.round((b-a)*j/steps)
    let c=Math.cos(w*offset),s=Math.sin(w*offset),re=0,im=0,sum=0
    for(let i=0;i<width;i++){
      const v=x[offset+i]*taper[i]
      re+=v*c; im+=v*s; sum+=v*v
      const next=c*dx-s*dy
      s=s*dx+c*dy;c=next
    }
    const power=re*re+im*im
    if(!j) first=power
    const dot=re*px+im*py
    if(power<(fast?.026:octave?.008:masked?.00036:.002)*width*sum+1e-9 ||
       power<first*(octave?.29:masked?.032:.12) || power>first*1.65) return false
    if(j && (power<prior*(octave?.4:masked?.27:.55) || power>prior*(octave?2.24:1.55) ||
       dot<(fast?.82:masked?.82:.955)*Math.sqrt(prior*power))) return false
    px=re;py=im;prior=power
  }
  return true
}

// A major/minor third above a real bass can imply a second, virtual
// fundamental when the upper chord supplies its second and third partials.
// Check the body away from a kick at either edge. A quiet fundamental or
// a separate fifth harmonic in either signal vetoes the rejection.
function virtualBass(n:Note,notes:Note[],pcm:Float32Array,reference:Signal){
  const p=n.pitchMidi,t=n.startTimeSeconds,d=n.durationSeconds
  if(n.lead || p<30 || p>=50 || d<.14 || (n.confidence??1)>.72)return false
  const width=Math.min(.235,d*.85)
  const center=t+(d-width)/2
  if(band(pcm,p+12,center,width).share<.019)return false
  let rival=false,octave=false,twelfth=false
  for(let i=lowerBound(notes,Math.max(0,t-4));i<notes.length;i++){
    const other=notes[i]
    if(other.startTimeSeconds>t+.08)break
    if(endOf(other)>t+.08 && other.startTimeSeconds<=t+.065){
      if(other.pitchMidi===p+12)octave=true
      if(other.pitchMidi===p+19)twelfth=true
    }
    const delta=Math.abs(other.pitchMidi-p)
    if(!rival && delta>=2 && delta<=6 && endOf(other)>t+.09 &&
       band(pcm,other.pitchMidi,center,width).share>.025)rival=true
  }
  if(!rival)return false
  // When two independent upper keys explain a missing fundamental,
  // examine the body separately from kick energy at the chord edges.
  if(octave && twelfth && d>.22 && (n.confidence??1)<.66){
    const hollow=(x:Signal)=>{
      let weak=0
      const span=Math.min(.19,d*.63)
      for(let k=0;k<5;k++){
        const at=t+(d-span)*(.13+k*.185)
        const share=band(x,p,at,span).share
        if(share>.018)return false
        if(share<.004 && band(x,p+12,at,span).share>.02 &&
           band(x,p+19,at,span).share>.02)weak++
      }
      return weak>=3
    }
    if(hollow(pcm) && (reference===pcm || hollow(reference)))return true
  }
  const absent=(x:Signal)=>{
    const steps=Math.max(1,Math.ceil((d-width)/(width*.55)))
    let weak=0
    for(let i=0;i<=steps;i++){
      const at=t+(d-width)*i/steps
      const fundamental=band(x,p,at,width).share
      if(fundamental>.05 || band(x,p+27.86,at,width).share>.008)return false
      if(fundamental<.004 && band(x,p+12,at,width).share>.015)weak++
    }
    return weak>=(steps+1)*.5
  }
  return absent(pcm) && (reference===pcm || absent(reference))
}

// Verify candidates against two timescales and the independent mix. Retain
// every pre-filter observation for the editor, even when the player omits it.
export function verify(raw:Note[],cleaned:Note[],pcm:Float32Array,pulses:Pulse[],reference:Signal=pcm) {
  const timing=alignment(raw,pulses)
  const ranked=sustain(settleDecay(cleaned,pcm,pulses,reference),pcm)
  const checked:Note[]=[]
  const byPitch=new Map<number,Note[]>()
  const prior=new Map<number,Note>()
  // Match by key rather than by a fixed number of intervening voices.
  const nextByPitch=new Map<number,Note>()
  const early=new Set<Note>()
  for(let i=ranked.length-1;i>=0;i--){
    const n=ranked[i],t=n.startTimeSeconds,p=n.pitchMidi
    const next=nextByPitch.get(p)
    nextByPitch.set(p,n)
    if(!next || n.lead || next.lead || (n.confidence??1)>.59 || n.durationSeconds>.145 ||
       next.startTimeSeconds-t>.165 || next.startTimeSeconds-endOf(n)>.024) continue
    const width=Math.min(next.startTimeSeconds-t-.012,n.durationSeconds,.092)
    if(width<.044)continue
    const first=band(pcm,p,t,width),body=band(pcm,p,next.startTimeSeconds,.085)
    if(body.share<.035 || first.power>=body.power*.012 || first.share>=.006)continue
    const mix=band(reference,p,t,width)
    if(mix.share>=.004)continue
    const octave=band(pcm,p+12,t,width)
    if(first.power<body.power*.009 && first.share<.003 && octave.share<.01){
      early.add(n)
      continue
    }
    // A pre-existing upper octave can mask a model pre-echo. Its
    // continuing decay is not a new pickup. Confirm the onset contrast
    // in the unseparated mix and retain any independently rising partial.
    if(t<width || octave.share<.01 || body.share<.055 || next.startTimeSeconds-t>.13)continue
    const priorOctave=band(pcm,p+12,t-width,width)
    const attack=band(reference,p,next.startTimeSeconds,.085)
    if(attack.share>.04 && mix.power<attack.power*.012 &&
       octave.power<priorOctave.power*1.65 && priorOctave.share>.02 &&
       band(reference,p+12,t,width).power<band(reference,p+12,t-width,width).power*1.65)
      early.add(n)
  }
  let pulse=0
  // Preserve the original search order while refining individual attacks.
  const anchors=ranked.filter(n=>!early.has(n)).map(({pitchMidi,startTimeSeconds})=>({pitchMidi,startTimeSeconds}))
  for(let i=0;i<ranked.length;i++){
    if(early.has(ranked[i]) || virtualBass(ranked[i],ranked,pcm,reference))continue
    const n=ranked[i],at=n.startTimeSeconds,p=n.pitchMidi
    const width=Math.min(n.durationSeconds,p<50?.17:.11)
    const body=band(pcm,p,at,width)
    const after=band(pcm,p,at+Math.min(.12,n.durationSeconds*.38),width*.8)
    const original=reference===pcm ? body : band(reference,p,at,width)
    const before=band(pcm,p,at-width,width)
    const independent=body.power>before.power*2.6 && body.share>.013
    while(pulse<pulses.length && pulses[pulse].time<at-.045) pulse++
    const hit=pulses[pulse],near=hit?.time<=at+.045
    const noise=near && hit.noise
    const dense=ranked[i+3]?.startTimeSeconds<at+.08 || (i>=3 && ranked[i-3].startTimeSeconds>at-.08)
    const threshold=(noise?.014:.006)*(dense?.55:1)
    const stable=body.share>threshold && after.share>threshold*.65
    const prev=prior.get(p)
    const confidence=n.confidence??.5
    // In direct recordings a brief detector dropout on a moving
    // fundamental can cut the note in two. Follow its phase in smaller
    // overlapping windows. A separate attack, dip or rest vetoes the join.
    // The vocal separator can interpolate across a real closure, so keep
    // this check out of the separated path.
    if(reference===pcm && prev && p>=57 && p<=84 && !near && !independent &&
       at-endOf(prev)<.095 && (at-prev.startTimeSeconds<.36 || (n.durationSeconds<.2 && at-prev.startTimeSeconds<.7)) && prev.durationSeconds>.065 &&
       n.durationSeconds>.085 && coherent(pcm,p,Math.min(at,endOf(prev)),at,'moving')) {
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · continuous pitch across dropout'
      continue
    }
    // A high model harmonic needs its own energy. Test both channels of
    // evidence, including a detuned candidate, before rejecting a prediction.
    if(p>=70 && !n.lead && confidence<.68 && body.share<.0008 && after.share<.0008 &&
       original.share<.001 && [12,19,24,28,31,36].some(d=>{
         const lower=prior.get(p-d)
         return lower && endOf(lower)>at+.035 && lower.amplitude>=n.amplitude
       }) && [-.32,.32].every(d=>band(pcm,p+d,at,width).share<.001)) continue
    if(prev && p<48 && confidence<.48 && n.durationSeconds<.28 && at-endOf(prev)<.085 &&
       before.power>body.power && band(pcm,p+12,at+.012,width).share<.018) {
      const step=ranked.slice(Math.max(0,i-5),i+6).find(m=>m!==n && m.pitchMidi<48 &&
        Math.abs(m.pitchMidi-p)<=5 && m.pitchMidi!==p && Math.abs(m.startTimeSeconds-at)<.032 &&
        (m.confidence??0)>.65)
      if(step && displacedBass(pcm,n,step)) continue
    }
    // A model can predict a bass entrance early. Require an unsupported
    // fundamental across the entire candidate and a much stronger later
    // strike on the same key. A quiet, pitched pickup stays in the score.
    if(reference===pcm && p<48 && !near && confidence<.54 && n.durationSeconds<.37 &&
       body.share<.004 && !independent) {
      const next=ranked.slice(i+1,i+20).find(m=>m.pitchMidi===p && m.startTimeSeconds<at+.42 && (m.confidence??0)>.62)
      if(next && band(pcm,p,next.startTimeSeconds,.13).share>.035) {
        const w=Math.min(.115,n.durationSeconds)
        const count=Math.ceil(n.durationSeconds/w*2)
        let supported=false
        for(let k=0;k<=count;k++){
          const start=at+(n.durationSeconds-w)*k/count
          if(band(pcm,p,start,w).share>.004 || band(pcm,p+12,start,w).share>.012) {
            supported=true
            break
          }
        }
        if(!supported) continue
      }
    }
    // The second harmonic of a struck bass key can change the envelope
    // of a held upper key. Require phase continuity through the bass dip,
    // plus evidence that the upper key kept ringing independently.
    if(reference===pcm && prev && p>=45 && p<=64 && prev.durationSeconds>.24 &&
       at-endOf(prev)<.17 && !independent && confidence<.72 &&
       ranked.slice(Math.max(0,i-8),i+9).some(k=>k.pitchMidi===p-12 && Math.abs(k.startTimeSeconds-at)<.035) &&
       band(pcm,p-12,at,.09).power>band(pcm,p-12,at-.09,.09).power*2 &&
       band(pcm,p+12,at,.105).power<band(pcm,p+12,at-.115,.105).power*2.65 &&
       coherent(pcm,p,Math.min(at,endOf(prev)),at,'octave')) {
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · sustained over bass octave'
      continue
    }
    // A brief, faint reappearance can be the continuation of a masked
    // chord. Follow the complex fundamental over the entire dropout.
    if(prev && p>=48 && p<=64 && prev.durationSeconds>.42 && confidence<.58 &&
       at-endOf(prev)<.56 && n.durationSeconds<.32 && !independent && !near &&
       coherent(pcm,p,Math.min(at,endOf(prev)),at,'masked')) {
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · continuous masked chord'
      continue
    }
    if(prev && p>=42 && p<=82 && prev.durationSeconds>.19 && confidence<.66 &&
       at-endOf(prev)<.54 && at-prev.startTimeSeconds>.16 && !independent &&
       coherent(pcm,p,Math.min(at,endOf(prev)),at)) {
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · phase through backing attack'
      continue
    }
    if(prev && at-endOf(prev)<.065 && !independent && !near && at-prev.startTimeSeconds>.09 &&
       n.durationSeconds<.21 && confidence<.64 && before.share>.04 && body.share>.04 &&
       body.power<before.power*1.18 && energy(pcm,at-.02,.04)>energy(pcm,at-.08,.06)*.55) {
      prev.durationSeconds=Math.max(endOf(prev),endOf(n))-prev.startTimeSeconds
      prev.reason='Merged · sustained partial'
      continue
    }
    // Require an independent center in *both* signals before displacing
    // a weak semitone. Avoid low-register resolution limits and unisons.
    if(p>=57 && confidence<.53 && !stable && width>=.09 && original.share<.014) {
      for(const q of [p-1,p+1]) {
        if((prior.get(q) && endOf(prior.get(q)!)>at-.06) ||
           ranked.slice(i+1,i+9).some(k=>k.pitchMidi===q && k.startTimeSeconds<endOf(n)+.06)) continue
        const other=band(pcm,q,at,width),mix=band(reference,q,at,width)
        if(other.share>Math.max(.09,body.share*7) && mix.share>Math.max(.025,original.share*4) &&
           band(pcm,q,at+.04,width).share>.065) {
          n.pitchMidi=q
          n.reason='Corrected · adjacent fundamental'
          break
        }
      }
    }
    if(!n.reason && !independent && !stable && original.share<threshold && confidence<.53) {
      const bass=[12,19,24,28,31].some(d=>{
        const lower=prior.get(p-d)
        return lower && lower.amplitude>n.amplitude*1.22 && endOf(lower)>=endOf(n)-.08 &&
          lower.startTimeSeconds>at-.125
      })
      if((bass || noise) && n.durationSeconds<.24 && after.share<threshold) continue
    }
    const evidence=(stable?.13:0)+(independent?.08:0)+(original.share>threshold?.06:0)
    n.confidence=clamp(confidence*.77+evidence,0,1)
    n.reason??=n.confidence<.5 ? 'Uncertain · weak or masked fundamental' :
      independent ? 'Accepted · independent attack' : 'Accepted · sustained pitch'
    // Apply only a consensus offset with a matching *local* transient.
    const shift=timing.offset+at*timing.slope
    if(Math.abs(shift)>.016 && Math.abs(shift)<.085 && (!near || Math.abs(hit.time-at)>.015)) {
      const target=at+shift
      if(target>=0 && target<endOf(n)-.06 && target>=(prev?endOf(prev):0) &&
         pulses.slice(Math.max(0,pulse-2),pulse+4).some(h=>!h.noise && Math.abs(h.time-target)<.014) &&
         band(pcm,n.pitchMidi,target,.055).share>.025 &&
         energy(pcm,target,.035)>energy(pcm,target-.035,.035)*1.6) {
        n.startTimeSeconds=target
        n.durationSeconds-=shift
        n.reason='Corrected · aligned transient'
      }
    }
    const preceding=prior.get(n.pitchMidi)
    const earliest=preceding?endOf(preceding):0
    let start=measuredAttack(pcm,n,earliest)
    if(Math.abs(start-at)<.007)start=chordEntrance(pcm,n,anchors,earliest)
    // A steep rise out of silence is better localized in the broadband
    // signal. Confirm the particular chord member in the first 40 ms.
    if(Math.abs(start-at)<.007 && n.durationSeconds>.16) {
      for(let k=Math.max(0,pulse-1);k<pulses.length && pulses[k].time<=at+.033;k++){
        const h=pulses[k],t=h.time
        if(h.noise || h.strength<7 || t<at-.068 || t<earliest || t<.04 ||
          energy(pcm,t-.04,.036)>energy(pcm,t,.04)*.002) continue
        const early=band(pcm,n.pitchMidi,t,.04),later=band(pcm,n.pitchMidi,t+.027,.07)
        if(early.share>.016 && later.share>.012 && early.power>later.power*.11) {
          start=t
          break
        }
      }
    }
    if(Math.abs(start-n.startTimeSeconds)>.006 && band(pcm,n.pitchMidi,start,.064).share>.015) {
      n.durationSeconds=endOf(n)-start
      n.startTimeSeconds=start
      n.reason='Corrected · measured pitch rise'
    }
    // A short model boundary can split the decay behind one hammer.
    // Keep both in Full. Mark the precise earlier onset for Natural only
    // when neither the instrument nor the original has another rise.
    const priorKey=prior.get(n.pitchMidi)
    if(priorKey && !independent && !n.lead && !priorKey.lead &&
       n.startTimeSeconds-priorKey.startTimeSeconds<.12 &&
       Math.abs(n.startTimeSeconds-endOf(priorKey))<.019 &&
       (!near || Math.abs(hit.time-n.startTimeSeconds)>.021)){
      const t=n.startTimeSeconds, p=n.pitchMidi
      const sustained=(x:Signal)=>{
        const early=band(x,p,t-.062,.054)
        const edge=band(x,p,t-.027,.054)
        const late=band(x,p,t+.009,.054)
        return early.share>.002 && late.share>.001 && late.power<early.power*1.65 &&
          edge.power>Math.min(early.power,late.power)*.44
      }
      if(sustained(pcm) && (pcm===reference || sustained(reference)))
        n.continuationOf=priorKey.startTimeSeconds
    }
    prior.set(n.pitchMidi,n)
    checked.push(n)
  }
  const result=reviewAttacks(checked,pcm,reference)
  if(reference===pcm){
    const last=new Map<number,Note>()
    const candidates=raw.slice().sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
    for(const n of result){
      const t=n.startTimeSeconds,p=n.pitchMidi
      const prev=last.get(p)
      const earliest=prev?endOf(prev):0
      const hints:number[]=[]
      for(let j=lowerBound(candidates,Math.max(earliest,t-.22));j<candidates.length;j++){
        const fragment=candidates[j]
        if(fragment.startTimeSeconds>t-.05)break
        if(fragment.pitchMidi===p && fragment.durationSeconds<.105 &&
           (fragment.confidence??0)>.58)hints.push(fragment.startTimeSeconds)
      }
      if(n.durationSeconds>.36 && p<=67){
        for(let j=lowerBound(anchors,Math.max(earliest,t-.85));j+1<anchors.length;j++){
          const at=anchors[j].startTimeSeconds
          if(t-at<.14)break
          if(anchors[j+1].startTimeSeconds-at<.038 && anchors[j+1].pitchMidi!==anchors[j].pitchMidi)
            hints.push(at)
        }
      }
      last.set(p,n)
      for(const hint of hints){
        const start=attackPrefix(pcm,n,hint,earliest)
        if(start===undefined)continue
        n.durationSeconds=endOf(n)-start
        n.startTimeSeconds=start
        n.reason='Corrected · continuous rise before detector fragment'
        break
      }
      if(n.startTimeSeconds!==t)continue
      const start=gradualAttack(pcm,n,prev)
      if(start===undefined)continue
      // A repeat can share a detector boundary. Only trim that key if
      // the measured valley is inside its very last frames.
      if(prev && start<earliest){
        if(earliest-start>.06 || prev.lead || prev.continuationOf!==undefined)continue
        prev.durationSeconds=start-prev.startTimeSeconds
      }
      n.durationSeconds=endOf(n)-start
      n.startTimeSeconds=start
      n.reason='Corrected · gradual pitch rise'
    }
    result.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  }
  // Rare, quiet short strikes can be lost at the amplitude gate. Require
  // an isolated attack, a stable tone and a real release in both views.
  for(const n of result) {
    const list=byPitch.get(n.pitchMidi)??[]
    list.push(n);byPitch.set(n.pitchMidi,list)
  }
  for(const list of byPitch.values()) list.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const counts:Record<string,number>={}
  for(const n of raw){
    const at=n.startTimeSeconds,p=n.pitchMidi
    const list=byPitch.get(p)??[]
    const index=lowerBound(list,at-.075)
    const prev=list[index-1],next=list[index]
    if(next && next.startTimeSeconds<=at+.075) n.reason=next.reason
    else if(prev && endOf(prev)>at) n.reason='Merged · held key'
    else if(p>=55 && p<=87 && n.durationSeconds>=.058 && n.durationSeconds<.12 &&
      (!next || next.startTimeSeconds>endOf(n)+.04) && (!prev || endOf(prev)<at-.06) &&
      band(pcm,p,at,n.durationSeconds).share>.56 && band(reference,p,at,n.durationSeconds).share>.26 &&
      energy(pcm,at,.05)>4*Math.max(1e-8,energy(pcm,at-.05,.05),energy(pcm,endOf(n),.05))) {
      n.reason='Recovered · isolated short tone'
      const recovered={...n,confidence:.63}
      result.push(recovered);list.splice(index,0,recovered);byPitch.set(p,list)
    } else n.reason='Rejected · insufficient independent support'
    const reason=n.reason?.split(' · ')[0]??'Accepted'
    counts[reason]=(counts[reason]??0)+1
  }
  result.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
  return {result,audit:{counts,timing}}
}

// Keep acoustic level separate from model salience. Compare within
// register so the level of the bass cannot set the touch of the treble.
export function measureTouch(notes:Note[],pcm:Float32Array){
  const groups:Note[][]=[[],[],[]]
  for(const n of notes){
    const p=n.pitchMidi,t=n.startTimeSeconds
    const width=Math.min(n.durationSeconds*.8,p<48?.16:.095)
    const body=band(pcm,p,t+.012,width)
    if(body.share<.006 || body.power<1e-10)continue
    n.sourceLevel=Math.sqrt(body.power)
    groups[p<48?0:p<65?1:2].push(n)
    if(n.durationSeconds<.17)continue
    const edge=band(pcm,p,endOf(n)-width,width)
    const tail=band(pcm,p,endOf(n)+.012,width)
    // Rising energy after release is more likely a different attack.
    if(edge.share>.006 && tail.share>.001 && tail.power<edge.power &&
       edge.power>body.power*.018)n.decayRatio=Math.sqrt(tail.power/edge.power)
  }
  for(const group of groups){
    group.sort((a,b)=>a.sourceLevel!-b.sourceLevel!)
    const strong=group[Math.floor(.9*group.length)]?.sourceLevel
    for(const n of group){
      if(strong && group.length>=5)n.sourceLevel=n.sourceLevel!/strong
      else delete n.sourceLevel
    }
  }
}
