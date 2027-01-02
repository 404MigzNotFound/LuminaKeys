import { endOf, type Note } from './music.ts'
import { tonalCenter } from './arrange.ts'
import { probe } from './continuity.ts'
import { clamp } from './music.ts'

// Last pass over detected (never MIDI, edited or tracked-lead) notes. Each
// rule needs weak evidence as well as a musical clue, because the clue alone
// also describes real notes.
export function cleanup(notes: Note[], pcm?: Float32Array) {
  const confidence = (n: Note) => n.confidence ?? 1
  // Level of one key's fundamental just before and just after a time. A hammer
  // raises it; a decaying string or a held harmonic does not.
  const around = (pitchMidi: number, time: number) => {
    const f = 440*2**((pitchMidi-69)/12), width = clamp(10/f,.06,.152)
    const band = probe(pcm!,f,width), side = width/2+.008
    return { before: band(time-side), after: band(time+side), at: band(time) }
  }
  const tail = (pitchMidi: number, time: number) => {
    const { before, after, at } = around(pitchMidi,time)
    return before.share > .002 && after.amp <= before.amp*1.15 && at.amp >= before.amp*.5
  }
  let merged = 0

  // 1. Rejoin a weak fragment that restarts the same key almost at once.
  const held = new Map<number,Note>()
  let result: Note[] = []
  for (const source of notes) {
    const prior = held.get(source.pitchMidi)
    const gap = prior ? source.startTimeSeconds-endOf(prior) : Infinity
    // Without audio, only a weak, immediate restart is rejoined.
    if (prior && !source.lead && !prior.lead && source.channel === prior.channel &&
        ((confidence(source) < .6 && gap < .045) ||
         (pcm && gap <= .12 && tail(source.pitchMidi,source.startTimeSeconds)))) {
      prior.durationSeconds = Math.max(endOf(prior),endOf(source))-prior.startTimeSeconds
      ++merged
      continue
    }
    const note = {...source}
    held.set(note.pitchMidi,note)
    result.push(note)
  }

  // 2. A blip under 70 ms is not a playable key. If it is the front of a split
  // note, and reasonably certain, keep its onset on the note that follows.
  const next = new Map<number,Note>()
  const blips = new Set<Note>()
  for (let i=result.length-1; i>=0; i--) {
    const n = result[i], after = next.get(n.pitchMidi)
    if (n.lead || n.durationSeconds >= .07) { next.set(n.pitchMidi,n); continue }
    blips.add(n)
    if (after && !after.lead && confidence(n) >= .5 && after.startTimeSeconds-endOf(n) < .045) {
      after.durationSeconds = endOf(after)-n.startTimeSeconds
      after.startTimeSeconds = n.startTimeSeconds
    }
  }
  result = result.filter(n=>!blips.has(n)).sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)

  // 3. A brief, doubtful chromatic note outside the estimated key.
  const { root, minor } = tonalCenter(result)
  // The minor set includes the raised seventh.
  const scale = new Set((minor ? [0,2,3,5,7,8,10,11] : [0,2,4,5,7,9,11]).map(i=>(root+i)%12))
  result = result.filter(n=>n.lead || scale.has(n.pitchMidi%12) ||
    n.durationSeconds >= .25 || confidence(n) >= .5)

  // 4. A short, doubtful fifth or octave struck inside a much louder note.
  const ghost = (n: Note) => !n.lead && n.durationSeconds < .2 && confidence(n) < .6 &&
    result.some(low=>[7,12,19].includes(n.pitchMidi-low.pitchMidi) &&
      Math.abs(low.startTimeSeconds-n.startTimeSeconds) < .035 &&
      endOf(low) >= endOf(n) && low.amplitude > 1.6*n.amplitude)
  // 5. An octave or twelfth above a sounding key, with no strike of its own,
  // is that string's harmonic or the room ringing on.
  const harmonic = (n: Note) => {
    if (!pcm || n.lead || confidence(n) >= .75) return false
    const low = result.find(low=>[12,19].includes(n.pitchMidi-low.pitchMidi) &&
      low.startTimeSeconds < n.startTimeSeconds-.12 &&
      endOf(low) > n.startTimeSeconds+Math.min(.1,n.durationSeconds*.5) &&
      low.amplitude >= n.amplitude)
    if (!low) return false
    const { before, after } = around(n.pitchMidi,n.startTimeSeconds)
    return after.amp <= before.amp*1.15
  }
  const kept = result.filter(n=>!ghost(n) && !harmonic(n))
  return { notes: kept, merged, rejected: notes.length-merged-kept.length }
}
