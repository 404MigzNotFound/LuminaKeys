import { chordEnd, clamp, demos, endOf, lowerBound, pianoPitch } from './music.ts'
import { calibration, inputAge } from './timing.ts'
import { Scheduler } from './scheduler.ts'
import { Coach, targetsFor, type Take } from './practice.ts'
import type { Note, Song } from './music.ts'

export interface Instrument {
  clock?(): number
  readonly clockRunning?: boolean
  presentationClock?():number
  readonly scheduleAhead?: { min:number, max:number }
  attack(pitch:number, velocity:number, manual:boolean, when?:number, id?:number, channel?:number, offset?:number, lead?:boolean): void
  release(pitch:number, manual:boolean, when?:number, id?:number, quiet?:boolean): void
  volume(value: number): void
  pedal?(source:string, down:boolean, depth?:number, when?:number, quiet?:boolean): void
  silence?(manual: boolean): void
  preloadSeconds?(playing:boolean): number
  resetPhrase?(): void
  prefetch?(pitch: number, velocity: number, score?:readonly Note[], next?:number): void
  level?(): number
}

// A File is analysis input only. The optional media clock belongs exclusively
// to the separated accompaniment, never to the original recording.
export type Mix = 'Piano' | 'Instruments' | 'Both'

export class Transport {
  song = demos[0]
  coach = new Coach()
  targets = targetsFor(this.song.notes)
  fullRange = false
  private scheduler = new Scheduler(at=>this.warmPhrase(at))
  private gate = new Map<number,number>()
  private passes = 0
  private attempted = false
  private gateCursor = 0
  private manual = new Map<string,number>()
  wrongPitch?: number
  heard = ''
  wake = (_paintOnly=false) => {}
  get gateNotes() { return [...this.gate.values()].map(i=>this.targets[i]) }
  get nextTarget() { return this.targets[this.gateCursor] }
  setFullRange(value:boolean) {
    this.fullRange = value
    this.targets = targetsFor(this.song.notes,value)
    this.seek(this.time)
  }
  private schedule(heldSpeed=this.speed) {
    this.scheduler.cancel()
    if (this.playing && this.auto && !this.wait && this.mix !== 'Instruments' && this.voice?.clock)
      this.scheduler.start(this.voice,this.song,this.time,this.speed,
        this.loop && this.loopRegion ? this.loopRegion[1] : this.song.duration,this.useBacking ? this.backing : undefined,undefined,heldSpeed)
  }
  private warmPhrase(at=this.time) {
    const notes = this.song.notes
    const seconds=this.voice?.preloadSeconds?.(this.playing) ?? 1.8
    const stop=this.loop && this.loopRegion ? this.loopRegion[1] : this.song.duration
    const until=Math.min(stop,at+seconds*(this.playing?this.speed:1))
    while (this.preload < notes.length && notes[this.preload].startTimeSeconds < until) {
      const n = notes[this.preload++]
      this.voice?.prefetch?.(this.pitch(n),n.amplitude,notes,this.preload)
    }
  }
  coaching = false
  autoSpeed = false
  adaptive = false
  fingers = false
  ear = false
  visualRevision = 0
  clockRevision = 0
  colors = ['#bb66ff','#32dfff']
  effects = true
  theme: 'clean' | 'glow' = 'glow'
  loopRegion?: [number, number]
  private pedals = new Map<string, number>()
  confirmations = new Map<number,number>()
  trails = new Set<number>()
  private preload = 0
  private previousTick = 0
  private finished = false
  onTake = (_song: Song, _result: Take) => {}
  onEnd = () => {}
  onPosition = () => {}
  get sustain() {
    for (const depth of this.pedals.values()) if (depth >= .5) return true
    return false
  }
  get pianoStart() { return this.scheduler.startPosition }
  get pianoRunning() { return this.scheduler.active && this.voice?.clockRunning===true }
  level() { return this.voice?.level?.() ?? 0 }

