import { chordEnd, clamp, demos, endOf, lowerBound, pianoPitch } from './music.ts'
import { Coach, type Take } from './practice.ts'
import type { Note, Song } from './music.ts'

export interface Instrument {
  attack(pitch: number, velocity: number, manual: boolean): void
  release(pitch: number, manual: boolean): void
  volume(value: number): void
  pedal?(source: string, down: boolean): void
  silence?(manual: boolean): void
  prefetch?(pitch: number, velocity: number): void
  level?(): number
}

// A File is analysis input only. The optional media clock belongs exclusively
// to the separated accompaniment, never to the original recording.
export type Mix = 'Piano' | 'Instruments' | 'Both'

export class Transport {
  song = demos[0]
  coach = new Coach()
  coaching = false
  autoSpeed = false
  fingers = false
  ear = false
  visualRevision = 0
  colors = ['#bb66ff','#32dfff']
  effects = true
  loopRegion?: [number, number]
  private pedals = new Set<string>()
  trails = new Set<number>()
  private preload = 0
  private previousTick = 0
  private finished = false
  onTake = (_song: Song, _result: Take) => {}
  onEnd = () => {}
  get sustain() { return this.pedals.size > 0 }
  level() { return this.voice?.level?.() ?? 0 }

  pedal(source: string, down: boolean) {
    if (down) this.pedals.add(source)
    else this.pedals.delete(source)
    this.voice?.pedal?.(source,down)
    if (!this.sustain) this.trails.clear()
    this.visualRevision++
  }
  setEar(value: boolean) {
    if (this.ear === value) return
    this.ear = value
    this.clearHands('ear:')
    this.resumeClock(performance.now())
  }
  setSection(range?: [number,number]) {
    this.loopRegion = range
    if (range) this.loop = true
    this.seek(range?.[0] ?? this.time)
  }
  setCoach(on: boolean) {
    this.coaching = on
    this.coach.reset(this.cursor)
    this.finished = false
    this.previousTick = 0
  }
  private finish(whole: boolean) {
    if (!this.coaching || this.finished) return
    this.finished = true
    if (!this.coach.correct && !this.coach.errors) return
    const result = this.coach.result(whole)
    this.onTake(this.song, result)
    if (this.autoSpeed && result.accuracy >= 90 && result.correct >= 3)
      this.setSpeed(Math.round((this.speed + .05) * 100) / 100)
  }
  time = 0
  playing = false
  speed = 1
  auto = true
  loop = false
  wait = false
  pianoVolume = .78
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
  private voice?: Instrument
  private backing?: HTMLAudioElement
  mix: Mix = 'Piano'
  instrumentVolume = .7
  onError = (_message:string) => {}

  private get useBacking() {
    return this.mix !== 'Piano' && !!this.backing && !this.ear
  }
  private releaseBacking() {
    const player = this.backing
    if (!player) return
    this.backing = undefined
    player.pause()
    URL.revokeObjectURL(player.src)
    player.removeAttribute('src')
    player.load()
  }
  private syncBacking() {
    const player = this.backing
    if (!player) return
    if (!this.useBacking || !this.playing || this.pending.size) {
      player.pause()
      return
    }
    player.playbackRate = this.speed
    player.currentTime = this.time
    void player.play().catch((error:DOMException)=>{
      if (this.backing !== player || error.name==='AbortError') return
      this.releaseBacking()
      this.mix = 'Piano'
      this.resumeClock(performance.now())
      this.restoreSustains()
      this.onError('Instrumental audio is unavailable. Switched to piano playback.')
    })
  }
  setInstrumentVolume(value:number) {
    this.instrumentVolume = clamp(value,0,1)
    if (this.backing) this.backing.volume = this.instrumentVolume
  }
  setMix(mix:Mix) {
    if (mix === this.mix) return
    if (mix !== 'Piano' && !this.backing) {
      const blob = this.song.backing
      if (!blob) return
      const player = new Audio(URL.createObjectURL(blob))
      player.preservesPitch = true
      player.volume = this.instrumentVolume
      this.backing = player
    }
    const wasSolo = this.mix === 'Instruments'
    this.mix = mix
    if (mix === 'Instruments') this.silence()
    else if (wasSolo) this.restoreSustains()
    this.resumeClock(performance.now())
  }

  connect(voice: Instrument) {
    this.voice = voice
    voice.volume(this.pianoVolume)
  }

  setVolume(piano: number) {
    this.pianoVolume = piano
    this.voice?.volume(piano)
  }

  load(song: Song) {
    this.pause()
    this.clearHands()
    if (!song.backing || this.song.backing !== song.backing) {
      this.releaseBacking()
      this.mix = 'Piano'
    }
    this.song = song
    this.loopRegion = undefined
    this.seek(0)
  }

  // Octave folding is a display aid on the 61-key controller. Preserve the
  // recorded piano octave on playback, including the low A and highest C.
  private pitch(n: Note) {
    return this.song.source || this.song.kind === 'Audio' ? clamp(n.pitchMidi, 21, 108) : pianoPitch(n.pitchMidi)
  }

  private resumeClock(now: number) {
    this.anchor = now
    this.offset = this.time
    this.syncBacking()
  }

  play(now = performance.now()) {
    if (this.playing || this.listening) return
    if (this.time >= this.song.duration) this.seek(this.loopRegion?.[0] ?? 0)
    this.previousTick = now
    this.playing = true
    this.resumeClock(now)
    this.restoreSustains()
    this.tick(now)
  }

  pause() {
    this.playing = false
    this.backing?.pause()
    this.silence()
  }

