import { chordEnd, clamp, endOf, pianoPitch, songFromNotes } from './music.ts'
import type { Hand, Note, Song } from './music.ts'
export type Difficulty = 'Original' | 'Intermediate' | 'Beginner'
export type Hands = 'Both' | Hand

// Weak, short activations and retriggered tails are common transcription artifacts.
// Do not gate hand-entered notes or MIDI ornaments with the detector thresholds.
export function clean(notes: Note[]) {
  const out: Note[] = [], last = new Map<number, Note>()
  for (const n of notes.slice().sort((a,b) => a.startTimeSeconds - b.startTimeSeconds)) {
    if (!Number.isFinite(n.startTimeSeconds + n.durationSeconds + n.pitchMidi + n.amplitude) ||
        n.durationSeconds < .065 || (n.durationSeconds < .12 && n.amplitude < .33)) continue
    const previous = last.get(n.pitchMidi)
    if (previous && n.startTimeSeconds - previous.startTimeSeconds < .065) {
      previous.durationSeconds = Math.max(endOf(previous), endOf(n)) - previous.startTimeSeconds
      previous.amplitude = Math.max(previous.amplitude, n.amplitude)
      continue
    }
    if (previous && endOf(previous) > n.startTimeSeconds)
      previous.durationSeconds = n.startTimeSeconds - previous.startTimeSeconds
    const event = { ...n }
    out.push(event)
    last.set(event.pitchMidi, event)
  }
  return out
}

// Weighted inter-onset histogram, folded into a useful practice tempo range.
export function beatOf(notes: Note[]) {
  const bins = new Float32Array(181)
  let last = -1, count = 0
  for (const n of notes) {
    const gap = n.startTimeSeconds - last
    if (gap < .075) continue
    if (last >= 0 && gap < 2.4) {
      let bpm = 60 / gap
      while (bpm > 174) bpm /= 2
      while (bpm < 62) bpm *= 2
      for (let j = -3; j <= 3; j++) bins[Math.round(bpm) + j] += n.amplitude * (4 - Math.abs(j))
      count++
    }
    last = n.startTimeSeconds
  }
  return count < 2 ? .6 : 60 / bins.indexOf(Math.max(...bins))
}

const keys = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
export function keyOf(notes: Note[]) {
  const chroma = new Float64Array(12)
  for (const n of notes) chroma[n.pitchMidi % 12] += Math.min(n.durationSeconds, 3) * n.amplitude
  let best = -Infinity, key = ''
  for (let root = 0; root < 12; root++) for (const minor of [false,true]) {
    const scale = minor ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11]
    const weight = (i: number) => chroma[(root + i) % 12]
    const score = scale.reduce((sum,n) => sum + weight(n), 0) + weight(0) * .5 +
      weight(7) * .25 + weight(scale[2]) * .16 + ((notes.at(-1)?.pitchMidi ?? -1) % 12 === root ? weight(0) * .12 : 0)
    if (score > best) { best = score; key = keys[root] + (minor ? ' minor' : ' major') }
  }
  return key
}

// Find a continuous line through the whole phrase. Taking the highest note
// of each chord is easily distracted by a single bright overtone or bass fill.
// Each path uses only actual detections, retaining pitch and attack time.
export function melody(notes: Note[], beat: number, hands: Hands) {
  if (!notes.length) return []
  const spacing = clamp(beat * .43,.205,.32)
  const cost = new Float64Array(notes.length)
  const back = new Int32Array(notes.length).fill(-1)
  const topVoice = new Set<Note>()
  for (let i=0; i<notes.length;) {
    const end = chordEnd(notes,i)
    let top: Note | undefined
    for (let j=i; j<end; j++) {
      const n = notes[j]
      if (n.durationSeconds >= .145 && n.amplitude >= .32 && (!top || n.pitchMidi > top.pitchMidi)) top=n
    }
    if (top && end-i>1) topVoice.add(top)
    i=end
  }
  let best = 0, first = 0, earlier = -1
  for (let i=0; i<notes.length; i++) {
    const n = notes[i], p = n.pitchMidi
    // Beyond a phrase break the best previous path can be reused directly.
    while (first < i && notes[first].startTimeSeconds < n.startTimeSeconds-1.45) {
      if (earlier < 0 || cost[first] > cost[earlier]) earlier = first
      first++
    }
    let link = earlier < 0 ? 0 : cost[earlier]
    back[i] = earlier
    for (let j=first; j<i; j++) {
      const prev = notes[j]
      const gap = n.startTimeSeconds-prev.startTimeSeconds
      if (gap < spacing) break
      const jump = Math.abs(p-prev.pitchMidi)
      const distance = Math.max(0,jump-2)*.09 + Math.max(0,jump-7)*.15
      const cut = clamp((prev.durationSeconds-gap)*1.7,0,.8)
      const repeat = !jump && gap < beat * .72 ? .42 : 0
      const score = cost[j] - (distance+cut+repeat)*clamp((1.45-gap)/.75,0,1)
      if (score > link) { link = score; back[i] = j }
    }
    const lead = hands === 'Both' ? clamp((p-56)/16,-.65,.65) : 0
    const edge = p < 36 || p > 96 ? .8 : 0
    const brief = n.durationSeconds < .13 ? .55 : 0
    const strength = .38 + n.amplitude*1.75 + Math.min(.55,n.durationSeconds)*1.45
    cost[i] = link + strength + lead - edge - brief + (topVoice.has(n) ? .52 : 0)
    if (cost[i] > cost[best]) best = i
  }
  const line: Note[] = []
  for (let i=best; i>=0; i=back[i]) {
    const n = notes[i], next = line.at(-1)
    const durationSeconds = next ? Math.min(n.durationSeconds,next.startTimeSeconds-n.startTimeSeconds-.012) : n.durationSeconds
    line.push({ ...n, durationSeconds })
  }
  line.reverse()
  // Use one hand for a phrase, even where the melody crosses middle C.
  for (let i=0; i<line.length;) {
    let j=i+1, total=line[i].pitchMidi
    while (j<line.length && line[j].startTimeSeconds-endOf(line[j-1]) < 1.1) total+=line[j++].pitchMidi
    const hand = hands !== 'Both' ? hands : total/(j-i) < 55 ? 'Left' : 'Right'
    while (i<j) line[i++].hand=hand
  }
  return line
}

