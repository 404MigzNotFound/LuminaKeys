import { backingVoices } from './backing.ts'
import { verify, measureTouch } from './analysis.ts'
import { chordsOf } from './harmony.ts'
import * as tf from '@tensorflow/tfjs'
import {configureWasm} from './wasm.ts'
import {decodeHeads} from './decoder.ts'
import { BasicPitch } from '@spotify/basic-pitch'
import { rhythmOf, adjustAttacks } from './rhythm.ts'
import { transients } from './evidence.ts'
import type { Note } from './music.ts'
import { sampleRate as rate, candidate, joinWindow, refine } from './transcription.ts'
import { cleanup } from './cleanup.ts'
import { tonalCenter } from './arrange.ts'
import { measureVelocity } from './touch.ts'
import { tuningOffset, retune, retuneRatio } from './tuning.ts'

// The worker is dedicated to one file. Terminating it also cancels any in-flight
// model operations and frees the backend, even during a long CPU inference.
let model: Promise<BasicPitch>
async function prepare(url: string) {
  // TF.js 3's browser scheduler uses window.postMessage to poll WebGL fences.
  // A worker has its own timers and no Window or document.
  tf.env().platform.setTimeoutCustom = (callback, delay) => {
    self.setTimeout(() => callback(), delay)
  }
  configureWasm()
  if(!await tf.setBackend('wasm').catch(()=>false) &&
     !await tf.setBackend('webgl').catch(()=>false)) await tf.setBackend('cpu')
  await tf.ready()
  const detector = new BasicPitch(url)
  await detector.model
  return detector
}

async function analyze(pcm: Float32Array, mixed=false, side?:Float32Array,guide:Note[]=[],reference?:Int16Array) {
  const detector = await model
  // Work at concert pitch, then report times on the source recording's clock.
  const tuning=tuningOffset(pcm,rate), ratio=tuning ? retuneRatio(tuning) : 1
  if(tuning){
    pcm=retune(pcm,tuning)
    side=side && retune(side,tuning)
    reference=reference && retune(reference,tuning)
    guide=guide.map(n=>({...n,startTimeSeconds:n.startTimeSeconds/ratio,durationSeconds:n.durationSeconds/ratio}))
  }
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
    const length=end-start+pad+8192
    const frames:Float32Array[]=[], onsets:Float32Array[]=[]
    // Basic Pitch 1.0.1 prepends half an overlap and retains 142
    // rows per frame. Frame in PCM to avoid a large stacked tensor and
    // a dtype-less tf.fill on the WASM backend. Drop each contour output
    // before processing the next window; only two 88-key heads are used.
    const size=2*rate-256, margin=15*256
    const frame=new Float32Array(size)
    const count=Math.floor(length*Math.floor(rate/256)/rate)
    for(let pos=-margin;frames.length<count && pos<length;pos+=size-2*margin){
      const at=start+pos-pad
      const a=Math.max(start,at),b=Math.min(end,at+size)
      if(a>at || b<at+size)frame.fill(0)
      if(b>a)frame.set(pcm.subarray(a,b),a-at)
      tf.engine().startScope()
      try {
        const input=tf.tensor3d(frame,[1,size,1])
        const [f,o]=await detector.evaluateSingleFrame(input,0)
        const remaining=count-frames.length
        const read=async (output:tf.Tensor3D,target:Float32Array[])=>{
          const rows=detector.unwrapOutput(output)
          const data=await rows.data() as Float32Array
          for(let j=0;j<Math.min(remaining,rows.shape[0]);j++)
            target.push(data.subarray(j*88,(j+1)*88))
        }
        await read(f,frames)
        await read(o,onsets)
      } finally {
        tf.engine().endScope()
      }
      postMessage({progress:(i+Math.min(stride,pcm.length-i)*frames.length/count)/pcm.length})
    }
    if (!frames.length) continue
    const batch = decodeHeads(frames,onsets,mixed)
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
  const {result:cleaned,audit}=verify(detected,refine(notes,pcm,mixed,side,pulses,tonalCenter(notes)),pcm,pulses,reference)
  postMessage({stage:'Checking rhythm, bass and chord changes'})
  const timing=rhythmOf([...cleaned,...guide].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds),pcm.length/rate,pulses)
  const result=adjustAttacks(cleaned,pulses)
  // Classify the instrumental bed first. A secondary singer, like the
  // tracked lead, can move over a held chord without changing its name.
  const chords=chordsOf(result,timing.beat)
  if(reference && guide.length){
    const extra=backingVoices(result,guide,reference)
    if(extra.length){
      result.push(...extra)
      result.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
      audit.counts.Recovered=(audit.counts.Recovered??0)+extra.length
    }
  }
  measureTouch(result,pcm)
  const tidy=cleanup(result,pcm)
  measureVelocity(tidy.notes,pcm)
  if(tidy.merged) audit.counts.Merged=(audit.counts.Merged??0)+tidy.merged
  if(tidy.rejected) audit.counts.Rejected=(audit.counts.Rejected??0)+tidy.rejected
  const clock=(n:Note)=>({...n,startTimeSeconds:n.startTimeSeconds*ratio,durationSeconds:n.durationSeconds*ratio})
  postMessage({notes:tidy.notes.map(clock),detected:detected.map(clock),audit,
    beat:timing.beat*ratio,rhythm:timing.rhythm,grid:timing.grid.map(b=>({...b,time:b.time*ratio})),
    chords:chords.map(c=>({...c,time:c.time*ratio,end:c.end*ratio}))})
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
