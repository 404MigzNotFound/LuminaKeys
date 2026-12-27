import { verify } from './analysis.ts'
import { chordsOf } from './harmony.ts'
import * as tf from '@tensorflow/tfjs'
import {setWasmPaths} from '@tensorflow/tfjs-backend-wasm'
import scalar from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'
import { BasicPitch, outputToNotesPoly } from '@spotify/basic-pitch'
import { rhythmOf, adjustAttacks } from './rhythm.ts'
import { transients } from './evidence.ts'
import type { Note } from './music.ts'
import { sampleRate as rate, candidate, joinWindow, refine } from './transcription.ts'

// The worker is dedicated to one file. Terminating it also cancels any in-flight
// model operations and frees the backend, even during a long CPU inference.
let model: Promise<BasicPitch>
async function prepare(url: string) {
  // TF.js 3's browser scheduler uses window.postMessage to poll WebGL fences.
  // A worker has its own timers and no Window or document.
  tf.env().platform.setTimeoutCustom = (callback, delay) => {
    self.setTimeout(() => callback(), delay)
  }
  // Resolve the binaries relative to this build, including offline
  // subdirectory installations. Keep WebGL and JS for incompatible clients.
  setWasmPaths({
    'tfjs-backend-wasm.wasm':scalar,
    'tfjs-backend-wasm-simd.wasm':simd,
    'tfjs-backend-wasm-threaded-simd.wasm':threaded,
  })
  if(!await tf.setBackend('wasm').catch(()=>false) &&
     !await tf.setBackend('webgl').catch(()=>false)) await tf.setBackend('cpu')
  await tf.ready()
  const detector = new BasicPitch(url)
  await detector.model
  return detector
}

async function analyze(pcm: Float32Array, mixed=false, side?:Float32Array,guide:Note[]=[],reference?:Int16Array) {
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
    // Basic Pitch 1.0.1 prepends half an overlap and retains 142
    // rows per frame. Frame in PCM to avoid a large stacked tensor and
    // a dtype-less tf.fill on the WASM backend. Drop each contour output
    // before processing the next window; only two 88-key heads are used.
    const size=2*rate-256, margin=15*256
    const frame=new Float32Array(size)
    const count=Math.floor(window.length*Math.floor(rate/256)/rate)
    for(let pos=-margin;frames.length<count && pos<window.length;pos+=size-2*margin){
      frame.fill(0)
      frame.set(window.subarray(Math.max(0,pos),pos+size),Math.max(0,-pos))
      tf.engine().startScope()
      try {
        const input=tf.tensor3d(frame,[1,size,1])
        const [f,o]=await detector.evaluateSingleFrame(input,0)
        const remaining=count-frames.length
        const read=async (output:tf.Tensor3D)=>{
          const rows=detector.unwrapOutput(output)
          return (rows.shape[0]>remaining ? rows.slice([0,0],[remaining,-1]) : rows).array()
        }
        frames.push(...await read(f))
        onsets.push(...await read(o))
      } finally {
        tf.engine().endScope()
      }
      postMessage({progress:(i+Math.min(stride,pcm.length-i)*frames.length/count)/pcm.length})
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
      if (match && match.window !== i && joinWindow(match.note,n,i/rate,start/rate)) continue
      if (at < i/rate-.04) continue
      previous.set(n.pitchMidi,{note:n,window:i})
      notes.push(n)
    }
  }
  postMessage({stage:'Checking attacks, pitch and sustain'})
  const detected:Note[]=notes.map(({pitchMidi,startTimeSeconds,durationSeconds,amplitude,peak,onset})=>
    ({pitchMidi,startTimeSeconds,durationSeconds,amplitude,confidence:.55*peak+.45*onset}))
  const pulses=transients(pcm,rate)
  const {result:cleaned,audit}=verify(detected,refine(notes,pcm,mixed,side,pulses),pcm,pulses,reference)
  postMessage({stage:'Checking rhythm, bass and chord changes'})
  const timing=rhythmOf([...cleaned,...guide].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds),pcm.length/rate,pulses)
  const result=adjustAttacks(cleaned,timing.grid,pulses)
  postMessage({notes:result,detected,audit,...timing,chords:chordsOf(result,timing.beat)})
}

self.addEventListener('unhandledrejection', () => {
  postMessage({ error: 'Audio analysis stopped unexpectedly. Please retry the file.' })
})

self.onmessage = (event: MessageEvent<{ model?: string, pcm?: Float32Array, mixed?:boolean, side?:Float32Array, guide?:Note[], reference?:Int16Array }>) => {
  if (event.data.model) {
    model = prepare(event.data.model)
    model.then(() => postMessage({ ready: true }), () => postMessage({ error: 'Could not load Basic Pitch. Retry the upload to reload the model.' }))
  }
  if (event.data.pcm) void analyze(event.data.pcm,event.data.mixed,event.data.side,event.data.guide,event.data.reference).finally(async()=>{
    const detector=await model.catch(()=>undefined)
    if(detector) (await detector.model).dispose()
  }).catch(() =>
    postMessage({ error: 'Transcription failed. Try a shorter, clearer recording.' }))
}
