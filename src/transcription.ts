import {hann} from './window.ts'
import { transients, type Pulse } from './evidence.ts'
import { clamp, endOf, lowerBound } from './music.ts'
import type { Note } from './music.ts'
import { clean } from './arrange.ts'

export const sampleRate = 22050
const hop = 256
const segmentSamples = sampleRate * 2 - hop
const segmentStride = segmentSamples - 30 * hop
const usableFrames = 172 - 30

// Basic Pitch removes 15 frames at each edge of its two-second windows.
// Map the actual window stride back to audio samples to avoid gradual drift.
export function frameTime(frame: number) {
  return (Math.floor(frame / usableFrames) * segmentStride + (frame % usableFrames) * hop) / sampleRate
}

// Check each block before downmixing. Out-of-phase stereo can otherwise
// cancel the entire melody. Smooth transitions keep block edges inaudible
// to the onset detector, including transitions into and out of silence.
export function monoForPitch(left: Float32Array, right?: Float32Array) {
  const pcm = new Float32Array(left.length)
  let mix = .5, peak = 0, previous = 0, highpass = 0
  for (let start = 0; start < left.length; start += 2048) {
    const end = Math.min(left.length, start + 2048)
    let target = .5
    if (right) {
      let l = 0, r = 0, cross = 0
      for (let i = start; i < end; i++) {
        l += left[i] ** 2
        r += right[i] ** 2
        cross += left[i] * right[i]
      }
      if (l + r < 1e-9) target = mix
      else if (2 * cross < -.65 * (l+r)) {
        target = l>1.12*r ? 1 : r>1.12*l ? 0 : mix>=.5 ? 1 : 0
      } else if (2*cross < -.52*(l+r)) target=mix
    }
    if (!start) mix = target
    for (let i = start; i < end; i++) {
      mix += (target - mix) * .015
      const x = right ? left[i] * mix + right[i] * (1-mix) : left[i]
      highpass = x - previous + .994 * highpass
      previous = x
      pcm[i] = highpass
      peak = Math.max(peak,Math.abs(highpass))
    }
  }
  if (peak > .0005 && peak < .5) {
    const gain = Math.min(12,.75/peak)
    for (let i=0; i<pcm.length; i++) pcm[i] *= gain
  }
  return pcm
}

type Candidate = Note & { onset: number, peak: number }
export type Detection = {
  pitchMidi: number, startFrame: number, durationFrames: number, amplitude: number
}

export function candidate(raw: Detection, frames: ArrayLike<number>[], onsets: ArrayLike<number>[],
  offset: number, length: number): Candidate | undefined {
  const col = raw.pitchMidi - 21
  const at = offset + frameTime(raw.startFrame)
  const until = Math.min(length,offset + frameTime(raw.startFrame + raw.durationFrames))
  if (until <= Math.max(at,0) || at >= length || at < -.08) return
  let onset = 0, peak = 0
  for (let f = Math.max(0,raw.startFrame-2); f < Math.min(frames.length,raw.startFrame+raw.durationFrames); f++) {
    if (f <= raw.startFrame+3) onset = Math.max(onset,onsets[f][col])
    if (f >= raw.startFrame) peak = Math.max(peak, frames[f][col])
  }
  const startTimeSeconds = Math.max(0,at)
  return { pitchMidi:raw.pitchMidi, startTimeSeconds, durationSeconds:until-startTimeSeconds,
    amplitude:clamp(raw.amplitude,0,1), onset, peak }
}

// One estimate can drift just across a 30-second block boundary in the
// second pass. Accept a new, well-supported onset even if the prior tail rings.
export function joinWindow(last:Candidate, next:Candidate, boundary:number, contextStart:number) {
  const at=next.startTimeSeconds
  if (next.pitchMidi!==last.pitchMidi || endOf(last)<at-.04) return false
  const duplicate=Math.abs(at-last.startTimeSeconds)<.045
  const cropped=at<boundary && (at<=contextStart+.08 || at<=last.startTimeSeconds)
  const continuation=at<boundary+.04 && next.onset<.44
  if (!duplicate && !cropped && !continuation) return false
  last.durationSeconds=Math.max(endOf(last),endOf(next))-last.startTimeSeconds
  last.peak=Math.max(last.peak,next.peak)
  return true
}