  pedal(source: string, down: boolean, depth=Number(down)) {
    if (depth > 0) this.pedals.set(source,depth)
    else this.pedals.delete(source)
    this.voice?.pedal?.(source,down,depth)
    this.wake()
    if (!this.sustain) this.trails.clear()
    this.visualRevision++
  }
  setEar(value: boolean) {
    if (this.ear === value) return
    this.ear = value
    this.clearHands('ear:')
    this.resumeClock(performance.now())
    this.schedule()
  }
  setSection(range?: [number,number]) {
    this.loopRegion = range
    if (range) this.loop = true
    this.seek(range?.[0] ?? this.time)
  }
  setCoach(on: boolean) {
    if (this.coaching !== on) this.passes = 0
    this.confirmations.clear()
    this.coaching = on
    this.attempted = false
    this.coach.reset(lowerBound(this.targets,this.time))
    this.wrongPitch = undefined
    this.wake()
    this.finished = false
    this.previousTick = 0
  }
  private finish(whole: boolean) {
    if (!this.coaching || this.finished) return
    this.finished = true
    if (!this.coach.correct && !this.coach.errors) return
    const result = this.coach.result(whole,this.wait)
    this.onTake(this.song, result)
    // Expiring targets while listening is not an attempt. In a loop,
    // adaptive practice would otherwise slow every pass without input.
    if(!this.attempted){ this.passes=0; return }
    const strong = (this.autoSpeed || this.adaptive) && !this.wait && result.accuracy >= 90 &&
      (result.timing ?? 0) >= 85 && (result.expected ?? 0) >= 3
    this.passes = strong ? this.passes+1 : 0
    if(this.adaptive && !this.wait && (result.expected??0)>=3 &&
       (result.accuracy<70 || (result.timing??100)<60)) {
      this.setSpeed(Math.max(.25,Math.round((this.speed-.05)*100)/100),true)
      return
    }
    if (this.passes >= 2) this.setSpeed(Math.round((this.speed + .05) * 100) / 100,true)
  }
  time = 0
  playing = false
  calibrationMs = calibration()
  speed = 1
  private selectedSpeed = 1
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
  private recent = new Set<number>()
  private voice?: Instrument
  private playbackId = 0
  private backing?: HTMLAudioElement
  mix: Mix = 'Piano'
  instrumentVolume = .7
  onError = (_message:string) => {}

  get useBacking() {
    return this.mix !== 'Piano' && !!this.backing && !this.ear
  }
  private releaseBacking() {
    const player = this.backing
    if (!player) return
    ++this.playbackId
    player.onerror = null
    this.backing = undefined
    player.pause()
    URL.revokeObjectURL(player.src)
    player.removeAttribute('src')
    player.load()
  }
  private backingFailed(player:HTMLAudioElement) {
    if (player !== this.backing) return
    const audible = this.useBacking
    this.releaseBacking()
    this.mix = 'Piano'
    if (audible) {
      this.auto = true
      this.resumeClock(performance.now())
      this.restoreSustains()
    }
    this.onError('Instrumental audio is unavailable. Switched to piano playback.')
  }
  private syncBacking() {
    const id = ++this.playbackId
    const player = this.backing
    if (!player) return
    if (!this.useBacking || !this.playing || this.pending.size) {
      player.pause()
      return
    }
    player.playbackRate = this.speed
    player.currentTime = this.time
    void player.play().catch((error:DOMException)=>{
      if (id === this.playbackId && error.name !== 'AbortError') this.backingFailed(player)
    })
  }
  setInstrumentVolume(value:number) {
    this.instrumentVolume = clamp(value,0,1)
    if (this.backing) this.backing.volume = this.instrumentVolume
  }
  setMix(mix:Mix) {
    // An explicit piano route must be audible even after silent practice.
    // Wait mode still owns the keys until the player leaves it.
    if (mix === this.mix) {
      if (mix !== 'Instruments' && !this.auto && !this.wait) this.setAuto(true)
      return
    }
    if (mix !== 'Piano' && !this.backing) {
      const blob = this.song.backing
      if (!blob) return
      const player = new Audio(URL.createObjectURL(blob))
      player.onerror = () => this.backingFailed(player)
      player.preservesPitch = true
      player.volume = this.instrumentVolume
      this.backing = player
    }
    this.snapshot()
    const previous = this.mix
    this.mix = mix
    if (mix !== 'Instruments' && !this.wait) this.auto = true
    // Switching between Instruments and Both should leave the running stem
    // alone. Seek it only when entering from piano, and schedule exactly once.
    if (mix === 'Instruments') this.silence()
    if (mix === 'Piano' || previous === 'Piano') this.resumeClock(performance.now())
    if (previous === 'Instruments' || (!this.voice?.clock && mix !== 'Instruments')) this.restoreSustains()
    else if (mix !== 'Instruments') this.schedule()
  }

