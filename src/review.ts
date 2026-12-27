import { transients } from './evidence.ts'
import { rhythmOf } from './rhythm.ts'
import { chordsOf } from './harmony.ts'
import { scoreParts } from './lead.ts'
import { sampleRate, ringingChords, stabilizeBass, stabilizeChords } from './transcription.ts'
import type { Note } from './music.ts'

export interface Review {
  pcm:Float32Array
  side?:Float32Array
  bed:Note[]
  line:Note[]
  duration:number
  bassReviewed?:boolean
}

// Work on detections and a temporary analysis buffer. The source files,
// saved edits and IndexedDB objects never have to cross the worker boundary.
export function review({pcm,side,bed,line,duration,bassReviewed}:Review) {
  const cues=transients(pcm,sampleRate)
  const bass=bassReviewed ? bed : stabilizeBass(bed,pcm)
  const instruments=ringingChords(stabilizeChords(bass,pcm,true,side),pcm,cues)
  const parts=scoreParts(instruments,line)
  const timing=rhythmOf(parts.notes,duration,cues)
  return {...parts,instruments,...timing,chords:chordsOf(instruments,timing.beat)}
}