// Compare narrow-band energy at the detected fundamental with the broadband
// signal. A Hann window prevents nearby overtones leaking into the estimate.
function tonalSupport(pcm: Float32Array, n: Note) {
  const hz = 440 * 2 ** ((n.pitchMidi-69)/12)
  const sample = Math.floor(n.startTimeSeconds*sampleRate)
  const count = Math.min(pcm.length-sample, Math.floor(sampleRate * Math.min(n.durationSeconds,clamp(10/hz,.08,.17))))
  const taper=hann(count)
  const coeff = 2 * Math.cos(2*Math.PI*hz/sampleRate)
  let a = 0, b = 0, power = 0
  for (let i=0;i<count;i++) {
    const x = pcm[sample+i] * taper[i]
    const v = x + coeff*a - b
    b = a
    a = v
    power += x*x
  }
  return power < 1e-10 ? 0 : Math.max(0,a*a+b*b-coeff*a*b) * 3/(count*power)
}

// Snap only to an unambiguous local energy rise, never a global tempo grid.
// This corrects blurred attacks while leaving rubato and rolled chords intact.
function attackTime(pcm: Float32Array, note: Candidate) {
  const estimate=note.startTimeSeconds
  const step = 110
  const center = Math.round(estimate*sampleRate)
  const energy = new Float64Array(23)
  for (let j=0; j<energy.length; j++) {
    const i = center+(j-12)*step
    for (let k=Math.max(0,i); k<Math.min(i+step,pcm.length); k++) energy[j] += pcm[k]**2
  }
  let best = 0, target = estimate
  for (let j=3;j<energy.length-2;j++) {
    const before = energy[j-1]+energy[j-2]+energy[j-3]
    const after = energy[j]+energy[j+1]+energy[j+2]
    const jump = (after-before) * (1 - Math.abs(j-12)*.052)
    if (after > 4*before + 1e-9 && jump > best) {
      best = jump
      target = Math.max(0,(center+(j-12)*step)/sampleRate)
    }
  }
  if (target===estimate) return estimate
  // A snare can dominate the broadband envelope just before a quieter note.
  // Require a pitched body immediately after the proposed attack.
  const distance=Math.abs(target-estimate)
  const probe={...note,startTimeSeconds:target,durationSeconds:Math.min(.026,distance+.008)}
  if (tonalSupport(pcm,probe)<.045 || (distance>.020 && note.onset>=.44)) return estimate
  return target
}

function freshAttack(pcm:Float32Array, at:number, prior:number) {
  const bin=Math.round(.006*sampleRate)
  const start=Math.floor(at*sampleRate)
  let floor=Infinity, peak=0
  for (let j=-4;j<4;j++) {
    let power=0
    for (let i=Math.max(0,start+j*bin);i<Math.min(pcm.length,start+(j+1)*bin);i++) power+=pcm[i]**2
    if (j<0) floor=Math.min(floor,power)
    else peak=Math.max(peak,power)
  }
  return at-prior>.028 && peak>floor*3+1e-7
}

// A short detection an octave above a held note can be its harmonic. Look
// both before and after the proposed release. An overtone stays in proportion
// to its parent. A separately struck high key typically decays independently.
function removePartialTails(notes: Note[], pcm: Float32Array) {
  return notes.filter((n,i) => {
    if (n.durationSeconds > .26 || (n.confidence ?? 0)>.87) return true
    let first = i
    while (first > 0 && n.startTimeSeconds-notes[first-1].startTimeSeconds < .035) first--
    for (let j=first; j<notes.length && notes[j].startTimeSeconds-n.startTimeSeconds < .035; j++) {
      const lower = notes[j]
      if (![12,19,24,28,31].includes(n.pitchMidi-lower.pitchMidi) ||
        endOf(lower)-endOf(n) < .2 || lower.durationSeconds < n.durationSeconds*2.4) continue
      const strength = (pitchMidi:number, startTimeSeconds:number) =>
        tonalSupport(pcm,{...n,pitchMidi,startTimeSeconds,durationSeconds:.09})
      const a = Math.max(n.startTimeSeconds,lower.startTimeSeconds)
      const b = endOf(n)+.04
      const top = strength(n.pitchMidi,a), base = strength(lower.pitchMidi,a)
      if (base < .045 || top > .29*base) continue
      const late = strength(n.pitchMidi,b), body = strength(lower.pitchMidi,b)
      if (body > .035 && top > 0) {
        const relative = (late/body)/(top/base)
        if (relative > .48 && relative < 1.85) return false
      }
    }
    return true
  })
}