  connect(voice: Instrument) {
    this.voice = voice
    voice.volume(this.pianoVolume)
    this.preload = this.cursor
    this.warmPhrase()
  }

  setVolume(piano: number) {
    this.pianoVolume = piano
    this.voice?.volume(piano)
  }

  load(song: Song, samePerformance=false) {
    this.pause()
    // A lesson count-in or an adaptive take owns only this performance.
    // Keep that tempo across an arrangement change, not a new import.
    if(!samePerformance)this.setSpeed(this.selectedSpeed)
    this.clearHands()
    if (!song.backing || this.song.backing !== song.backing) {
      this.releaseBacking()
      this.mix = 'Piano'
    }
    this.scheduler.reset()
    this.scheduler.prepare(song)
    this.song = song
    this.targets = targetsFor(song.notes,this.fullRange)
    this.loopRegion = undefined
    this.seek(0)
  }

  // Octave folding is a display aid on the 61-key controller. Preserve the
  // recorded piano octave on playback, including the low A and highest C.
  private pitch(n: Note) {
    return clamp(n.pitchMidi,21,108)
  }

  private resumeClock(now: number) {
    ++this.clockRevision
    this.anchor = now
    this.offset = this.time
    this.syncBacking()
  }

  play(now = performance.now()) {
    if (this.playing || this.listening) return
    if (this.time >= this.song.duration) this.seek(this.loop && this.loopRegion ? this.loopRegion[0] : 0,now,true)
    this.previousTick = now
    this.playing = true
    // The Play gesture already updates its controls. Only the canvas
    // needs another frame unless a practice prompt or grade changes.
    this.wake(!this.coaching && !this.wait)
    this.resumeClock(now)
    this.restoreSustains()
    this.tick(now)
  }

  private snapshot() {
    if(this.playing && !this.pending.size) {
      const at=this.useBacking ? this.backing!.currentTime : this.scheduler.position
      if(at!==undefined) this.time=clamp(at,0,this.loop && this.loopRegion ? this.loopRegion[1] : this.song.duration)
    }
  }

  pause() {
    this.snapshot()
    ++this.playbackId
    this.playing = false
    this.wake()
    this.backing?.pause()
    this.silence()
  }

  seek(time: number, now = performance.now(), repeat = false) {
    if (!repeat) this.passes = 0
    this.gate.clear()
    this.silence()
    this.pending.clear()
    this.recent.clear()
    const segment = this.loop && this.loopRegion
    this.time = segment ? clamp(time, segment[0], segment[1] - .001) : clamp(time, 0, this.song.duration)
    this.cursor = lowerBound(this.song.notes, this.time)
    this.gateCursor = lowerBound(this.targets,this.time)
    this.preload = this.cursor
    this.voice?.resetPhrase?.()
    // The forward cursor excludes sustained notes that started before
    // a seek. Warm these first, even while paused, at their true velocity.
    if(this.voice?.prefetch && this.cursor) {
      // A MIDI key can already be up while its damper is still lifted.
      // Only the uninterrupted pedal interval on that channel counts.
      const heldSince=new Map<number,number>()
      for(const {time,channel,value} of this.song.pedals??[]){
        if(time>=this.time) break
        if(value<.5) heldSince.delete(channel)
        else if(!heldSince.has(channel)) heldSince.set(channel,time)
      }
      for(let i=0;i<this.cursor;i++) {
        const n=this.song.notes[i]
        const from=heldSince.get(n.channel??0)??this.time
        if(endOf(n)>from) this.voice.prefetch(this.pitch(n),n.amplitude)
      }
    }
    this.warmPhrase()
    this.setCoach(this.coaching)
    this.resumeClock(now)
    this.restoreSustains()
    if (this.playing) this.tick(now)
  }

