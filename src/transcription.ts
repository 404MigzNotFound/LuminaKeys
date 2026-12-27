import { clamp, endOf } from './music.ts'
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
  for (let start = 0; start < left.length; start += 4096) {
    const end = Math.min(left.length, start + 4096)
    let target = .5
    if (right) {
      let l = 0, r = 0, cross = 0
      for (let i = start; i < end; i++) {
        l += left[i] ** 2
        r += right[i] ** 2
        cross += left[i] * right[i]
      }
      if (l + r < 1e-9) target = mix
      else if (2 * cross < -.65 * (l+r)) target = 1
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
  if (peak > 1e-5 && peak < .5) {
    const gain = Math.min(24,.75/peak)
    for (let i=0; i<pcm.length; i++) pcm[i] *= gain
  }
  return pcm
}

type Candidate = Note & { onset: number, peak: number }
export type Detection = {
  pitchMidi: number, startFrame: number, durationFrames: number, amplitude: number
}

export function candidate(raw: Detection, frames: number[][], onsets: number[][],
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

// Compare narrow-band energy at the detected fundamental with the broadband
// signal. A Hann window prevents nearby overtones leaking into the estimate.
function tonalSupport(pcm: Float32Array, n: Note) {
  const hz = 440 * 2 ** ((n.pitchMidi-69)/12)
  const sample = Math.floor(n.startTimeSeconds*sampleRate)
  const count = Math.min(pcm.length-sample, Math.floor(sampleRate * Math.min(n.durationSeconds,clamp(10/hz,.08,.17))))
  const coeff = 2 * Math.cos(2*Math.PI*hz/sampleRate)
  let a = 0, b = 0, power = 0
  for (let i=0;i<count;i++) {
    const x = pcm[sample+i] * (.5-.5*Math.cos(2*Math.PI*i/count))
    const v = x + coeff*a - b
    b = a
    a = v
    power += x*x
  }
  return power < 1e-10 ? 0 : Math.max(0,a*a+b*b-coeff*a*b) * 3/(count*power)
}

// Snap only to an unambiguous local energy rise, never a global tempo grid.
// This corrects blurred attacks while leaving rubato and rolled chords intact.
function attackTime(pcm: Float32Array, estimate: number) {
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
  return target
}

// A short detection an octave above a held note can be its harmonic. Look
// both before and after the proposed release. An overtone stays in proportion
// to its parent. A separately struck high key typically decays independently.
function removePartialTails(notes: Note[], pcm: Float32Array) {
  return notes.filter((n,i) => {
    if (n.durationSeconds > .26) return true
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

export function refine(candidates: Candidate[], pcm: Float32Array) {
  const prior = new Map<number, Note>()
  const accepted: Note[] = []
  for (const n of candidates.sort((a,b) => a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)) {
    if (n.durationSeconds < .058 || !Number.isFinite(n.amplitude)) continue
    const support = tonalSupport(pcm,n)
    const weak = n.peak < .52 && n.onset < .44
    // Reject short percussion leaks and weak, synchronous harmonics. Real
    // octave doublings with independent attacks survive these checks.
    if (support === 0 || (weak && support < .009 && (n.durationSeconds < .18 || n.amplitude < .31))) continue
    if (weak && n.durationSeconds < .105 && n.amplitude < .34) continue
    if (weak && [12,19,24].some(interval => {
      const bass = prior.get(n.pitchMidi-interval)
      return bass && Math.abs(bass.startTimeSeconds-n.startTimeSeconds) < .055 &&
        bass.amplitude > 1.6*n.amplitude && endOf(bass) >= endOf(n)-.06 && support < .055
    })) continue
    const prev = prior.get(n.pitchMidi)
    const start = attackTime(pcm,n.startTimeSeconds)
    const end = endOf(n)
    if (prev && start-endOf(prev) <= .06 && n.onset < .29 && n.amplitude < prev.amplitude * 1.18) {
      prev.durationSeconds = Math.max(endOf(prev),end) - prev.startTimeSeconds
      continue
    }
    const note = { pitchMidi:n.pitchMidi, startTimeSeconds:start,
      durationSeconds:end-start, amplitude:clamp(n.amplitude,.22,1) }
    if (note.durationSeconds < .065) continue
    accepted.push(note)
    prior.set(note.pitchMidi,note)
  }
  return removePartialTails(clean(accepted),pcm)
}