  seek(time: number, now = performance.now()) {
    this.silence()
    this.pending.clear()
    this.recent.clear()
    const segment = this.loop && this.loopRegion
    this.time = segment ? clamp(time, segment[0], segment[1] - .001) : clamp(time, 0, this.song.duration)
    this.cursor = lowerBound(this.song.notes, this.time)
    this.preload = this.cursor
    this.setCoach(this.coaching)
    this.resumeClock(now)
    this.restoreSustains()
    if (this.playing) this.tick(now)
  }

  setSpeed(value: number) {
    this.speed = clamp(value, .25, 1.25)
    this.anchor = performance.now()
    this.offset = this.time
    if (this.backing) this.backing.playbackRate = this.speed
  }

  setAuto(on: boolean) {
    this.auto = on
    if (!on) this.silence()
    else this.restoreSustains()
  }

  setWait(on: boolean) {
    this.wait = on
    if (on && !this.coaching) this.setCoach(true)
    if (!on && this.pending.size) {
      this.pending.clear()
      this.resumeClock(performance.now())
    }
  }

  private sound(n: Note) {
    if (this.mix === 'Instruments' || !this.auto || endOf(n) <= this.time) return
    const p = this.pitch(n)
    const lastEnd = this.sounding.get(p)
    if (lastEnd !== undefined) this.voice?.release(p, false)
    this.voice?.attack(p, n.amplitude, false)
    this.sounding.set(p, Math.max(endOf(n), lastEnd ?? 0))
  }

  private silence() {
    for (const pitch of this.sounding.keys()) this.voice?.release(pitch, false)
    this.sounding.clear()
    this.voice?.silence?.(false)
    this.trails.clear()
  }

  private restoreSustains() {
    if (!this.playing || !this.auto || this.pending.size || this.wait) return
    for (let i = 0; i < this.cursor; i++) {
      const note = this.song.notes[i]
      if (endOf(note) > this.time) this.sound(note)
    }
  }

  press(id: string, pitch: number, velocity = .75, now = performance.now()) {
    if (this.held.get(id) === pianoPitch(pitch)) return
    this.release(id)
    const p = pianoPitch(pitch)
    if (!id.startsWith('ear:') && ![...this.held.values()].includes(p)) this.voice?.attack(p, velocity, true)
    this.trails.delete(p)
    if (this.playing && this.coaching) {
      if (this.pending.size && !this.pending.has(p)) this.coach.strike([],p,this.time,this.speed,now,true)
      else this.coach.strike(this.song.notes,p,this.time,this.speed,now,this.pending.has(p))
    }
    this.held.set(id, p)
    if (!this.wait || !this.playing) return
    if (!this.pending.size) {
      this.recent.set(p, now)
      return
    }
    if (this.pending.delete(p) && !this.pending.size) {
      this.cursor = this.waitingUntil
      this.previousTick = now
      this.resumeClock(now)
    }
  }

  release(id: string) {
    const p = this.held.get(id)
    if (p === undefined) return
    this.held.delete(id)
    if (![...this.held.values()].includes(p)) {
      if (this.sustain) this.trails.add(p)
      this.voice?.release(p, true)
    }
  }

  clearHands(prefix = '') {
    for (const id of this.held.keys()) if (id.startsWith(prefix)) this.release(id)
    for (const id of this.pedals) if (id.startsWith(prefix)) this.pedal(id,false)
    if (!prefix) this.voice?.silence?.(true)
    this.recent.clear()
  }

  tick(now: number) {
    if (!this.playing || this.pending.size) return
    const { notes, duration } = this.song
    const stop = this.loop && this.loopRegion ? this.loopRegion[1] : duration
    if (this.coaching && this.previousTick) this.coach.seconds += Math.max(0, now - this.previousTick) / 1000
    this.previousTick = now
    while (this.preload < notes.length && notes[this.preload].startTimeSeconds < this.time + 1.4) {
      const n = notes[this.preload++]
      this.voice?.prefetch?.(this.pitch(n),n.amplitude)
    }
    const player = this.useBacking ? this.backing : undefined
    const target = player ? (player.ended ? duration : player.currentTime)
      : this.offset + Math.max(0, now - this.anchor) * this.speed / 1000
    this.time = Math.min(target, stop)
    const limit = this.time >= stop ? stop - 1e-7 : this.time
    while (this.cursor < notes.length && notes[this.cursor].startTimeSeconds <= limit) {
      const n = notes[this.cursor]
      if (this.wait) {
        this.waitingUntil = chordEnd(notes, this.cursor)
        while (this.waitingUntil > this.cursor + 1 && notes[this.waitingUntil-1].startTimeSeconds >= stop) --this.waitingUntil
        for (let j = this.cursor; j < this.waitingUntil; j++) {
          const p = pianoPitch(notes[j].pitchMidi)
          if (now - (this.recent.get(p) ?? -Infinity) > Math.max(110,60 / this.speed)) this.pending.add(p)
        }
        this.recent.clear()
        if (this.pending.size) {
          this.time = n.startTimeSeconds
          this.backing?.pause()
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
        if (this.sustain) this.trails.add(pianoPitch(p))
        this.sounding.delete(p)
      }
    }
    if (this.coaching) this.coach.advance(notes,this.time,this.speed,now,this.time >= stop)
    if (this.time >= stop) {
      this.finish(!this.loopRegion || !this.loop)
      if (this.loop && stop > 0) this.seek(this.loopRegion?.[0] ?? 0, now)
      else { this.pause(); this.onEnd() }
    }
  }

  dispose() {
    this.pause()
    this.clearHands()
    this.releaseBacking()
  }
}
