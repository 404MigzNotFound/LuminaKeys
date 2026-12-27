import { chordEnd, clamp, demos, endOf, lowerBound, pianoPitch } from './music.ts'
import type { Note, Song } from './music.ts'

export interface Instrument {
  attack(pitch: number, velocity: number, manual: boolean): void
  release(pitch: number, manual: boolean): void
  volume(value: number): void
}

// One transport owns both sound and animation. A continuous audio clock avoids
// accumulating animation-frame jitter, including after speed changes and seeks.
export class Transport {
  song = demos[0]
  time = 0
  playing = false
  speed = 1
  auto = true
  loop = false
  wait = false
  pianoVolume = .78
  trackVolume = .55
  pending = new Set<number>()
  held = new Map<string, number>()
  live = new Map<number, number>()
  listening = false
  liveStart = 0
  private cursor = 0
  private anchor = 0
  private offset = 0
  private waitingUntil = 0
  private sounding = new Map<number, number>()
  private recent = new Map<number, number>()
  private track?: HTMLAudioElement
  private voice?: Instrument
  onError = (_message: string) => {}

  connect(voice: Instrument) {
    this.voice = voice
    voice.volume(this.pianoVolume)
  }

  setVolume(piano: number, original: number) {
    this.pianoVolume = piano
    this.trackVolume = original
    this.voice?.volume(piano)
    if (this.track) this.track.volume = original
  }

  load(song: Song) {
    this.pause()
    this.clearHands()
    this.detach()
    this.song = song
    if (song.source) {
      const audio = new Audio(URL.createObjectURL(song.source))
      audio.preservesPitch = true
      audio.volume = this.trackVolume
      audio.preload = 'auto'
      this.track = audio
    }
    this.seek(0)
  }

  private detach() {
    if (!this.track) return
    this.track.pause()
    URL.revokeObjectURL(this.track.src)
    this.track.removeAttribute('src')
    this.track.load()
    this.track = undefined
  }

  private resumeClock(now: number) {
    this.anchor = now
    this.offset = this.time
    const audio = this.track
    if (!audio || !this.playing || this.pending.size) return
    audio.playbackRate = this.speed
    audio.currentTime = this.time
    void audio.play().catch((err: DOMException) => {
      if (audio !== this.track || err.name === 'AbortError') return
      this.detach()
      this.anchor = performance.now()
      this.offset = this.time
      this.onError('Original audio unavailable. You can still practice with the piano.')
    })
  }

  play(now = performance.now()) {
    if (this.playing || this.listening) return
    if (this.time >= this.song.duration) this.seek(0)
    this.playing = true
    this.resumeClock(now)
    this.restoreSustains()
    this.tick(now)
  }

  pause() {
    this.playing = false
    this.track?.pause()
    this.silence()
  }

  seek(time: number, now = performance.now()) {
    this.silence()
    this.pending.clear()
    this.recent.clear()
    this.time = clamp(time, 0, this.song.duration)
    this.cursor = lowerBound(this.song.notes, this.time)
    this.resumeClock(now)
    this.restoreSustains()
    if (this.playing) this.tick(now)
  }

  setSpeed(value: number) {
    this.speed = clamp(value, .25, 1.25)
    this.anchor = performance.now()
    this.offset = this.time
    if (this.track) this.track.playbackRate = this.speed
  }

  setAuto(on: boolean) {
    this.auto = on
    if (!on) this.silence()
    else this.restoreSustains()
  }

  setWait(on: boolean) {
    this.wait = on
    if (!on && this.pending.size) {
      this.pending.clear()
      this.resumeClock(performance.now())
    }
  }

  private sound(n: Note) {
    if (!this.auto || endOf(n) <= this.time) return
    const p = pianoPitch(n.pitchMidi)
    const lastEnd = this.sounding.get(p)
    if (lastEnd !== undefined) this.voice?.release(p, false)
    this.voice?.attack(p, n.amplitude, false)
    this.sounding.set(p, Math.max(endOf(n), lastEnd ?? 0))
  }

  private silence() {
    for (const pitch of this.sounding.keys()) this.voice?.release(pitch, false)
    this.sounding.clear()
  }

  private restoreSustains() {
    if (!this.playing || !this.auto || this.pending.size || this.wait) return
    for (let i = 0; i < this.cursor; i++) {
      const note = this.song.notes[i]
      if (endOf(note) > this.time) this.sound(note)
    }
  }

  press(id: string, pitch: number, velocity = .75, now = performance.now()) {
    if (this.held.get(id) === pitch) return
    this.release(id)
    const p = pianoPitch(pitch)
    if (![...this.held.values()].includes(p)) this.voice?.attack(p, velocity, true)
    this.held.set(id, p)
    if (!this.wait || !this.playing) return
    if (!this.pending.size) {
      this.recent.set(p, now)
      return
    }
    if (this.pending.delete(p) && !this.pending.size) {
      this.cursor = this.waitingUntil
      this.resumeClock(now)
    }
  }

  release(id: string) {
    const p = this.held.get(id)
    if (p === undefined) return
    this.held.delete(id)
    if (![...this.held.values()].includes(p)) this.voice?.release(p, true)
  }

  clearHands(prefix = '') {
    for (const id of this.held.keys()) if (id.startsWith(prefix)) this.release(id)
    this.recent.clear()
  }

  tick(now: number) {
    if (!this.playing || this.pending.size) return
    const { notes, duration } = this.song
    // The HTML media clock supplies pitch-preserving playback at practice speeds.
    const target = this.track ? (this.track.ended ? duration : this.track.currentTime)
      : this.offset + Math.max(0, now - this.anchor) * this.speed / 1000
    this.time = Math.min(target, duration)
    while (this.cursor < notes.length && notes[this.cursor].startTimeSeconds <= this.time) {
      const n = notes[this.cursor]
      if (this.wait) {
        this.waitingUntil = chordEnd(notes, this.cursor)
        for (let j = this.cursor; j < this.waitingUntil; j++) {
          const p = pianoPitch(notes[j].pitchMidi)
          if (now - (this.recent.get(p) ?? -Infinity) > 110) this.pending.add(p)
        }
        this.recent.clear()
        if (this.pending.size) {
          this.time = n.startTimeSeconds
          this.track?.pause()
          this.silence()
          return
        }
        this.cursor = this.waitingUntil
      } else {
        this.sound(n)
        ++this.cursor
      }
    }
    for (const [p, end] of this.sounding) {
      if (end <= this.time) {
        this.voice?.release(p, false)
        this.sounding.delete(p)
      }
    }
    if (this.time >= duration) {
      if (this.loop && duration > 0) this.seek(0, now)
      else this.pause()
    }
  }

  dispose() {
    this.pause()
    this.clearHands()
    this.detach()
  }
}