// A low string can cross the model threshold many times during one sustain.
// Compare its complex amplitude on both sides of the split. The phase reference
// is the proposed attack, so a sustained tone should agree across both windows.
function newAttack(pcm: Float32Array, midi: number, time: number, gap:number) {
  const hz = 440 * 2 ** ((midi-69)/12)
  const center = Math.round(time*sampleRate)
  // Longer windows smear consecutive hammer strikes in the lowest octave.
  const size = Math.round((midi>=48 ? .08 : clamp(3/hz,.047,.066))*sampleRate)
  if (center < size || center+size > pcm.length) return true
  const taper=hann(size)
  function measure(multiple:number, offset:number) {
    const step = 2*Math.PI*hz*multiple/sampleRate
    const dx = Math.cos(step), dy = Math.sin(step)
    let x = Math.cos(step*offset), y = Math.sin(step*offset)
    let re = 0, im = 0, power = 0
    for (let i=0; i<size; i++) {
      const sample = pcm[center+offset+i] * taper[i]
      re += x*sample
      im += y*sample
      power += sample*sample
      const next = x*dx-y*dy
      y = y*dx+x*dy
      x = next
    }
    return { re, im, power, energy:re*re+im*im }
  }
  const before = measure(1,-size), after = measure(1,0)
  if (midi>=48 && gap>.025) {
    // For a longer model dropout, require the fundamental to continue
    // through the entire missing interval, including both boundaries.
    const missing=Math.round(sampleRate*gap)
    if(center<missing+size) return true
    let previous=measure(1,-missing-size)
    const steps=Math.ceil((missing+size)/(size/3))
    for(let i=1;i<=steps;i++){
      const current=measure(1,-Math.round((missing+size)*(1-i/steps)))
      if(previous.energy<.004*size*previous.power+1e-9 ||
         current.energy<.004*size*current.power+1e-9 ||
         current.energy<.52*previous.energy || current.energy>1.45*previous.energy ||
         current.re*previous.re+current.im*previous.im<.93*Math.sqrt(current.energy*previous.energy)) return true
      previous=current
    }
    return false
  }
  if (midi>=48) {
    // Midrange chord tones need positive continuity evidence. The windows
    // span several periods of nearby pitches to limit cross-talk.
    const aligned=before.re*after.re+before.im*after.im
    const middle=measure(1,-Math.floor(size/2))
    return before.energy < .005*size*before.power+1e-9 ||
      after.energy < .005*size*after.power+1e-9 ||
      after.energy > 1.7*before.energy || after.energy < .4*before.energy ||
      middle.energy < .52*Math.min(before.energy,after.energy) ||
      aligned < .88*Math.sqrt(before.energy*after.energy)
  }
  if (gap > .035) {
    // Bridge a detector dropout only if the same partial is audible and
    // phase-coherent across the entire gap. A quiet rest must stay a rest.
    const missing = Math.round(gap*sampleRate)
    if (center < missing+size) return true
    const initial = measure(1,-missing-size)
    let previous = initial
    const steps = Math.ceil((missing+size)/(size/2))
    for (let k=1; k<=steps; k++) {
      const current = k===steps ? after : measure(1,-Math.round((missing+size)*(1-k/steps)))
      if (current.energy < .012*size*current.power + 1e-8 ||
          current.energy < .12*initial.energy ||
          current.re*previous.re+current.im*previous.im <
            .75*Math.sqrt(current.energy*previous.energy)) return true
      previous = current
    }
  }
  const clear = after.energy > .004*size*after.power + 1e-9
  if (clear && after.energy > 2.3*before.energy) return true
  const reset = before.re*after.re+before.im*after.im <
    .35*Math.sqrt(before.energy*after.energy)
  if (clear && reset && after.energy > .52*before.energy) return true
  // A bass with a weak fundamental often has a much clearer second partial.
  // Require both bands to rise when the fundamental itself is steady.
  if (clear && after.energy < 1.2*before.energy) return false
  const harmonic = measure(2,0)
  return harmonic.energy > .006*size*harmonic.power + 1e-9 &&
    harmonic.energy > 3*measure(2,-size).energy
}

