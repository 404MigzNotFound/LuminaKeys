// Run on the audio thread, downstream of the actual piano compressor. Output
// stays silent so this extra connection can't double the playback level.
class PianoCapture extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const { start, duration } = options.processorOptions
    this.first = Math.round(start * sampleRate)
    this.nextReport = options.processorOptions.progress ? sampleRate : Infinity
    // Comparison takes are mono. Downloads ask for both channels, stored
    // back to back in one buffer.
    this.channels = options.processorOptions.channels ?? 1
    this.frames = Math.round(duration * sampleRate)
    this.buffer = new Float32Array(this.frames * this.channels)
  }

  process(inputs, outputs) {
    // In some Chromium worklets currentFrame briefly repeats, then jumps
    // forward even though consecutive input blocks contain continuous PCM.
    // Align once with the scheduled strike, then count rendered frames.
    const offset = this.offset ?? (currentFrame - this.first)
    const length = outputs[0][0].length
    const channels = inputs[0]
    for (let i=Math.max(0,-offset); i<length && offset+i<this.frames; i++) {
      if (!channels.length) continue
      if (this.channels === 2) {
        this.buffer[offset+i] = channels[0][i]
        this.buffer[this.frames+offset+i] = (channels[1] ?? channels[0])[i]
        continue
      }
      let sum = 0
      for (const channel of channels) sum += channel[i]
      this.buffer[offset+i] = sum/channels.length
    }
    this.offset = offset+length
    if (this.offset < this.frames) {
      // Report completed PCM, never wall time or an estimated position.
      // Direct waveform probes still get only the final transfer.
      if (this.offset >= this.nextReport) {
        this.port.postMessage(this.offset)
        this.nextReport += sampleRate
      }
      return true
    }
    this.port.postMessage(this.buffer,[this.buffer.buffer])
    return false
  }
}
registerProcessor('lumina-capture',PianoCapture)
