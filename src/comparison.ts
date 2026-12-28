import { decodeRecording } from './recording.ts'
import { centered } from './evidence.ts'
import { getContext } from 'tone'
import captureURL from './capture.js?url&no-inline'
import { Scheduler } from './scheduler.ts'
import type { Piano } from './piano.ts'
import type { Song } from './music.ts'

const rate = 16000
// One weak decode for repeated comparisons. Memory pressure can release it.
let cached:WeakRef<AudioBuffer>|undefined
let last:WeakRef<File>|undefined
let cachedVersion=0
async function originalBuffer(file:File,version:number) {
  const previous=cachedVersion===version && last?.deref()===file ? cached?.deref() : undefined
  if(previous) return previous
  const decoded=await decodeRecording(file,rate,version)
  if(typeof WeakRef!=='undefined'){
    cachedVersion=version
    last=new WeakRef(file)
    cached=new WeakRef(decoded)
  }
  return decoded
}

// Export a short, local A/B reference. Never feed the original to the main
// transport or a recording service. Both excerpts share the same time span.
function comparisonWav(reference:Float32Array, piano:Float32Array) {
  const gap = rate/2
  const samples = 2*piano.length+gap
  const buf = new ArrayBuffer(44+2*samples)
  const view = new DataView(buf)
  const tag = (pos:number,value:string) => {
    for(let i=0;i<value.length;i++) view.setUint8(pos+i,value.charCodeAt(i))
  }
  tag(0,'RIFF')
  view.setUint32(4,buf.byteLength-8,true)
  tag(8,'WAVEfmt ')
  view.setUint32(16,16,true)
  view.setUint16(20,1,true)
  view.setUint16(22,1,true)
  view.setUint32(24,rate,true)
  view.setUint32(28,rate*2,true)
  view.setUint16(32,2,true)
  view.setUint16(34,16,true)
  tag(36,'data')
  view.setUint32(40,samples*2,true)
  function write(data:Float32Array, at:number) {
    let peak=.01
    for (const x of data) peak=Math.max(peak,Math.abs(x))
    for (let i=0;i<data.length;i++) {
      const fade=Math.min(1,i/80,(data.length-i)/80)
      view.setInt16(44+2*(at+i),Math.round(30000*fade*data[i]/peak),true)
    }
  }
  write(reference,0)
  write(piano,piano.length+gap)
  return new Blob([buf],{type:'audio/wav'})
}

export async function compare(piano:Piano,song:Song,from:number,until:number,signal:AbortSignal) {
  if (!song.source) throw new Error('Missing original recording')
  const duration = Math.min(8,until-from,song.duration-from)
  const length = Math.round(duration*rate)
  const ctx=getContext()
  await piano.unlock()
  signal.throwIfAborted()
  await ctx.addAudioWorkletModule(captureURL)
  piano.resetPhrase()
  // Use the same rolling working set as the transport. Preloading the
  // entire excerpt can evict its opening notes on a small device.
  let cursor=0
  function warm(at:number) {
    const stop=Math.min(from+duration,at+piano.preloadSeconds(true))
    while(cursor<song.notes.length && song.notes[cursor].startTimeSeconds<stop) {
      const n=song.notes[cursor++]
      if(n.startTimeSeconds+n.durationSeconds>from) piano.prefetch(n.pitchMidi,n.amplitude)
    }
  }
  warm(from)
  const original = await originalBuffer(song.source,song.analysisVersion??0)
  const reference = new Float32Array(length)
  const start = Math.round(rate*from)
  const channel=(i:number)=>original.getChannelData(i).subarray(start,start+length)
  if(original.numberOfChannels===2) reference.set(centered(channel(0),channel(1)))
  else for(let c=0;c<original.numberOfChannels;c++) {
    const data=channel(c)
    for(let i=0;i<data.length;i++) reference[i]+=data[i]/original.numberOfChannels
  }
  signal.throwIfAborted()
  const scheduler = new Scheduler()
  const release=await piano.prepareCapture(signal,song.notes,from,from+duration)
  try {
    const fallbacks=piano.missingSamples
    const epoch=piano.clock()+.05
    const node = ctx.createAudioWorkletNode('lumina-capture',{
      outputChannelCount:[1],processorOptions:{start:epoch,duration,progress:true}
    })
    const detach = piano.monitor(node)
    const preload=window.setInterval(()=>warm(from+piano.clock()-epoch),80)
    let timer=0
    let abort=()=>{}
    let samples:Float32Array
    try {
      samples=await new Promise<Float32Array>((resolve,reject)=>{
        abort=()=>reject(new DOMException('Cancelled','AbortError'))
        signal.addEventListener('abort',abort,{once:true})
        // Audio processing can fall behind wall time under load. Renew
        // only on completed audio, with the same four-second stall margin.
        let frames=-1
        const watch=(completed:number)=>{
          if(!Number.isInteger(completed) || completed<=frames || completed>duration*ctx.sampleRate)return
          frames=completed
          clearTimeout(timer)
          const remaining=duration-completed/ctx.sampleRate
          timer=window.setTimeout(()=>reject(new Error('Capture timed out')),remaining*1000+4000)
        }
        node.port.onmessage=e=>{
          if(typeof e.data==='number')watch(e.data)
          else resolve(e.data)
        }
        node.onprocessorerror=()=>reject(new Error('Capture failed'))
        watch(0)
        scheduler.start(piano,song,from,1,from+duration,undefined,epoch)
      })
    } finally {
      clearTimeout(timer)
      clearInterval(preload)
      signal.removeEventListener('abort',abort)
      scheduler.cancel()
      detach()
      node.port.onmessage=null
      node.port.close()
    }
    if(piano.missingSamples!==fallbacks) throw new Error('Sample fallback during capture')
    const offline = new OfflineAudioContext(1,length,rate)
    const buffer = offline.createBuffer(1,samples.length,ctx.sampleRate)
    buffer.getChannelData(0).set(samples)
    const src = offline.createBufferSource()
    src.buffer=buffer
    src.connect(offline.destination)
    src.start()
    const take = (await offline.startRendering()).getChannelData(0)
    if (!take.some(x=>Math.abs(x)>.0001)) throw new Error('Silent section')
    const wav = comparisonWav(reference,take)
    return new Promise<string>((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(String(reader.result))
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(wav)
    })
  } finally {release()}
}
