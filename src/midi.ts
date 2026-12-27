import * as MidiPackage from '@tonejs/midi'
import type { Midi as MidiFile } from '@tonejs/midi'
const Midi = MidiPackage.Midi ?? (MidiPackage as unknown as {default:typeof MidiPackage}).default.Midi
import { clamp, songFromNotes } from './music.ts'
import type { BeatMark, Note, Song } from './music.ts'
import { beatOf } from './arrange.ts'

function beatGrid(header: MidiFile['header'], duration: number) {
  const marks: BeatMark[] = []
  const changes = header.timeSignatures.slice()
  if (changes[0]?.ticks !== 0) changes.unshift({ ticks:0, timeSignature:[4,4] })
  let measure = 0
  const end = header.secondsToTicks(duration)
  for (let i=0; i<changes.length; i++) {
    const {ticks, timeSignature:[numerator,denominator]} = changes[i]
    const stride = header.ppq * 4 / denominator
    if (!(stride >= 1 && numerator > 0)) continue
    const limit = Math.min(end, changes[i+1]?.ticks ?? Infinity)
    for (let j=0; ticks+j*stride < limit && marks.length < 100000; j++) {
      marks.push({ time:header.ticksToSeconds(ticks+j*stride), measure:j%numerator ? undefined : ++measure })
    }
  }
  return marks
}

export async function readMidi(file: File) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a MIDI file smaller than 8 MB.')
  let midi: MidiFile
  try { midi = new Midi(await file.arrayBuffer()) }
  catch { throw new Error('This MIDI file could not be read.') }
  const tracks = midi.tracks.filter(track => track.channel !== 9)
  const notes: Note[] = []
  const pedals = tracks.flatMap(track => (track.controlChanges[64] ?? []).map(c =>
    ({ channel:track.channel, time:c.time, value:c.value }))).filter(c=>Number.isFinite(c.time+c.value))
    .sort((a,b)=>a.time-b.time)
  for (const track of tracks) {
    const hand = /^(left|right) hand$/i.test(track.name) ? (/left/i.test(track.name) ? 'Left' : 'Right') : undefined
    for (const n of track.notes) {
      if (!Number.isFinite(n.midi + n.time + n.duration + n.velocity) || n.time < 0 || n.duration <= 0 ||
          n.midi < 0 || n.midi > 127 || n.velocity <= 0) continue
      notes.push({ pitchMidi:n.midi, startTimeSeconds:n.time, durationSeconds:n.duration,
        amplitude:n.velocity, channel:track.channel, hand })
    }
  }
  if (!notes.length) throw new Error('This MIDI contains no pitched notes.')
  notes.sort((a,b) => a.startTimeSeconds - b.startTimeSeconds)
  const {tempos, timeSignatures, ppq} = midi.header
  const tempo = tempos[0]?.bpm
  const duration = notes.reduce((t,n) => Math.max(t,n.startTimeSeconds + n.durationSeconds),pedals.at(-1)?.time ?? 0) + .3
  const song = songFromNotes(file.name.replace(/\.midi?$/i,''), 'Imported MIDI', notes,
    duration, tempo ? 60 / clamp(tempo, 20, 400) : beatOf(notes), 'MIDI')
  return { ...song, pedals, grid:beatGrid(midi.header,duration), meter:{ ppq, tempos, signatures:timeSignatures } }
}

export function encodeMidi(song: Song) {
  const midi = new Midi()
  if (song.meter) {
    const { ppq,tempos,signatures } = song.meter
    midi.header.fromJSON({ ...midi.header.toJSON(), ppq, tempos:tempos.map(t=>({...t})),
      timeSignatures:signatures.map(t=>({...t})) })
  } else midi.header.setTempo(60 / song.beat)
  const written = new Set<number>()
  for (const hand of ['Left','Right']) {
    const part = song.notes.filter(n => (n.hand ?? (n.pitchMidi < 60 ? 'Left':'Right')) === hand)
    for (const channel of new Set(part.map(n=>n.channel ?? 0))) {
      const track = midi.addTrack()
      track.name = hand + ' hand'
      track.channel = channel
      for (const n of part) if ((n.channel ?? 0) === channel)
        track.addNote({ midi:n.pitchMidi, time:n.startTimeSeconds, duration:n.durationSeconds,
          velocity:clamp(n.amplitude,.01,1) })
      if (!written.has(channel)) for (const c of song.pedals ?? [])
        if (c.channel === channel) track.addCC({ number:64, time:c.time, value:c.value })
      written.add(channel)
    }
  }
  return midi.toArray()
}

export function exportMidi(song: Song) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(encodeMidi(song))], {type:'audio/midi'}))
  const a = document.createElement('a')
  a.href = url
  a.download = song.title.replace(/[^a-z0-9 _-]/gi,'_') + '.mid'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