  setSpeed(value: number, practice=false) {
    const speed = clamp(value, .25, 1.25)
    if (!practice) this.selectedSpeed = speed
    if (speed === this.speed) return
    ++this.clockRevision
    this.snapshot()
    this.passes = 0
    // Held strings have been decaying since their strike at the old speed.
    const previous = this.speed
    this.speed = speed
    this.anchor = performance.now()
    this.offset = this.time
    if (this.backing) this.backing.playbackRate = this.speed
    this.schedule(previous)
  }

  setLoop(on: boolean) {
    this.loop = on
    this.passes = 0
    if (on && this.loopRegion) this.seek(this.loopRegion[0])
    // Removing the loop only opens the scheduling horizon. Restarting
    // from the previous draw replays keys already heard since that frame.
    else if (!on) this.scheduler.extendTo(this.song.duration)
  }

  setAuto(on: boolean) {
    if (this.auto === on) return
    const now = performance.now()
    if (this.playing && !this.wait && !this.pending.size) {
      if (this.useBacking || this.scheduler.active) this.snapshot()
      else this.time = Math.min(this.song.duration,this.offset+Math.max(0,now-this.anchor)*this.speed/1000)
      this.anchor = now
      this.offset = this.time
      ++this.clockRevision
    }
    this.auto = on
    this.wake()
    if (!on) this.silence()
    else this.restoreSustains()
  }

  setWait(on: boolean) {
    if (this.wait === on) return
    this.snapshot()
    this.wait = on
    this.passes = 0
    this.pending.clear()
    this.gate.clear()
    this.recent.clear()
    this.silence()
    this.cursor = lowerBound(this.song.notes,this.time)
    this.gateCursor = lowerBound(this.targets,this.time)
    this.setCoach(on || this.coaching)
    this.resumeClock(performance.now())
    this.restoreSustains()
  }

  private sound(n: Note) {
    if (this.scheduler.active || this.mix === 'Instruments' || !this.auto || endOf(n) <= this.time) return
    const p = this.pitch(n)
    const lastEnd = this.sounding.get(p)
    if (lastEnd !== undefined) this.voice?.release(p, false)
    this.voice?.attack(p, n.amplitude, false)
    this.sounding.set(p, Math.max(endOf(n), lastEnd ?? 0))
  }

  private silence() {
    const scheduled = this.scheduler.active
    this.scheduler.cancel()
    for (const pitch of this.sounding.keys()) this.voice?.release(pitch, false)
    this.sounding.clear()
    if (!scheduled) this.voice?.silence?.(false)
    this.trails.clear()
  }

  private restoreSustains() {
    if (!this.playing || !this.auto || this.pending.size || this.wait) return
    this.schedule()
    if (this.scheduler.active) return
    for (let i = 0; i < this.cursor; i++) {
      const note = this.song.notes[i]
      if (endOf(note) > this.time) this.sound(note)
    }
  }

  press(id:string, pitch:number, velocity=.75, now=performance.now(), detectedAt=now) {
    const raw = clamp(pitch,0,127)
    const p = this.fullRange ? raw : pianoPitch(raw)
    if (this.held.get(id) === raw) return
    this.release(id)
    if (!id.startsWith('ear:')) {
      const sound = clamp(raw,21,108)
      if (![...this.manual.values()].includes(sound)) this.voice?.attack(sound,velocity,true)
      this.manual.set(id,sound)
    }
    this.held.set(id,raw)
    this.trails.delete(pianoPitch(raw))
    this.wake()
    if (!this.playing) return
    const clock=this.useBacking ? this.backing!.currentTime : this.scheduler.position
    const position=clock===undefined ? this.offset+Math.max(0,now-this.anchor)*this.speed/1000 :
      clock-(this.useBacking || this.voice?.presentationClock ? inputAge(now)*this.speed : 0)
    const at=position-(id.startsWith('ear:') ? 0 : this.calibrationMs*this.speed/1000)
    if (!this.wait) {
      if (this.coaching) {
        this.attempted = true
        const hits = this.coach.correct
        this.coach.strike(this.targets,p,at,this.speed,now,false)
        if (this.coach.correct > hits) this.confirmations.set(pianoPitch(p),detectedAt)
      }
      return
    }
    if (!this.pending.size) {
      // Pre-hits are tentative until the next gate opens. Never grade twice.
      for (let i=this.gateCursor; i<this.targets.length; i++) {
        const n=this.targets[i]
        if (n.startTimeSeconds-at > .110001*this.speed) break
        if (n.pitchMidi===p && !this.recent.has(i)) { this.recent.add(i); break }
      }
      return
    }
    const index = this.gate.get(p)
    if (index === undefined) {
      this.wrongPitch = p
      if (this.coaching) this.coach.wrong(now,this.time)
      return
    }
    this.wrongPitch = undefined
    if (this.coaching) this.coach.accept(index,this.time,now)
    this.confirmations.set(pianoPitch(p),detectedAt)
    this.pending.delete(p)
    this.gate.delete(p)
    if (!this.pending.size) {
      this.gateCursor = this.waitingUntil
      this.previousTick = detectedAt
      this.resumeClock(detectedAt)
    }
  }