// Keep contiguous voices together while allowing wide intervals to move the split.
// Finger hints use the local reach of each hand and are editable by changing notes.
export function arrange(song: Song, difficulty: Difficulty, hands: Hands) {
  let selected: Note[] = []
  let boundary = 60, previous = -10
  const adaptive = song.kind !== 'Demo' && song.kind !== 'Lesson'
  for (let i = 0; i < song.notes.length;) {
    const end = chordEnd(song.notes, i)
    const group = song.notes.slice(i,end).sort((a,b) => a.pitchMidi - b.pitchMidi)
    i = end
    const at = group[0].startTimeSeconds
    if (adaptive && group.length > 1) {
      let largest = 6
      for (let j = 1; j < group.length; j++) {
        const gap = group[j].pitchMidi - group[j-1].pitchMidi
        if (gap > largest) {
          largest = gap
          boundary = clamp((group[j].pitchMidi + group[j-1].pitchMidi) / 2, 49, 70)
        }
      }
    } else if (at - previous > 1) boundary = 60
    const candidates = group.map(n => ({
      ...n, hand: n.hand ?? (n.pitchMidi < boundary ? 'Left' : 'Right') as Hand,
    })).filter(n => hands === 'Both' || n.hand === hands)
    if (!candidates.length) continue
    if (difficulty === 'Beginner' && song.kind !== 'Audio') {
      if (at - previous < Math.min(.3, song.beat * .48)) continue
      selected.push(candidates.findLast(n => n.hand === 'Right') ?? candidates[0])
    } else if (difficulty === 'Intermediate') {
      const bass = candidates.find(n => n.hand === 'Left')
      const lead = candidates.findLast(n => n.hand === 'Right')
      if (bass) selected.push(bass)
      if (lead) selected.push(lead)
    } else selected.push(...candidates)
    previous = at
  }
  selected.sort((a,b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi)
  if (song.kind === 'Audio' && difficulty === 'Beginner') selected = melody(selected,song.beat,hands)
  for (const hand of ['Right','Left']) {
    const part = selected.filter(n => n.hand === hand)
    for (let i = 0; i < part.length; i++) {
      const n = part[i]
      const loc = part.slice(Math.max(0,i-3),i+5).map(v => pianoPitch(v.pitchMidi))
      const lo = Math.min(...loc), hi = Math.max(...loc)
      const finger = 1 + Math.round(4 * (pianoPitch(n.pitchMidi) - lo) / Math.max(1, hi - lo))
      n.finger ??= hand === 'Left' ? 6 - finger : finger
    }
  }
  return { ...song, notes: selected }
}

export const lessons: Song[] = [
  ['First five notes', [60,62,64,65,67,65,64,62,60]],
  ['Left-hand steps', [48,50,52,53,55,53,52,50,48]],
  ['Changing hands', [48,60,52,64,55,67,52,64,48,60]],
  ['Playing together', [[48,60],[50,62],[52,64],[53,65],[55,67],[48,60]]],
  ['Three-note chords', [[60,64,67],[57,60,64],[53,57,60],[55,59,62],[60,64,67]]],
].map((row,i) => {
  const sequence = row[1] as (number | number[])[]
  const beat = [1,.95,.77,1.1,1.35][i]
  const notes = sequence.flatMap((chord,j) => [chord].flat().map((pitchMidi,k) => ({
    pitchMidi, startTimeSeconds: j * beat, durationSeconds: beat * .78, amplitude: .62,
    finger: i === 4 ? [1,3,5][k] : undefined,
  })))
  return { ...songFromNotes(String(row[0]), 'Lesson ' + (i+1), notes, sequence.length * beat, beat, 'Lesson'), id: 'lesson-' + i }
})
