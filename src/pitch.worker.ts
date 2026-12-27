import * as tf from '@tensorflow/tfjs'
import { BasicPitch, outputToNotesPoly } from '@spotify/basic-pitch'
import { beatOf } from './arrange.ts'
import { sampleRate as rate, candidate, refine } from './transcription.ts'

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

async function analyze(pcm: Float32Array, mixed=false) {
  const detector = await model
  type Event = NonNullable<ReturnType<typeof candidate>>
  const notes: Event[] = []
  // Overlap windows to keep both the model and onset detector away from seams.
  // Only accept attacks in the central interval, extending held notes at seams.
  const stride = rate * 30
  const previous = new Map<number, { note:Event, window:number }>()
  for (let i = 0; i < pcm.length; i += stride) {
    const start = Math.max(0, i - rate * 2)
    const end = Math.min(pcm.length, i + stride + rate * 2)
    // Pad both edges to catch the first attack and avoid truncating the last
    // notes when the model limits the number of returned frames.
    const pad = 4096
    const window = new Float32Array(end-start+pad+8192)
    window.set(pcm.subarray(start,end),pad)
    const frames: number[][] = [], onsets: number[][] = []
    tf.engine().startScope()
    try {
      await detector.evaluateModel(window, (f, o) => {
        frames.push(...f)
        onsets.push(...o)
      }, progress => postMessage({ progress: (i + Math.min(stride, pcm.length - i) * progress) / pcm.length }))
    } finally {
      tf.engine().endScope()
    }
    if (!frames.length) continue
    const batch = outputToNotesPoly(frames, onsets, mixed ? .46 : .41, mixed ? .32 : .28, mixed ? 5 : 4, true, null, null, true, 6)
    batch.sort((a,b) => a.startFrame-b.startFrame)
    for (const raw of batch) {
      const n = candidate(raw,frames,onsets,(start-pad)/rate,pcm.length/rate)
      if (!n) continue
      const at = n.startTimeSeconds, until = at + n.durationSeconds
      if (at >= (i+stride)/rate || until <= i/rate) continue
      const match = previous.get(n.pitchMidi)
      if (match && match.window !== i) {
        const last = match.note
        const close = Math.abs(at-last.startTimeSeconds)<.045
        const overlaps = last.startTimeSeconds+last.durationSeconds>=at-.04
        // A held note crossing the left context edge can appear as a new
        // onset there. Only coalesce reports from different analysis runs.
        if (overlaps && (close || (at<i/rate && (n.onset<.44 || at<=start/rate+.08 ||
            at<=last.startTimeSeconds)))) {
          last.durationSeconds = Math.max(last.durationSeconds,until-last.startTimeSeconds)
          last.peak = Math.max(last.peak,n.peak)
          continue
        }
      }
      if (at < i/rate-.04) continue
      previous.set(n.pitchMidi,{note:n,window:i})
      notes.push(n)
    }
  }
  const result = refine(notes,pcm,mixed)
  postMessage({ notes: result, beat: beatOf(result) })
}

self.addEventListener('unhandledrejection', () => {
  postMessage({ error: 'Audio analysis stopped unexpectedly. Please retry the file.' })
})

self.onmessage = (event: MessageEvent<{ model?: string, pcm?: Float32Array, mixed?:boolean }>) => {
  if (event.data.model) {
    model = prepare(event.data.model)
    model.then(() => postMessage({ ready: true }), () => postMessage({ error: 'Could not load Basic Pitch. Retry the upload to reload the model.' }))
  }
  if (event.data.pcm) void analyze(event.data.pcm,event.data.mixed).catch(() =>
    postMessage({ error: 'Transcription failed. Try a shorter, clearer recording.' }))
}
