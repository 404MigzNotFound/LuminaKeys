import { Compressor, Frequency, Gain, Panner, PolySynth, Reverb, Sampler, Synth, getContext, start } from 'tone'
import { clamp } from './music.ts'
import type { Instrument } from './transport.ts'

export const presets = ['Grand Piano', 'Soft Piano', 'Bright Piano', 'Cinematic Piano'] as const
export type Preset = typeof presets[number]
const dynamics = [4, 8, 11, 15]
// Samples span the on-screen keys. Tone repitches the end samples for the
// remaining piano octaves instead of inventing out-of-bank URLs.
const rootOf = (m: number) => clamp(Math.round(m / 3) * 3, 36, 96)
const layerOf = (v: number) => v < .37 ? 4 : v < .59 ? 8 : v < .79 ? 11 : 15
const hz = (p: number) => Frequency(p, 'midi').toFrequency()
const lowMemory = () => ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4

interface Entry {
  root: number
  layer: number
  bytes: number
  pan: Panner
  samples: Sampler[]
  last: number
  busyUntil: number
}

interface Voice {
  entry?: Entry
  pitch: number
  manual: boolean
  down: boolean
  velocity: number
  start: number
}

// Decode only the working set. Manual and automatic playback share the PCM
// buffer but have separate release groups, even if they play the same note.
export class Piano implements Instrument {
  private limiter = new Compressor(-13, 3).toDestination()
  private output = new Gain(.78).connect(this.limiter)
  private room = new Reverb({ decay: 1.9, preDelay: .014, wet: .13 }).connect(this.output)
  private meter = getContext().createAnalyser()
  private wave = new Float32Array(256)
  private cache = new Map<string, Entry>()
  private voices = new Map<number, Voice>()
  private pedals = new Set<string>()
  private queued = new Set<string>()
  private busy = 0
  private closed = false
  private controller = new AbortController()
  private budget = (lowMemory() ? 38 : 112) * 1048576
  private fallback = [0, 1].map(() => new PolySynth(Synth, {
    oscillator: { type: 'custom', partials: [1, .42, .18, .08, .035] },
    envelope: { attack: .003, decay: 2, sustain: .025, release: .28, decayCurve: 'exponential' },
    volume: -10,
  }).connect(this.room))

  preset: Preset = 'Grand Piano'
  touch = .5
  ambience = .13
  onStatus = () => {}
  failed = false
  get ready() { return [...this.cache.values()].some(e => e.layer > 0) }
  get sustained() { return this.pedals.size > 0 }

  constructor() {
    getContext().lookAhead = .012
    this.meter.fftSize = this.wave.length
    this.output.connect(this.meter)
    const warm = lowMemory() ? [45, 57, 63, 69, 39, 75, 84, 93] :
      [45, 57, 63, 69, 72, 60, 75, 48, 54, 51, 66, 42, 39, 36, 78, 84, 90, 96]
    for (const p of warm)
      this.want(p + '-' + (p === 45 ? 11 : 8))
    this.want('pedal-D')
    this.want('pedal-U')
  }

  unlock() { return start() }
  volume(v: number) { this.output.gain.rampTo(v, .025) }
  setRoom(v: number) {
    this.ambience = clamp(v, 0, .55)
    this.room.wet.rampTo(this.ambience, .08)
  }
  setPreset(name: Preset) {
    this.preset = name
    this.setRoom([.13, .17, .07, .38][presets.indexOf(name)])
  }
  level() {
    this.meter.getFloatTimeDomainData(this.wave)
    let power = 0
    for (const s of this.wave) power += s * s
    return Math.min(1, Math.sqrt(power / this.wave.length) * 6)
  }

  private want(name: string, urgent = false) {
    const loaded = this.cache.get(name)
    if (loaded) { loaded.last = performance.now(); return loaded }
    if (this.closed || this.pending.has(name) || (!urgent && this.queued.has(name))) return
    if (urgent) this.queued = new Set([name, ...this.queued])
    else this.queued.add(name)
    this.pump()
  }

  private pending = new Set<string>()
  private pump() {
    while (!this.closed && this.busy < 4 && this.queued.size) {
      const key = this.queued.values().next().value!
      this.queued.delete(key)
      if (this.pending.has(key) || this.cache.has(key)) continue
      this.pending.add(key)
      ++this.busy
      void this.decode(key).catch(() => {
        if (!this.closed && !this.failed) { this.failed = true; this.onStatus() }
      }).finally(() => {
        this.pending.delete(key)
        --this.busy
        this.pump()
      })
    }
  }

  private async decode(key: string) {
    const response = await fetch('./c5-v1/' + key + '.mp3', { signal: this.controller.signal })
    if (!response.ok) throw new Error('Sample missing')
    const pcm = await getContext().decodeAudioData(await response.arrayBuffer())
    if (this.closed) return
    const [a,b] = key.split('-')
    const layer = Number(a) ? Number(b) : 0
    const root = layer ? Number(a) : Number(b) || 60
    const pan = new Panner(clamp((root - 63) / 112, -.27, .27)).connect(this.room)
    const samples = Array.from({length: layer ? 2 : 1}, () =>
      new Sampler({ urls: { [root]: pcm }, attack: .001, release: root < 55 ? .52 : .33,
        curve: 'exponential' }).connect(pan))
    const first = layer > 0 && !this.ready
    this.cache.set(key, { root, layer, bytes: pcm.length * pcm.numberOfChannels * 4,
      samples, pan, last: performance.now(), busyUntil: 0 })
    this.trim()
    if (first) this.onStatus()
  }

