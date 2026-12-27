import * as tf from '@tensorflow/tfjs'
import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch'
import { clean, beatOf } from './arrange.ts'
import type { Note } from './music.ts'

// The worker is dedicated to one file. Terminating it also cancels any in-flight
// model operations and frees the backend, even during a long CPU inference.
let model: Promise<BasicPitch>
async function prepare(url: string) {
  // TF.js 3's browser scheduler uses window.postMessage to poll WebGL fences.
  // A worker has its own timers and no Window or document.
  tf.env().platform.setTimeoutCustom = (callback, delay) => {
    self.setTimeout(() => callback(), delay)
  }
  await tf.ready()
  const detector = new BasicPitch(url)
  await detector.model
  return detector
}

async function analyze(pcm: Float32Array) {
  const detector = await model
  const rate = 22050
  const notes: Note[] = []
  // Overlap windows to keep both the model and onset detector away from seams.
  // Only accept attacks in the central interval, extending held notes at seams.
  const stride = rate * 30
  const previous = new Map<number, Note>()
  for (let i = 0; i < pcm.length; i += stride) {
    const start = Math.max(0, i - rate * 2)
    const end = Math.min(pcm.length, i + stride + rate * 2)
    const frames: number[][] = [], onsets: number[][] = []
    tf.engine().startScope()
    try {
      await detector.evaluateModel(pcm.subarray(start, end), (f, o) => {
        frames.push(...f)
        onsets.push(...o)
      }, progress => postMessage({ progress: (i + Math.min(stride, pcm.length - i) * progress) / pcm.length }))
    } finally {
      tf.engine().endScope()
    }
    if (!frames.length) continue
    const batch = noteFramesToTime(outputToNotesPoly(frames, onsets, .35, .27, 5))
    batch.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
    for (const n of batch) {
      const at = start / rate + n.startTimeSeconds
      const until = Math.min(at + n.durationSeconds, pcm.length / rate)
      if (at >= (i + stride) / rate || until <= i / rate || until <= at) continue
      const last = previous.get(n.pitchMidi)
      if (last && (at < i / rate || Math.abs(at - last.startTimeSeconds) < .045)
          && last.startTimeSeconds + last.durationSeconds >= at - .04) {
        last.durationSeconds = Math.max(last.durationSeconds, until - last.startTimeSeconds)
        continue
      }
      if (at < i / rate) continue
      const note = { pitchMidi: n.pitchMidi, startTimeSeconds: at, durationSeconds: until - at,
        amplitude: Math.min(1, Math.max(.25, n.amplitude)) }
      previous.set(n.pitchMidi, note)
      notes.push(note)
    }
  }
  const result = clean(notes)
  postMessage({ notes: result, beat: beatOf(result) })
}

self.addEventListener('unhandledrejection', () => {
  postMessage({ error: 'Audio analysis stopped unexpectedly. Please retry the file.' })
})

self.onmessage = (event: MessageEvent<{ model?: string, pcm?: Float32Array }>) => {
  if (event.data.model) {
    model = prepare(event.data.model)
    model.then(() => postMessage({ ready: true }), () => postMessage({ error: 'Could not load Basic Pitch. Retry the upload to reload the model.' }))
  }
  if (event.data.pcm) void analyze(event.data.pcm).catch(() =>
    postMessage({ error: 'Transcription failed. Try a shorter, clearer recording.' }))
}
