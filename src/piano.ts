import { Compressor, Frequency, Gain, PolySynth, Synth, getContext, start } from 'tone'
import type { Instrument } from './transport.ts'

// Separate keyboards ensure an automatic release never cuts off a player's note.
// The bright attack decays much faster than the warmer, slightly detuned body.
function keyboard(output: Gain) {
  const body = new PolySynth(Synth, {
    oscillator: { type: 'custom', partials: [1, .49, .2, .115, .045, .023, .013] },
    envelope: { attack: .004, decay: 2.8, sustain: .035, release: .33, decayCurve: 'exponential' },
    volume: -12,
  }).connect(output)
  const hammer = new PolySynth(Synth, {
    oscillator: { type: 'custom', partials: [.2, .34, .46, .25, .36, .13, .24, .09, .13, .04] },
    envelope: { attack: .001, decay: .32, sustain: 0, release: .09, decayCurve: 'exponential' },
    detune: 3.1, volume: -19,
  }).connect(output)
  return { body, hammer }
}

export class Piano implements Instrument {
  private limiter = new Compressor(-16, 4).toDestination()
  private gain = new Gain(.7).connect(this.limiter)
  private manual = keyboard(this.gain)
  private tutorial = keyboard(this.gain)

  constructor() {
    getContext().lookAhead = .015
  }
  unlock() { return start() }
  volume(value: number) { this.gain.gain.rampTo(value, .02) }

  attack(m: number, velocity: number, manual: boolean) {
    const { body, hammer } = manual ? this.manual : this.tutorial
    const hz = Frequency(m, 'midi').toFrequency()
    const t = getContext().now()
    body.triggerAttack(hz, t, velocity)
    hammer.triggerAttackRelease(hz, .21, t, velocity * velocity)
  }

  release(m: number, manual: boolean) {
    const { body } = manual ? this.manual : this.tutorial
    body.triggerRelease(Frequency(m, 'midi').toFrequency(), getContext().now())
  }

  dispose() {
    for (const pair of [this.manual, this.tutorial]) {
      pair.body.dispose()
      pair.hammer.dispose()
    }
    this.gain.dispose()
    this.limiter.dispose()
  }
}