export function stabilizeBass(notes: Note[], pcm: Float32Array) {
  const result: Note[] = []
  const latest = new Map<number,{note:Note, onset:number}>()
  for (const n of notes) {
    const pitch = n.pitchMidi, at = n.startTimeSeconds
    if (pitch >= 48) { result.push(n); continue }
    const last = latest.get(pitch)
    // Compare with the last fragment, not the start of a long merged note.
    // Keep rests, deliberate rhythmic repeats and all independent chord tones.
    const gap = last ? at-endOf(last.note) : Infinity
    if (last && gap <= .18 &&
        (at-last.onset < .205 || n.durationSeconds < .14 || (gap > .035 && n.durationSeconds < .2)) &&
        !newAttack(pcm,pitch,at,gap)) {
      const held = last.note
      held.durationSeconds = Math.max(endOf(held),endOf(n))-held.startTimeSeconds
      held.amplitude = Math.max(held.amplitude,n.amplitude)
      if (n.confidence !== undefined) held.confidence = Math.max(held.confidence ?? 0,n.confidence)
      last.onset = at
      continue
    }
    const note = {...n}
    latest.set(pitch,{note,onset:at})
    result.push(note)
  }
  return result
}

// Work only on separated audio. MIDI files and manual edits retain every
// attack. A short, broadband onset alone is insufficient evidence of a key.
function unpitched(n:Note, pcm:Float32Array, support:number) {
  return n.durationSeconds<.16 && support<.012 &&
    tonalSupport(pcm,{...n,pitchMidi:n.pitchMidi+12})<.015
}

// A weak octave that follows the bass envelope and phase throughout
// a long note is likely a partial. Keep independent octaves, even quiet
// ones, if the two attacks, releases or decays diverge.
function lockedOctave(n:Note, bass:Note, pcm:Float32Array) {
  const start=Math.max(n.startTimeSeconds,bass.startTimeSeconds)
  const duration=Math.min(endOf(n),endOf(bass))-start
  if (duration<.4 || Math.abs(endOf(n)-endOf(bass))>.16) return false
  const size=Math.round(.1*sampleRate)
  const omega=2*Math.PI*440*2**((bass.pitchMidi-69)/12)/sampleRate
  const taper=hann(size)
  let ratio=0, phase=0
  for (let frame=0;frame<4;frame++) {
    const offset=Math.round((start+.012+frame*(duration-.13)/3)*sampleRate)
    if (offset+size>pcm.length) return false
    let x=0,y=0,u=0,v=0,power=0
    for (let j=0;j<size;j++) {
      const s=pcm[offset+j]*taper[j]
      const c=Math.cos(omega*j), d=Math.sin(omega*j)
      x+=s*c
      y+=s*d
      u+=s*(2*c*c-1)
      v+=s*2*c*d
      power+=s*s
    }
    const base=x*x+y*y, top=u*u+v*v
    if (base<.06*size*power+1e-8 || top<.002*base || top>.14*base) return false
    const angle=Math.atan2(v,u)-2*Math.atan2(y,x)
    if (!frame) { ratio=top/base; phase=angle }
    else if(Math.cos(angle-phase)<.94 || Math.abs(top/base/ratio-1)>.36) return false
  }
  return true
}

function removeLockedOctaves(notes:Note[],pcm:Float32Array) {
  return notes.filter((n,i)=>{
    if (n.lead || n.pitchMidi>59 || n.pitchMidi<33 || n.durationSeconds<.4) return true
    let first=i
    while(first>0 && n.startTimeSeconds-notes[first-1].startTimeSeconds<.045) first--
    for(let j=first;j<notes.length && notes[j].startTimeSeconds-n.startTimeSeconds<.045;j++){
      const bass=notes[j]
      if (!bass.lead && bass.pitchMidi===n.pitchMidi-12 && lockedOctave(n,bass,pcm)) return false
    }
    return true
  })
}