  release(id: string) {
    const raw = this.held.get(id)
    if (raw === undefined) return
    this.held.delete(id)
    const sound = this.manual.get(id)
    if (sound !== undefined && this.manual.delete(id) && ![...this.manual.values()].includes(sound)) {
      if (this.sustain) this.trails.add(pianoPitch(raw))
      this.voice?.release(sound,true)
    }
    this.wake()
  }

  clearHands(prefix = '') {
    for (const id of this.held.keys()) if (id.startsWith(prefix)) this.release(id)
    for (const id of this.pedals.keys()) if (id.startsWith(prefix)) this.pedal(id,false)
    if (!prefix) this.voice?.silence?.(true)
    this.recent.clear()
  }

  tick(now: number) {
    if (!this.playing || this.pending.size) return
    const { notes, duration } = this.song
    const stop = this.loop && this.loopRegion ? this.loopRegion[1] : duration
    if (this.coaching && this.previousTick) this.coach.seconds += Math.max(0, now - this.previousTick) / 1000
    this.previousTick = now
    const player = this.useBacking ? this.backing : undefined
    const target = player ? (player.ended ? duration : player.currentTime)
      : this.scheduler.position ?? this.offset + Math.max(0, now - this.anchor) * this.speed / 1000
    this.time = Math.min(target, stop)
    const limit = this.time >= stop ? stop - 1e-7 : this.time
    if (this.wait) {
      const targets = this.targets
      while (this.gateCursor < targets.length && targets[this.gateCursor].startTimeSeconds <= limit) {
        const first = this.gateCursor
        this.waitingUntil = chordEnd(targets,first)
        const encountered = new Set<number>()
        for (let j=first; j<this.waitingUntil; j++) {
          const n = targets[j], p = n.pitchMidi
          if (n.startTimeSeconds >= stop || encountered.has(p)) { this.waitingUntil=j; break }
          encountered.add(p)
          if (this.recent.delete(j)) {
            if (this.coaching) this.coach.accept(j,n.startTimeSeconds,now)
            this.confirmations.set(pianoPitch(p),now)
          } else {
            this.gate.set(p,j)
            this.pending.add(p)
          }
        }
        if (this.pending.size) {
          this.time = targets[first].startTimeSeconds
          this.warmPhrase()
          this.backing?.pause()
          return
        }
        this.gateCursor = this.waitingUntil
      }
    } else {
      while (this.cursor < notes.length && notes[this.cursor].startTimeSeconds <= limit) {
        this.sound(notes[this.cursor++])
      }
    }
    this.warmPhrase()
    for (const [p, end] of this.sounding) {
      if (end <= this.time) {
        this.voice?.release(p, false)
        if (this.sustain) this.trails.add(pianoPitch(p))
        this.sounding.delete(p)
      }
    }
    if (this.coaching) this.coach.advance(this.targets,this.time,this.speed,now,this.time >= stop)
    if (this.time >= stop) {
      this.finish(!this.loopRegion || !this.loop)
      if (this.loop && stop > 0) this.seek(this.loopRegion?.[0] ?? 0, now,true)
      else { this.pause(); this.onEnd() }
    }
  }

  dispose() {
    this.pause()
    this.scheduler.reset()
    this.clearHands()
    this.releaseBacking()
  }
}
