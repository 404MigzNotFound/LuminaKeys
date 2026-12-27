import { lowerBound, pianoPitch } from './music.ts'
import type { Note } from './music.ts'

export type Grade = 'Perfect' | 'Good' | 'Early' | 'Late' | 'Miss'
export type Take = { correct: number, errors: number, accuracy: number, perfect: number, seconds: number, completed: boolean }

// Judging is owned by the transport. Synth notes never feed back into this class.
export class Coach {
  correct = 0
  perfect = 0
  errors = 0
  seconds = 0
  grade?: Grade
  changedAt = 0
  private begin = 0
  private expired = 0
  private matched = new Set<number>()
  get accuracy() { return Math.round(100 * this.correct / Math.max(1, this.correct + this.errors)) }

  reset(index: number) {
    this.correct = this.perfect = this.errors = this.seconds = 0
    this.grade = undefined
    this.begin = this.expired = index
    this.matched.clear()
  }
  private gradeAs(grade: Grade, now: number) {
    this.grade = grade
    this.changedAt = now
    if (grade === 'Miss') this.errors++
    else {
      this.correct++
      if (grade === 'Perfect') this.perfect++
    }
  }
  strike(notes: Note[], p: number, time: number, speed: number, now: number, waiting: boolean) {
    // Wait mode groups attacks up to 60 ms apart in score time, even at 0.25×.
    const tolerance = waiting ? .060001 : .23 * speed
    let best = -1, delta = Infinity
    for (let i = Math.max(this.expired,lowerBound(notes,time - tolerance)); i < notes.length; i++) {
      const gap = (time - notes[i].startTimeSeconds) / speed
      if (notes[i].startTimeSeconds - time > tolerance) break
      if (!this.matched.has(i) && pianoPitch(notes[i].pitchMidi) === p && Math.abs(gap) < Math.abs(delta)) {
        best = i
        delta = gap
      }
    }
    if (best < 0) return this.gradeAs('Miss', now)
    this.matched.add(best)
    const distance = Math.abs(delta)
    this.gradeAs(waiting || distance <= .045 ? 'Perfect' : distance <= .105 ? 'Good' :
      delta < 0 ? 'Early' : 'Late', now)
  }
  advance(notes: Note[], time: number, speed: number, now: number, final = false) {
    const limit = final ? time : time - speed * .23
    while (this.expired < notes.length && notes[this.expired].startTimeSeconds < limit) {
      if (!this.matched.delete(this.expired)) this.gradeAs('Miss', now)
      this.expired++
    }
  }
  result(complete: boolean): Take {
    return { correct: this.correct, errors: this.errors, accuracy: this.accuracy,
      perfect: this.perfect, seconds: Math.round(this.seconds), completed: complete && this.begin === 0 }
  }
}