// A center vocal can attenuate a held instrument in the separated mix.
// Use the original stereo difference only as a second continuity check.
// It cannot add a pitch or suppress an attack on a mono recording.
export function stereoEvidence(left:Float32Array, right:Float32Array) {
  let energy=0, difference=0
  for(let i=0;i<left.length;i+=8){
    energy+=left[i]**2+right[i]**2
    difference+=(left[i]-right[i])**2
  }
  if (difference<.0005*energy+1e-9) return
  const side=new Float32Array(left.length)
  for(let i=0;i<side.length;i++) side[i]=left[i]-right[i]
  return side
}

// A kick drum may cross several bass keys on the way down. Test how
// steadily the low fundamental rotates against the claimed MIDI frequency.
// A real sub-bass can be almost a sine wave, so do not require harmonics.
function pitchedBass(n:Note,pcm:Float32Array) {
  if(n.pitchMidi>=36 || n.lead || n.confidence===undefined) return true
  if(n.confidence<.315 && tonalSupport(pcm,n)<.009) return false
  const hz=440*2**((n.pitchMidi-69)/12)
  const start=Math.floor(n.startTimeSeconds*sampleRate)
  const size=Math.round(.085*sampleRate), stride=Math.round(.035*sampleRate)
  const span=Math.min(pcm.length-start,Math.round(sampleRate*clamp(n.durationSeconds+.045,.16,.37)))
  const omega=2*Math.PI*hz/sampleRate
  const taper=hann(size)
  let lastX=0,lastY=0,prior=0,stable=0,longest=0
  for(let offset=0;offset+size<=span;offset+=stride){
    let x=0,y=0,power=0
    for(let j=0;j<size;j++){
      const s=pcm[start+offset+j]*taper[j]
      const angle=(j+offset)*omega
      x+=s*Math.cos(angle)
      y+=s*Math.sin(angle)
      power+=s*s
    }
    const magnitude=x*x+y*y
    const turn=Math.abs(Math.atan2(y*lastX-x*lastY,x*lastX+y*lastY))
    const limit=omega*stride*.045
    if(prior>1e-8 && magnitude>.004*size*power+1e-9 && turn<limit &&
       magnitude>.13*prior && magnitude<6*prior) stable++
    else stable=0
    longest=Math.max(longest,stable)
    lastX=x
    lastY=y
    prior=magnitude
  }
  if(longest>=2 || (longest===1 && n.durationSeconds<.13)) return true
  // Keep bass with a weak or missing fundamental when the upper partials
  // sustain independently of the kick transient.
  const probe={...n,startTimeSeconds:n.startTimeSeconds+.04}
  return tonalSupport(pcm,{...probe,pitchMidi:n.pitchMidi+12})>.035 &&
    tonalSupport(pcm,{...probe,pitchMidi:n.pitchMidi+19.02})>.012
}

// Follow a fading chord beyond a premature model release only while the
// partial is phase-continuous. Never fill a rest or move a later attack.
function restoreReleases(notes:Note[],pcm:Float32Array,joined:Set<Note>) {
  const next=new Map<number,number>()
  const result:Note[]=[]
  const lastAttack=notes.reduce((t,n)=>Math.max(t,n.startTimeSeconds),0)
  for(let i=notes.length-1;i>=0;i--){
    const n=notes[i],p=n.pitchMidi, end=endOf(n)
    // A long key of the closing chord may fade far below its release level.
    const closing=n.durationSeconds>.8 && lastAttack-n.startTimeSeconds<.25
    // Bass and sustained inner parts can remain periodic far past a
    // model dropout. Bound the search by the next actual attack.
    const inner=p>=48 && p<65 && n.durationSeconds>.42
    const follow=closing ? 2.5 : p<48 ? .64 : inner ? 1.25 : .28
    const limit=Math.min(next.get(p)??Infinity,pcm.length/sampleRate,end+follow)
    next.set(p,n.startTimeSeconds)
    if((joined.has(n) && !closing) || n.lead || n.confidence===undefined || p<27 || p>84 || n.durationSeconds<(p<48?.095:.115) ||
       limit-end<.05 || tonalSupport(pcm,n)<(inner||closing?.008:.025)) {result.push(n);continue}
    const size=Math.round(sampleRate*Math.min(n.durationSeconds,p<48 ? .115 : p<65 ? .105 : .075))
    const hz=440*2**((p-69)/12), w=2*Math.PI*hz/sampleRate
    const stride=Math.round(sampleRate*.04)
    const start=Math.round(end*sampleRate)-size
    if(start<0) {result.push(n);continue}
    let lastX=0,lastY=0,prior=0,initial=0,until=end,weak=0
    const taper=hann(size)
    const cx=Math.cos(w),cy=Math.sin(w)
    for(let pos=start;pos+size<=limit*sampleRate;pos+=stride) {
      let x=0,y=0,power=0,c=Math.cos(w*pos),s=Math.sin(w*pos)
      for(let j=0;j<size;j++) {
        const v=pcm[pos+j]*taper[j]
        x+=c*v
        y+=s*v
        power+=v*v
        const a=c*cx-s*cy
        s=s*cx+c*cy
        c=a
      }
      const value=x*x+y*y
      // A loud overlying voice can mask a real partial. Require a
      // coherent run over several hops for extensions at this lower SNR.
      if(value<(inner?.00038:.006)*size*power+1e-8) break
      if(value<.006*size*power) weak++
      if(pos===start) initial=value
      else if(value<(closing?.008:inner?.032:follow>.28?.078:.13)*initial || value<(inner?.235:.34)*prior || value>1.65*prior ||
              x*lastX+y*lastY<(inner?.74:.86)*Math.sqrt(value*prior)) break
      lastX=x
      lastY=y
      prior=value
      until=Math.max(until,(pos+.76*size)/sampleRate)
    }
    result.push(until-end>(weak?.115:.045) ? {...n,durationSeconds:until-n.startTimeSeconds} : n)
  }
  return result.reverse()
}

