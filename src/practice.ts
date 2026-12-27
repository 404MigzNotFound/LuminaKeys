import { endOf, lowerBound, pianoPitch } from './music.ts'
import type { Note } from './music.ts'

export type Grade = 'Correct' | 'Perfect' | 'Good' | 'Early' | 'Late' | 'Miss'
export type Take = {
  correct: number, errors: number, accuracy: number, perfect: number, seconds: number, completed: boolean
  assisted?: boolean, timing?: number, expected?: number, medianMs?: number
}

// Project the same notes for the roll, the Wait gates and the grader. Keep
// the full score untouched for the sampler, editor and MIDI exporter.
type Target = Note & { sourcePitch?:number }
export function targetsFor(notes: Note[], fullRange = false): Target[] {
  const result: Target[] = []
  const last = new Map<number,Target>()
  const folded = new Map<number,Set<number>>()
  for (const n of notes) {
    const p = fullRange ? n.pitchMidi : pianoPitch(n.pitchMidi)
    const prior = last.get(p)
    if (prior) {
      const distance = n.startTimeSeconds-prior.startTimeSeconds
      const sources=folded.get(p)
      const foldedPair=(prior.sourcePitch ?? p)!==n.pitchMidi && !sources?.has(n.pitchMidi)
      if (!distance || (foldedPair && distance <= .06)) {
        // Two registers share a physical key. Draw one bar through the
        // longer release and require just one strike on compact controllers.
        if (foldedPair) {
          if (sources) sources.add(n.pitchMidi)
          else folded.set(p,new Set([n.pitchMidi]))
        }
        prior.durationSeconds = Math.max(endOf(n),endOf(prior))-prior.startTimeSeconds
        continue
      }
      // A later strike in the same lane must have a visible leading edge.
      if (endOf(prior)>n.startTimeSeconds) prior.durationSeconds = distance
    }
    folded.delete(p)
    const target:Target = {...n,pitchMidi:p}
    if (p !== n.pitchMidi) target.sourcePitch = n.pitchMidi
    result.push(target)
    last.set(p,target)
  }
  return result
}

export class Coach {
  correct = 0
  perfect = 0
  good = 0
  errors = 0
  seconds = 0
  grade?: Grade
  changedAt = 0
  deltaMs?: number
  trouble?: number
  private offsets: number[] = []
  private begin = 0
  private expired = 0
  private matched = new Set<number>()
  get accuracy() { return Math.round(100 * this.correct / Math.max(1, this.correct + this.errors)) }

  reset(index: number) {
    this.correct = this.perfect = this.good = this.errors = this.seconds = 0
    this.grade = this.deltaMs = this.trouble = undefined
    this.begin = this.expired = index
    this.matched.clear()
    this.offsets.length = 0
  }

  private gradeAs(grade: Grade, now: number, time: number, delta?: number) {
    this.grade = grade
    this.changedAt = now
    this.deltaMs = delta === undefined ? undefined : Math.round(delta * 1000)
    if (this.deltaMs !== undefined) this.offsets.push(Math.abs(this.deltaMs))
    if (grade === 'Miss' || grade === 'Early' || grade === 'Late') this.trouble ??= time
    if (grade === 'Miss') this.errors++
    else {
      this.correct++
      if (grade === 'Perfect') this.perfect++
      if (grade === 'Good') this.good++
    }
  }
  accept(index: number, time: number, now: number) {
    if (this.matched.has(index) || index < this.expired) return
    this.matched.add(index)
    this.gradeAs('Correct', now, time)
  }
  wrong(now: number, time: number) { this.gradeAs('Miss', now, time) }
  strike(notes: Note[], p: number, time: number, speed: number, now: number, waiting: boolean) {
    const tolerance = (waiting ? .06 : .23 * speed) + 1e-7
    let best = -1, delta = Infinity
    for (let i = Math.max(this.expired,lowerBound(notes,time - tolerance)); i < notes.length; i++) {
      const gap = (time - notes[i].startTimeSeconds) / speed
      if (notes[i].startTimeSeconds - time > tolerance) break
      if (!this.matched.has(i) && notes[i].pitchMidi === p && Math.abs(gap) < Math.abs(delta)) {
        best = i
        delta = gap
      }
    }
    if (best < 0) return this.wrong(now, time)
    if (waiting) return this.accept(best, time, now)
    this.matched.add(best)
    const distance = Math.abs(delta)
    this.gradeAs(distance <= .0450001 ? 'Perfect' : distance <= .1050001 ? 'Good' :
      delta < 0 ? 'Early' : 'Late', now, time, delta)
  }
  advance(notes: Note[], time: number, speed: number, now: number, final = false) {
    const limit = final ? time : time - speed * .23 - 1e-7
    while (this.expired < notes.length && notes[this.expired].startTimeSeconds < limit) {
      if (!this.matched.delete(this.expired)) this.wrong(now, notes[this.expired].startTimeSeconds)
      this.expired++
    }
  }
  result(complete: boolean, assisted = false): Take {
    const expected = this.expired - this.begin + this.matched.size
    const sorted = this.offsets.slice().sort((a,b)=>a-b)
    return { correct: this.correct, errors: this.errors, accuracy: this.accuracy,
      perfect: this.perfect, seconds: Math.round(this.seconds), completed: complete && this.begin === 0,
      assisted, expected, timing: assisted ? undefined :
        Math.round(100 * (this.perfect + this.good) / Math.max(1, expected)),
      medianMs: sorted.length ? (sorted[(sorted.length-1)>>1]+sorted[sorted.length>>1])/2 : undefined }
  }
}
