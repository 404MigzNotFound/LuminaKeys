// Run on the audio thread, downstream of the actual piano compressor. Output
// stays silent so this extra connection can't double the playback level.
class PianoCapture extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const { start, duration } = options.processorOptions
    this.first = Math.round(start * sampleRate)
    this.buffer = new Float32Array(Math.round(duration * sampleRate))
  }

  process(inputs, outputs) {
    // In some Chromium worklets currentFrame briefly repeats, then jumps
    // forward even though consecutive input blocks contain continuous PCM.
    // Align once with the scheduled strike, then count rendered frames.
    const offset = this.offset ?? (currentFrame - this.first)
    const length = outputs[0][0].length
    const channels = inputs[0]
    for (let i=Math.max(0,-offset); i<length && offset+i<this.buffer.length; i++) {
      let sum = 0
      for (const channel of channels) sum += channel[i]
      if (channels.length) this.buffer[offset+i] = sum/channels.length
    }
    this.offset = offset+length
    if (this.offset < this.buffer.length) return true
    this.port.postMessage(this.buffer,[this.buffer.buffer])
    return false
  }
}
registerProcessor('lumina-capture',PianoCapture)
