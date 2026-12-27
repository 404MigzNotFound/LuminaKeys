import { clamp, pianoPitch, songFromNotes } from './music.ts'
import type { Note } from './music.ts'

// Quadratic peak interpolation gives sub-bin pitch estimates. Reject harmonics
// of stronger fundamentals so a single voice doesn't become a stack of octaves.
export function detectChord(db: Float32Array, sampleRate: number, floor=-61, expected?:ReadonlySet<number>) {
  const hz = sampleRate / (2 * db.length)
  const peaks: { frequency: number, level: number }[] = []
  for (let i = Math.max(1, Math.floor(61 / hz)); i <= Math.min(db.length - 2, 2200 / hz); i++) {
    const a = db[i-1], b = db[i], c = db[i+1]
    if (!(b > floor && b > a && b >= c)) continue
    const delta = Number.isFinite(a + c) ? .5 * (a - c) / (a - 2 * b + c) : 0
    peaks.push({ frequency: (i + delta) * hz, level: b })
  }
  const strongest = Math.max(...peaks.map(p => p.level))
  const fundamentals: {frequency:number,level:number}[] = []
  const result = new Map<number, number>()
  for (const { frequency: f, level } of peaks) {
    if (level < strongest - 17) continue
    const midi = Math.round(69 + 12 * Math.log2(f / 440))
    // A partially filled FFT can produce weak side lobes around a new
    // attack. Keep quiet chord members, but require a clear unexpected key.
    if (expected?.size && !expected.has(midi) && level < strongest - 8) continue
    if (fundamentals.some(low => {
      const ratio = f / low.frequency
      // Do not discard a dominant upper note merely because its subharmonic
      // was encountered first. Keep comparable peaks in a requested octave.
      if (level>low.level+4 || (expected?.has(midi) && level>low.level-3)) return false
      return ratio >= 1.96 && Math.abs(ratio - Math.round(ratio)) < .022 * ratio
    })) continue
    if (midi < 36 || midi > 96) continue
    fundamentals.push({frequency:f,level})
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

  async start(onKeys: (held: Map<number, number>) => void, onLost: () => void, record = true, expected?:()=>ReadonlySet<number>) {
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
    fft.smoothingTimeConstant = .18
    const quick=ctx.createAnalyser()
    quick.fftSize=2048
    quick.smoothingTimeConstant=0
    const short=new Float32Array(1024)
    // Keep the capture graph rendering even on browsers that suspend disconnected
    // analysers. A zero-gain sink ensures the mic never feeds back into the room.
    const silent = ctx.createGain()
    silent.gain.value = 0
    input.connect(quick)
    quick.connect(silent)
    input.connect(fft)
    fft.connect(silent)
    silent.connect(ctx.destination)
    const data = new Float32Array(fft.frequencyBinCount)
    this.started = performance.now()
    this.notes = []
    const lastSeen = new Map<number, number>()
    let previous = new Map<number, number>()
    let earlier = new Map<number, number>()
    let noise=-73, lastScan=-1, onset=-1, priorPower=-100
    const valleys=new Map<number,number>()
    this.timer = window.setInterval(() => {
      quick.getFloatFrequencyData(short)
      const now=(performance.now()-this.started)/1000
      let loudest=-120
      for (let i=2;i<100;i++) loudest=Math.max(loudest,short[i])
      if (now<1.25 && loudest< -43 && loudest> -105) noise+=(loudest-noise)*.09
      const attack=loudest>priorPower+6 && loudest>noise+9
      if (attack) onset=now
      priorPower=loudest
      if (!attack && now-lastScan<.025) return
      lastScan=now
      fft.getFloatFrequencyData(data)
      const target=expected?.()
      const pitches=detectChord(data,ctx.sampleRate,clamp(noise+10,-67,-46),target)
      for (const [p, amplitude] of pitches) {
        lastSeen.set(p, now)
        const bin=Math.round(440*2**((p-69)/12)*quick.fftSize/ctx.sampleRate)
        const power=Math.max(short[bin-1],short[bin],short[bin+1])
        const valley=valleys.get(p) ?? power
        const old=this.active.get(p)
        const repeat=old && now-old.startTimeSeconds>.10 && power>valley+6 && power>noise+10
        valleys.set(p,Math.min(valley,power))
        const stable = previous.has(p) && (!target?.size || target.has(p) || earlier.has(p))
        if (stable && (!old || repeat)) {
          const at=Math.max(0,now-onset<.13 ? onset-.012 : now-.04)
          if (old) old.durationSeconds=Math.max(.065,at-old.startTimeSeconds)
          valleys.set(p,power)
          const note = { pitchMidi: p, amplitude, startTimeSeconds: at, durationSeconds: .08 }
          if (record) this.notes.push(note)
          this.active.set(p, note)
        }
      }
      earlier = previous
      previous = pitches
      const keys = new Map<number, number>()
      for (const [p, note] of this.active) {
        if (now-lastSeen.get(p)! > (p < 48 ? .12 : .087)) { this.active.delete(p); valleys.delete(p) }
        else {
          note.durationSeconds = Math.max(.08, now - note.startTimeSeconds)
          keys.set(pianoPitch(p), this.started + note.startTimeSeconds * 1000)
        }
      }
      onKeys(keys)
    }, 15)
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