// A moving fundamental can rotate significantly between the two long
// phase windows. Check shorter overlapping windows for a steady amplitude
// and small incremental phase changes before joining a vibrato split.
function continuousTone(pcm:Float32Array,pitch:number,at:number) {
  const w=2*Math.PI*440*2**((pitch-69)/12)/sampleRate
  const center=Math.round(at*sampleRate), width=384
  if(center<2*width || center+2*width>pcm.length) return false
  let low=Infinity, high=0, u=0,v=0
  for(let k=-2;k<=2;k++) {
    let a=0,b=0,power=0
    for(let j=-width;j<width;j++) {
      const offset=k*width/2+j
      const x=pcm[center+offset]*(.5+.5*Math.cos(Math.PI*j/width))
      a+=Math.cos(w*offset)*x
      b+=Math.sin(w*offset)*x
      power+=x*x
    }
    const energy=a*a+b*b
    if(energy<.06*width*power+1e-8 || (k>-2 && a*u+b*v<.68*Math.sqrt(energy*(u*u+v*v)))) return false
    u=a
    v=b
    low=Math.min(low,energy)
    high=Math.max(high,energy)
  }
  return low>.61*high
}

export function stabilizeChords(notes:Note[],pcm:Float32Array,review=false,side?:Float32Array) {
  const result:Note[]=[]
  const last=new Map<number,{note:Note, at:number}>()
  const joined=new Set<Note>()
  for(const n of notes) {
    const p=n.pitchMidi, at=n.startTimeSeconds
    if(review && !n.lead && n.confidence!==undefined && n.durationSeconds<.16 &&
       unpitched(n,pcm,tonalSupport(pcm,n))) continue
    if(p<48 || p>84 || n.lead) { result.push(n); continue }
    const prev=last.get(p)
    const gap=prev ? at-endOf(prev.note) : Infinity
    // A detector sometimes anticipates the next bass note with a short
    // fragment that only contains leakage from the preceding chord.
    if(prev && gap<=.025 && prev.note.durationSeconds<.13 && n.durationSeconds>.2 &&
       tonalSupport(pcm,prev.note)<.025 && tonalSupport(pcm,n)>.16 &&
       tonalSupport(pcm,{...prev.note,pitchMidi:p+12})<.065) {
      prev.note.durationSeconds=0
    } else if(prev && gap<=.32 &&
       (at-prev.at<.27 || gap>.025 || n.durationSeconds<.14 || (n.confidence??1)<.69) &&
       (!newAttack(pcm,p,at,gap) ||
         (p>=60 && gap<.018 && at-prev.at<.31 && continuousTone(pcm,p,at)) ||
         (side && prev.note.durationSeconds>=.14 && n.durationSeconds>=.14 &&
          tonalSupport(side,prev.note)>.055 && tonalSupport(side,n)>.055 &&
          !newAttack(side,p,at,gap)))) {
      const held=prev.note
      joined.add(held)
      held.durationSeconds=Math.max(endOf(held),endOf(n))-held.startTimeSeconds
      held.amplitude=Math.max(held.amplitude,n.amplitude)
      if(n.confidence!==undefined) held.confidence=Math.max(held.confidence??0,n.confidence)
      prev.at=at
      continue
    }
    const note={...n}
    last.set(p,{note,at})
    result.push(note)
  }
  const confirmed=result.filter(n=>n.durationSeconds>0 && pitchedBass(n,pcm))
  return restoreReleases(removeLockedOctaves(confirmed,pcm),pcm,joined)
}

