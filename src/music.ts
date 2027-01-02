import type { Rhythm } from './rhythm.ts'
import type { Chord } from './harmony.ts'
export type Interpretation = 'Natural' | 'Faithful' | 'Simplified'
export type Hand = 'Left' | 'Right'
export interface Note {
  channel?: number
  confidence?: number
  continuationOf?: number
  sourceLevel?: number
  touch?: number
  decayRatio?: number
  reason?:string
  lead?: boolean
  hand?: Hand
  finger?: number
  pitchMidi: number
  startTimeSeconds: number
  durationSeconds: number
  amplitude: number
}

export interface PedalEvent { channel: number, time: number, value: number }
export interface BeatMark { time: number, measure?: number }
export interface Song {
  originKind?: Song['kind']
  pedals?: PedalEvent[]
  grid?: BeatMark[]
  chords?: Chord[]
  rhythm?: Rhythm
  meter?: {
    ppq: number
    tempos: { ticks:number, bpm:number }[]
    signatures: { ticks:number, timeSignature:number[] }[]
  }
  id?: string
  title: string
  artist: string
  kind: 'Demo' | 'Audio' | 'Live' | 'MIDI' | 'Edit' | 'Lesson'
  notes: Note[]
  duration: number
  beat: number
  peaks: number[]
  source?: File
  sourceId?:string
  previousId?:string
  revision?:number
  // Only an explicitly saved revision has an initial playback selection.
  selection?:{
    level:import('./arrange.ts').Difficulty
    side:import('./arrange.ts').Hands
    lead:boolean
    settings:import('./arrange.ts').Arrangement
  }
  analysisVersion?:number
  audit?:{counts:Record<string,number>,timing:import('./analysis.ts').Alignment}
  section?:[number,number]
  // Only a model-generated instrumental stem can enter the backing player.
  backing?: Blob
  bassReviewed?: boolean
  leadVersion?: number
  tracked?: Note[]
  detected?: Note[]
  instruments?: Note[]
  vocalLine?: Note[]
  accompaniment?: Note[]
}

export const audioScore = (s: Song) => s.kind === 'Audio' || s.originKind === 'Audio' || !!s.source

export const LOW = 36, HIGH = 96, MIDDLE = 60
const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const nameOf = (m: number) => names[m % 12] + (Math.floor(m / 12) - 1)
export const isBlack = (m: number) => names[m % 12].length === 2
export const endOf = (n: Note) => n.startTimeSeconds + n.durationSeconds
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

// Keep the transcribed MIDI data intact. Only the 61-key performance is octave folded.
export function pianoPitch(m: number) {
  while (m < LOW) m += 12
  while (m > HIGH) m -= 12
  return m
}

export function lowerBound(notes: readonly Pick<Note,'startTimeSeconds'>[], time: number) {
  let lo = 0, hi = notes.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (notes[mid].startTimeSeconds < time) lo = mid + 1
    else hi = mid
  }
  return lo
}

// Human chord attacks rarely land on exactly the same frame.
export function chordEnd(notes: Note[], index: number) {
  const limit = notes[index].startTimeSeconds + 0.06
  let end = index + 1
  while (end < notes.length && notes[end].startTimeSeconds <= limit) ++end
  return end
}

export const rows = ['ZSXDCVGBHNJM', 'Q2W3ER5T6Y7U']
export function keyboardPitch(key: string, octave: number) {
  const letter = key.toUpperCase()
  if (letter.length !== 1) return
  const index = rows.join('').indexOf(letter)
  if (index >= 0 && octave * 12 + index <= HIGH) return octave * 12 + index
}

export function songFromNotes(title: string, artist: string, notes: Note[], duration: number,
  beat: number, kind: Song['kind'] = 'Demo', source?: File, samples?: Float32Array): Song {
  notes.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi)
  const peaks = new Array<number>(320).fill(0)
  if (samples) {
    // Envelope of the decoded waveform, computed once before transfer to the worker.
    for (let i = 0; i < samples.length; i += 4) {
      const j = Math.floor(i * peaks.length / samples.length)
      peaks[j] = Math.max(peaks[j], Math.abs(samples[i]))
    }
  } else {
    for (const n of notes) {
      const onset = n.startTimeSeconds / duration * peaks.length
      for (let j = Math.floor(onset); j < peaks.length && j < onset + 6; ++j)
        peaks[j] += n.amplitude ** 2 * Math.exp((onset - j) / 1.85)
    }
  }
  const max = Math.max(0.001, ...peaks)
  return { title, artist, notes, duration, kind, beat, source, peaks: peaks.map(p => Math.sqrt(p / max)) }
}

