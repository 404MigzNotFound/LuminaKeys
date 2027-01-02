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
  // A hit elsewhere can dip a held bass in its own band. It is still the same
  // key if it rang through the gap and came back no louder than it left.
  const heldThrough = (prior: Note, source: Note) => {
    const p = source.pitchMidi, end = endOf(prior), start = source.startTimeSeconds
    if (!pcm) return confidence(source) < .6
    if (!notes.some(o=>o.pitchMidi>p && o.startTimeSeconds>=end-.045 && o.startTimeSeconds<=start+.045)) return false
    const a = around(p,end).before, b = around(p,end-.07).before
    const level = Math.max(a.amp,b.amp)
    const restart = around(p,start)
    const rang = (part: number) => around(p,end+(start-end)*part).at.amp >= level*.35
    // A longer gap must also show no strike peak and ring the whole way.
    if (start-end > .22 && !(restart.at.amp <= level*1.15 && rang(.25) && rang(.75))) return false
    return Math.max(a.share,b.share) > .002 && restart.after.amp <= level*1.15 && rang(.5)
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
         (pcm && gap <= .12 && tail(source.pitchMidi,source.startTimeSeconds)) ||
         (source.pitchMidi <= 52 && gap <= .32 && heldThrough(prior,source)))) {
      prior.durationSeconds = Math.max(endOf(prior),endOf(source))-prior.startTimeSeconds
      ++merged
      continue
    }
    const note = {...source}
    held.set(note.pitchMidi,note)
    result.push(note)
  }

  // Vibrato or a slide can leave a brief semitone neighbor touching a sung or
  // melody note. The longer note takes its time. A confident neighbor stays.
  const absorbed = new Set<Note>()
  for (const n of result) {
    if (n.lead || n.pitchMidi <= 52 || n.durationSeconds >= .09 || confidence(n) >= .75) continue
    const long = result.find(k=>!k.lead && k.channel===n.channel && k.durationSeconds>.25 &&
      Math.abs(k.pitchMidi-n.pitchMidi)===1 &&
      (Math.abs(n.startTimeSeconds-endOf(k))<.025 || Math.abs(k.startTimeSeconds-endOf(n))<.025))
    if (!long) continue
    const start = Math.min(long.startTimeSeconds,n.startTimeSeconds)
    long.durationSeconds = Math.max(endOf(long),endOf(n))-start
    long.startTimeSeconds = start
    absorbed.add(n)
  }
  result = result.filter(n=>!absorbed.has(n))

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
  // The third or tenth of a held chord, over a bass sounding as its root. Two
  // octaves higher it is that string's fifth harmonic, so it gets no shelter.
  const third = (n: Note) => n.durationSeconds > .8 && scale.has(n.pitchMidi%12) &&
    result.some(low=>low.pitchMidi<48 && low.pitchMidi<n.pitchMidi && n.pitchMidi-low.pitchMidi<24 &&
      [3,4].includes((n.pitchMidi-low.pitchMidi)%12) && scale.has(low.pitchMidi%12) &&
      low.startTimeSeconds <= n.startTimeSeconds+.055 && endOf(low) > n.startTimeSeconds+.05)
  // 5. A fifth, octave or twelfth above a sounding key, with no strike of its
  // own, is an overtone, sympathetic string or the room ringing on.
  const harmonic = (n: Note) => {
    if (!pcm || n.lead || confidence(n) >= .75 || third(n)) return false
    const low = result.find(low=>[7,12,19].includes(n.pitchMidi-low.pitchMidi) &&
      low.startTimeSeconds < n.startTimeSeconds-(n.pitchMidi-low.pitchMidi<19 ? .07 : .12) &&
      endOf(low) > n.startTimeSeconds+Math.min(.1,n.durationSeconds*.5) &&
      low.amplitude >= n.amplitude)
    if (!low) return false
    const { before, after } = around(n.pitchMidi,n.startTimeSeconds)
    return after.amp <= before.amp*1.15
  }
  // 6. An octave that trails its lower key by a few frames and barely shows in
  // its own band is that key's attack heard twice.
  const echo = (n: Note) => {
    if (!pcm || n.lead || confidence(n) >= .75) return false
    if (!result.some(low=>{
      const late = n.startTimeSeconds-low.startTimeSeconds
      return n.pitchMidi-low.pitchMidi===12 && late>.025 && late<.07 && endOf(low)>=endOf(n)-.08
    })) return false
    const { after, at } = around(n.pitchMidi,n.startTimeSeconds)
    return after.share < .15 && at.share < .05
  }
  const kept = result.filter(n=>!ghost(n) && !harmonic(n) && !echo(n))
  return { notes: kept, merged, rejected: notes.length-merged-kept.length }
}
