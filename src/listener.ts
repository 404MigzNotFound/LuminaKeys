import { clamp, pianoPitch, songFromNotes } from './music.ts'
import type { Note } from './music.ts'

// Quadratic peak interpolation gives sub-bin pitch estimates. Reject harmonics
// of stronger fundamentals so a single voice doesn't become a stack of octaves.
export function detectChord(db: Float32Array, sampleRate: number) {
  const hz = sampleRate / (2 * db.length)
  const peaks: { frequency: number, level: number }[] = []
  for (let i = Math.max(1, Math.floor(61 / hz)); i <= Math.min(db.length - 2, 2200 / hz); i++) {
    const a = db[i-1], b = db[i], c = db[i+1]
    if (!(b > -61 && b > a && b >= c)) continue
    const delta = Number.isFinite(a + c) ? .5 * (a - c) / (a - 2 * b + c) : 0
    peaks.push({ frequency: (i + delta) * hz, level: b })
  }
  const strongest = Math.max(...peaks.map(p => p.level))
  const fundamentals: number[] = []
  const result = new Map<number, number>()
  for (const { frequency: f, level } of peaks) {
    if (level < strongest - 17) continue
    if (fundamentals.some(low => {
      const ratio = f / low
      return ratio >= 1.96 && Math.abs(ratio - Math.round(ratio)) < .022 * ratio
    })) continue
    const midi = Math.round(69 + 12 * Math.log2(f / 440))
    if (midi < 36 || midi > 96) continue
    fundamentals.push(f)
    result.set(midi, clamp((level + 65) / 50, .25, 1))
    if (result.size >= 6) break
  }
  return result
}

export class Listener {
  private context?: AudioContext
  private stream?: MediaStream
  private timer?: number
  private started = 0
  private notes: Note[] = []
  private active = new Map<number, Note>()
  private serial = 0

  async start(onKeys: (held: Map<number, number>) => void, onLost: () => void, record = true) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access needs HTTPS or localhost.')
    const serial = ++this.serial
    const ctx = this.context = new AudioContext({ latencyHint: 'interactive' })
    await ctx.resume()
    if (serial !== this.serial) return false
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false,
    })
    if (serial !== this.serial) {
      stream.getTracks().forEach(track => track.stop())
      return false
    }
    this.stream = stream
    stream.getAudioTracks()[0].onended = () => { if (serial === this.serial) onLost() }
    const input = ctx.createMediaStreamSource(stream)
    const fft = ctx.createAnalyser()
    fft.fftSize = 8192
    fft.smoothingTimeConstant = .38
    // Keep the capture graph rendering even on browsers that suspend disconnected
    // analysers. A zero-gain sink ensures the mic never feeds back into the room.
    const silent = ctx.createGain()
    silent.gain.value = 0
    input.connect(fft)
    fft.connect(silent)
    silent.connect(ctx.destination)
    const data = new Float32Array(fft.frequencyBinCount)
    this.started = performance.now()
    this.notes = []
    const lastSeen = new Map<number, number>()
    let previous = new Map<number, number>()
    this.timer = window.setInterval(() => {
      fft.getFloatFrequencyData(data)
      const pitches = detectChord(data, ctx.sampleRate)
      const now = (performance.now() - this.started) / 1000
      for (const [p, amplitude] of pitches) {
        lastSeen.set(p, now)
        if (previous.has(p) && !this.active.has(p)) {
          const note = { pitchMidi: p, amplitude, startTimeSeconds: Math.max(0, now - .04), durationSeconds: .08 }
          if (record) this.notes.push(note)
          this.active.set(p, note)
        }
      }
      previous = pitches
      const keys = new Map<number, number>()
      for (const [p, note] of this.active) {
        if (now - lastSeen.get(p)! > .115) this.active.delete(p)
        else {
          note.durationSeconds = Math.max(.08, now - note.startTimeSeconds)
          keys.set(pianoPitch(p), this.started + note.startTimeSeconds * 1000)
        }
      }
      onKeys(keys)
    }, 35)
    return true
  }

  stop() {
    ++this.serial
    window.clearInterval(this.timer)
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = undefined
    void this.context?.close()
    this.context = undefined
    this.active.clear()
    const notes = this.notes
    this.notes = []
    if (!notes.length) return
    const offset = notes[0].startTimeSeconds
    for (const n of notes) n.startTimeSeconds -= offset
    const duration = notes.reduce((max, n) => Math.max(max, n.startTimeSeconds + n.durationSeconds), 0)
    return songFromNotes('Mic session', 'Live transcription', notes, duration + .5, .6, 'Live')
  }
}