// A two-hand study of the first movement, transposed to A minor for beginners.
function moonlight() {
  const notes: Note[] = [], beat = 60 / 68
  const harmony = [
    [45, 52, 57, 64, 69, 72], [43, 52, 55, 64, 69, 72],
    [41, 48, 53, 65, 69, 72], [38, 45, 53, 65, 69, 74],
    [40, 47, 52, 64, 68, 71], [45, 52, 57, 64, 69, 72],
    [48, 55, 60, 64, 67, 72], [43, 50, 55, 62, 67, 71],
    [41, 48, 53, 60, 65, 69], [38, 45, 53, 62, 65, 69],
    [40, 47, 52, 64, 68, 71], [45, 52, 57, 64, 69, 72],
  ]
  const add = (p: number, t: number, d: number, a: number) =>
    notes.push({ pitchMidi: p, startTimeSeconds: t * beat, durationSeconds: d * beat, amplitude: a * (.83 + .13 * Math.sin(t * .65) + .04 * Math.sin(t * 1.41)) })
  for (let verse = 0; verse < 2; verse++) {
    harmony.forEach(([root, fifth, bass, a, b, c], bar) => {
      const t = (verse * harmony.length + bar) * 4
      add(root, t, 1.83, .62)
      add(bass, t, .86, .47)
      add(fifth, t + 1, .86, .51)
      add(bass, t + 2, 1.72, .54)
      add(root, t + 2.5, .95, .5)
      add(fifth, t + 3.5, .44, .4)
      for (let i = 0; i < 12; i++)
        add([a, b, c][i % 3], t + i / 3, i % 3 === 0 ? .71 : .58, i % 3 ? .44 : .57)
      const soprano = [76, 76, 77, 77, 76, 76, 79, 74, 72, 74, 76, 81][bar]
      add(soprano, t + (verse ? 0 : .5), verse ? 2.4 : 1.25, .68)
      add(soprano, t + 3, .7, .6)
    })
  }
  for (const p of [45, 52, 57, 64, 69, 72]) add(p, 96, 2.85, .5)
  return songFromNotes('Moonlight Sonata', 'Ludwig van Beethoven', notes, beat * 100, beat)
}

function melody(twinkle: boolean) {
  const tune = twinkle
    ? 'CCGGAAG-FFEEDDC-GGFFEED-GGFFEED-CCGGAAG-FFEEDDC-'
    : 'EEFGGFEDCCDEEDD-EEFGGFEDCCDEDCC-'
  const bass = twinkle ? 'CAFCGCGCCAFG' : 'CGCGCGGC'
  const pitches: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69 }
  const notes: Note[] = [], beat = twinkle ? .72 : .59
  for (let i = 0; i < tune.length; i++) {
    if (i % 4 === 0) notes.push({ pitchMidi: pitches[bass[i / 4]] - 12,
      startTimeSeconds: i * beat, durationSeconds: beat * 3.6, amplitude: .43 })
    if (tune[i] !== '-') notes.push({ pitchMidi: pitches[tune[i]], startTimeSeconds: i * beat,
      durationSeconds: beat * (tune[i + 1] === '-' ? 1.8 : .87), amplitude: .64 })
  }
  return songFromNotes(twinkle ? 'Twinkle, Twinkle, Little Star' : 'Ode to Joy',
    twinkle ? 'Traditional' : 'Ludwig van Beethoven', notes, (tune.length + 1) * beat, beat)
}
export const demos: Song[] = [moonlight(), melody(false), melody(true)]
demos.forEach((song,i) => { song.id = 'demo-' + i })
export const idOf = (s: Song) => s.id ?? s.kind + '-' + s.title

// Export headers read better without file-naming noise.
export function cleanTitle(title: string) {
  const clean = title.replace(/_+/g,' ').replace(/·/g,'-')
    .replace(/(?<![a-z0-9])(\d{2,3}\s*k(bps|b\/s)?|mp3|wav)(?![a-z0-9])/gi,(tag) => /^\d+$/.test(tag) ? tag : ' ')
    .replace(/[([{]\s*[-,|]*\s*[)\]}]/g,' ')
    .replace(/\s+/g,' ').replace(/^[\s\-–|,.]+|[\s\-–|,]+$/g,'')
  return clean || 'Untitled'
}

export type NoteEdit = 'delete' | 'up' | 'down' | 'merge'
const sameNote = (a: Note, b: Note) =>
  a.pitchMidi === b.pitchMidi && Math.abs(a.startTimeSeconds - b.startTimeSeconds) < .001

export function nextSamePitch(notes: readonly Note[], target: Note) {
  let next: Note | undefined
  for (const n of notes) if (n.pitchMidi === target.pitchMidi && n.startTimeSeconds > target.startTimeSeconds + .001 &&
    (!next || n.startTimeSeconds < next.startTimeSeconds)) next = n
  return next
}

// A saved song keeps several views of the same performance (full score, backing
// instruments, vocal line, raw detections). One correction applies to them all.
const views = ['notes','instruments','tracked','vocalLine','accompaniment','detected'] as const
export function editNote(song: Song, target: Note, edit: NoteEdit): Song | undefined {
  const next = edit === 'merge' ? nextSamePitch(song.notes,target) : undefined
  if (edit === 'merge' && !next) return
  const pitch = target.pitchMidi + (edit === 'up' ? 1 : edit === 'down' ? -1 : 0)
  if (pitch < 21 || pitch > 108) return
  const result: Song = { ...song }
  for (const view of views) {
    const list = song[view]
    if (!list) continue
    result[view] = list.flatMap(n => {
      if (next && sameNote(n,next)) return []
      if (!sameNote(n,target)) return [n]
      if (edit === 'delete') return []
      if (next) return [{ ...n, durationSeconds: Math.max(endOf(n),endOf(next)) - n.startTimeSeconds }]
      return [{ ...n, pitchMidi: pitch }]
    })
  }
  return result
}
