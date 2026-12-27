import { Midi } from '@tonejs/midi'
import { clamp, songFromNotes } from './music.ts'
import type { Note, Song } from './music.ts'
import { beatOf } from './arrange.ts'

export async function readMidi(file: File) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a MIDI file smaller than 8 MB.')
  let midi: Midi
  try { midi = new Midi(await file.arrayBuffer()) }
  catch { throw new Error('This MIDI file could not be read.') }
  const tracks = midi.tracks.filter(track => track.channel !== 9 && track.notes.length)
  const notes: Note[] = []
  for (const track of tracks) {
    for (const n of track.notes) {
      if (!Number.isFinite(n.midi + n.time + n.duration + n.velocity) || n.time < 0 || n.duration <= 0 ||
          n.midi < 0 || n.midi > 127 || n.velocity <= 0) continue
      notes.push({ pitchMidi: n.midi, startTimeSeconds: n.time, durationSeconds: n.duration, amplitude: n.velocity })
    }
  }
  if (!notes.length) throw new Error('This MIDI contains no pitched notes.')
  notes.sort((a,b) => a.startTimeSeconds - b.startTimeSeconds)
  const tempo = midi.header.tempos[0]?.bpm
  const duration = notes.reduce((t,n) => Math.max(t,n.startTimeSeconds + n.durationSeconds),0)
  return songFromNotes(file.name.replace(/\.midi?$/i,''), 'Imported MIDI', notes,
    duration + .3, tempo ? 60 / clamp(tempo, 20, 400) : beatOf(notes), 'MIDI')
}

export function exportMidi(song: Song) {
  const midi = new Midi()
  midi.header.setTempo(60 / song.beat)
  for (const hand of ['Left','Right']) {
    const notes = song.notes.filter(n => (n.hand ?? (n.pitchMidi < 60 ? 'Left':'Right')) === hand)
    if (!notes.length) continue
    const track = midi.addTrack()
    track.name = hand + ' hand'
    for (const n of notes) track.addNote({ midi: n.pitchMidi, time: n.startTimeSeconds,
      duration: n.durationSeconds, velocity: clamp(n.amplitude, .01, 1) })
  }
  const url = URL.createObjectURL(new Blob([new Uint8Array(midi.toArray())], {type:'audio/midi'}))
  const a = document.createElement('a')
  a.href = url
  a.download = song.title.replace(/[^a-z0-9 _-]/gi,'_') + '.mid'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