  private trim() {
    let size = 0
    for (const e of this.cache.values()) size += e.bytes
    if (size <= this.budget) return
    const used = new Set([...this.voices.values()].map(v => v.entry))
    for (const [key, e] of [...this.cache].sort((a,b) => a[1].last - b[1].last)) {
      if (used.has(e) || getContext().now() < e.busyUntil) continue
      this.free(e)
      this.cache.delete(key)
      size -= e.bytes
      if (size <= this.budget) break
    }
  }

  private free(e: Entry) {
    e.samples.forEach(s => s.dispose())
    e.pan.dispose()
  }

  private response(v: number, manual: boolean) {
    const curve = manual ? Math.pow(v, 1.7 - this.touch * 1.4) : v
    return clamp(curve + [0, -.2, .17, -.07][presets.indexOf(this.preset)], .08, 1)
  }

  // Warm upcoming notes without waiting for the slower AI worker or a full bank.
  prefetch(m: number, velocity: number) {
    const root = rootOf(m)
    this.want(root + '-' + layerOf(this.response(velocity, false)))
    this.want('up-' + root)
    if (root <= 87) this.want('ring-' + root)
  }

  private effect(key: string, gain: number) {
    const e = this.want(key)
    if (!e) return
    e.busyUntil = getContext().now() + 2.6
    e.last = performance.now()
    e.samples[0].triggerAttack(hz(e.root), undefined, gain)
  }

  attack(m: number, velocity: number, manual: boolean) {
    const id = m + (manual ? 128 : 0)
    const v = this.response(velocity, manual)
    const root = rootOf(m), layer = layerOf(v)
    this.finish(id, false)
    if (this.voices.size >= (lowMemory() ? 24 : 48)) {
      const victim = [...this.voices].find(([,s]) => !s.down) ?? this.voices.entries().next().value!
      this.finish(victim[0], false)
    }
    let entry = this.want(root + '-' + layer, true)
    // Use the closest loaded acoustic sample while the exact layer downloads.
    if (!entry) {
      let best = 9 + Math.abs(m - root)
      for (const e of this.cache.values()) {
        if (!e.layer) continue
        const d = Math.abs(e.root - m) + .65 * Math.abs(dynamics.indexOf(e.layer) - dynamics.indexOf(layer))
        if (d < best) { entry = e; best = d }
      }
    }
    const now = getContext().now()
    if (entry) entry.last = performance.now()
    const player = entry ? entry.samples[+manual] : this.fallback[+manual]
    player.triggerAttack(hz(m), now, .12 + .78 * v ** 1.25)
    this.voices.set(id, { entry, pitch: m, manual, down: true, start: now, velocity: v })
    this.want('up-' + root)
    if (root <= 87) this.want('ring-' + root)
  }

  release(m: number, manual: boolean) {
    const id = m + (manual ? 128 : 0)
    const v = this.voices.get(id)
    if (!v) return
    v.down = false
    this.effect('up-' + rootOf(m), v.velocity * .028)
    if (!this.sustained) this.finish(id, true)
  }

  private finish(id: number, resonance: boolean) {
    const v = this.voices.get(id)
    if (!v) return
    const now = getContext().now()
    if (v.entry) {
      v.entry.busyUntil = now + .65
      const player = v.entry.samples[+v.manual]
      player.release = (v.pitch < 55 ? .46 : .27) * (this.preset === 'Cinematic Piano' ? 1.6 : 1)
      player.triggerRelease(hz(v.pitch), now)
    } else this.fallback[+v.manual].triggerRelease(hz(v.pitch), now)
    const root = rootOf(v.pitch)
    if (resonance && root <= 87) this.effect('ring-' + root, .11 * v.velocity * Math.exp((v.start - now) * .9))
    this.voices.delete(id)
  }

  pedal(source: string, down: boolean) {
    const previous = this.sustained
    if (down) this.pedals.add(source)
    else this.pedals.delete(source)
    if (this.sustained === previous) return
    this.effect(down ? 'pedal-D' : 'pedal-U', .048)
    if (!down) for (const [id,v] of this.voices) if (!v.down) this.finish(id, true)
  }

  silence(manual: boolean) {
    for (const [id,v] of this.voices) if (v.manual === manual) this.finish(id, false)
    this.trim()
  }

  dispose() {
    this.closed = true
    this.controller.abort()
    this.cache.forEach(e => this.free(e))
    this.cache.clear()
    this.fallback.forEach(s => s.dispose())
    this.room.dispose()
    this.meter.disconnect()
    this.output.dispose()
    this.limiter.dispose()
  }
}