// Long ringing chords have beating partials. Their local phases can
// diverge even though no new hammer was heard. Require a strong onset,
// sustained energy, a falling envelope and multiple recurring detections.
// A fresh broadband attack, a rest or an independently rising tone ends it.
export function ringingChords(notes:Note[],pcm:Float32Array,pulses:Pulse[]) {
  const keys=notes.map(n=>({...n}))
  const rms=(time:number,width=.11)=>{
    const a=Math.max(0,Math.round(time*sampleRate)), b=Math.min(pcm.length,a+Math.round(width*sampleRate))
    let sum=0
    for(let i=a;i<b;i++) sum+=pcm[i]**2
    return Math.sqrt(sum/Math.max(1,b-a))
  }
  const energy=(n:Note,at:number)=>tonalSupport(pcm,{...n,startTimeSeconds:at,durationSeconds:.11})*rms(at)**2
  for(let i=0;i<pulses.length;i++) {
    const pulse=pulses[i], at=pulse.time
    if(pulse.strength<7) continue
    let j=i+1
    while(j<pulses.length && pulses[j].strength<3) j++
    const until=Math.min(at+8,pcm.length/sampleRate,pulses[j]?.time??Infinity)
    if(until-at<1.65) continue
    const first=rms(at,.3),last=rms(until-.32,.29)
    if(first<.015 || last>first*.57) continue
    let continuous=true,prev=first
    for(let t=at+.22;t<until-.12;t+=.12) {
      const v=rms(t,.12)
      if(v<first*.012 || v>prev*2 || v>first*1.75) {continuous=false;break}
      prev=v
    }
    if(!continuous) continue
    const from=lowerBound(keys,Math.max(0,at-.065))
    const end=lowerBound(keys,until-.055)
    const cluster=keys.slice(from,end).filter(n=>!n.lead)
    if(cluster.length<5 || new Set(cluster.map(n=>n.pitchMidi)).size<2) continue
    const voices=new Map<number,Note>()
    for(const n of cluster) {
      const start=n.startTimeSeconds
      const attack=Math.max(energy(n,at+.015),energy(n,at+.12))
      if(attack<first*first*.004) continue
      const value=energy(n,start)
      if(start-at>.1 && value>attack*4) continue
      const held=voices.get(n.pitchMidi)
      // A new bass stroke may be masked in the full-band envelope by
      // sustained upper keys. Check the low partial independently before
      // merging two substantial notes, allowing for uncertain onset times.
      const bassStroke=held && n.pitchMidi<48 && held.durationSeconds>.28 &&
        n.durationSeconds>.24 && value>attack*.1 &&
        [-.025,0,.025].some(delta=>newAttack(pcm,n.pitchMidi,start+delta,start-endOf(held)))
      if(held && !bassStroke && start-endOf(held)<.34 && value<attack*3.5) {
        held.durationSeconds=Math.max(endOf(n),endOf(held))-held.startTimeSeconds
        n.durationSeconds=0
      } else {
        // A quieter partial may cross the detector threshold only towards
        // the end. Do not strike it there if it was stronger at onset, is
        // already ringing before the detection, and has no independent rise.
        if(!held && start-at>1 && attack>value*3 && energy(n,start-.15)>value*.28 &&
           (n.confidence??1)<.68 && !pulses.slice(i+1,j).some(p=>p.strength>2.6 && Math.abs(p.time-start)<.06)) {
          n.durationSeconds=0
          continue
        }
        if(!held && start-at>.08 && start-at<.8 && attack>first*first*.025) {
          n.durationSeconds=endOf(n)-at
          n.startTimeSeconds=at
        }
        voices.set(n.pitchMidi,n)
      }
    }
    // Very quiet pre-echo followed by the same much louder key.
    if(rms(at-.28,.22)<first*.1) {
      for(let k=from-1;k>=0 && keys[k].startTimeSeconds>=at-.42;k--) {
        const n=keys[k]
        if(!n.lead && voices.has(n.pitchMidi) && (n.confidence??1)<.6 && n.durationSeconds<.42 &&
          endOf(n)<at+.065 && rms(n.startTimeSeconds,Math.min(.085,at-n.startTimeSeconds-.015))<.1*first) n.durationSeconds=0
      }
    }
  }
  return keys.filter(n=>n.durationSeconds>0).sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)
}

export function refine(candidates: Candidate[], pcm: Float32Array, mixed=false, side?:Float32Array, pulses:Pulse[]=transients(pcm,sampleRate),
    key?:{root:number,minor:boolean}) {
  let pulse=0
  const scale=key && (key.minor ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11]).map(i=>(key.root+i)%12)
  const attacks = new Set<Note>()
  const prior = new Map<number, Note>()
  const accepted: Note[] = []
  for (const n of candidates.sort((a,b) => a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)) {
    if (n.durationSeconds < .058 || !Number.isFinite(n.amplitude)) continue
    const support = tonalSupport(pcm,n)
    const weak = n.peak < .52 && n.onset < .44
    while(pulse<pulses.length && pulses[pulse].time<n.startTimeSeconds-.055) pulse++
    const transient=pulses[pulse]
    const noisy=transient?.noise && transient.time<=n.startTimeSeconds+.055
    // Loud octaves can mask the third of a held chord. Keep a long in-key
    // third or tenth over its accepted bass root without easing other inner
    // voices. Two octaves higher it is the bass string's fifth harmonic.
    const third = n.durationSeconds>.8 && !!scale?.includes(n.pitchMidi%12) &&
      accepted.some(x=>x.pitchMidi<48 && x.pitchMidi<n.pitchMidi && n.pitchMidi-x.pitchMidi<24 &&
        [3,4].includes((n.pitchMidi-x.pitchMidi)%12) && scale.includes(x.pitchMidi%12) &&
        x.startTimeSeconds<=n.startTimeSeconds+.055 && endOf(x)>n.startTimeSeconds+.05)
    if ((mixed || noisy) && unpitched(n,pcm,support)) continue
    // Reject short percussion leaks and weak, synchronous harmonics. Real
    // octave doublings with independent attacks survive these checks.
    if (support === 0 || (!third && weak && support < .009 && (n.durationSeconds < .18 || n.amplitude < .31))) continue
    const clearTone=mixed && n.pitchMidi>=48 && support>.12 && n.onset>.38
    if (!clearTone && weak && n.durationSeconds < .105 && n.amplitude < .34) continue
    if (!third && weak && [12,19,24].some(interval => {
      const bass = prior.get(n.pitchMidi-interval)
      return bass && Math.abs(bass.startTimeSeconds-n.startTimeSeconds) < .055 &&
        bass.amplitude > 1.6*n.amplitude && endOf(bass) >= endOf(n)-.06 && support < .055
    })) continue
    const prev = prior.get(n.pitchMidi)
    const start = attackTime(pcm,n)
    const fresh = prev && n.onset>=.27 && freshAttack(pcm,start,prev.startTimeSeconds)
    const end = endOf(n)
    if (prev && !fresh && start-endOf(prev) <= .06 && n.onset < .29 && n.amplitude < prev.amplitude * 1.18) {
      prev.durationSeconds = Math.max(endOf(prev),end) - prev.startTimeSeconds
      continue
    }
    const note = { pitchMidi:n.pitchMidi, startTimeSeconds:start,
      confidence:clamp(n.onset*.45+n.peak*.35+.2*Math.min(1,support*10),0,1),
      durationSeconds:end-start, amplitude:clamp(n.amplitude,clearTone ? .33 : .22,1) }
    if (note.durationSeconds < .065) continue
    if (fresh) attacks.add(note)
    accepted.push(note)
    prior.set(note.pitchMidi,note)
  }
  const notes = removePartialTails(clean(accepted,attacks),pcm)
  return ringingChords(stabilizeChords(stabilizeBass(notes,pcm),pcm,false,side),pcm,pulses)
}
