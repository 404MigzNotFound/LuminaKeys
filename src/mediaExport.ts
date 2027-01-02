import { getContext } from 'tone'
import { encodeMp3 } from './mp3.ts'
import type { Piano } from './piano.ts'
import { Scheduler } from './scheduler.ts'
import { cleanTitle, endOf, nameOf, type Song } from './music.ts'
import captureURL from './capture.js?url&no-inline'

const tail = 1.5
export type Progress = (fraction:number)=>void
export type Look = { theme:'clean'|'glow', colors:string[] }

// Play the arrangement once at normal speed, in real time, while `tick`
// reports the position that is currently audible.
async function perform(piano:Piano, song:Song, signal:AbortSignal, begin:(epoch:number,length:number)=>void,
    tick:(at:number)=>void, done:Promise<unknown>|undefined) {
  const length=song.duration+tail
  const keys=[...song.notes].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const release=await piano.prepareCapture(signal,keys,0,Math.min(8,song.duration))
  const scheduler=new Scheduler()
  let cursor=0, timer=0, fail=(_:unknown)=>{}
  const abort=()=>fail(new DOMException('Cancelled','AbortError'))
  const hidden=()=>{ if(document.hidden) fail(new Error('Recording stopped. Keep this tab visible until it finishes.')) }
  try {
    piano.resetPhrase()
    const epoch=piano.clock()+.1
    await new Promise<void>((resolve,reject)=>{
      fail=reject
      signal.addEventListener('abort',abort,{once:true})
      document.addEventListener('visibilitychange',hidden)
      begin(epoch,length)
      scheduler.start(piano,song,0,1,song.duration,undefined,epoch)
      const started=performance.now()
      timer=window.setInterval(()=>{
        const at=piano.clock()-epoch
        while(cursor<keys.length && keys[cursor].startTimeSeconds<at+piano.preloadSeconds(true)) {
          const n=keys[cursor++]
          piano.prefetch(n.pitchMidi,n.amplitude)
        }
        tick(piano.presentationClock()-epoch)
        if(at>=length && !done) resolve()
        if(performance.now()-started>length*2000+10000) reject(new Error('Recording timed out'))
      },33)
      done?.then(()=>resolve(),reject)
      hidden()
      signal.throwIfAborted()
    })
  } finally {
    clearInterval(timer)
    signal.removeEventListener('abort',abort)
    document.removeEventListener('visibilitychange',hidden)
    scheduler.cancel()
    release()
  }
}

export async function recordMp3(piano:Piano, song:Song, signal:AbortSignal, progress:Progress) {
  const ctx=getContext()
  await piano.unlock()
  await ctx.addAudioWorkletModule(captureURL)
  let node:AudioWorkletNode|undefined, detach=()=>{}, finish=(_:Float32Array)=>{}
  const captured=new Promise<Float32Array>(resolve=>{finish=resolve})
  let total=1
  try {
    await perform(piano,song,signal,(epoch,length)=>{
      total=length
      node=ctx.createAudioWorkletNode('lumina-capture',{outputChannelCount:[1],channelCount:2,
        channelCountMode:'explicit',processorOptions:{start:epoch,duration:length,channels:2}})
      node.port.onmessage=e=>finish(e.data)
      detach=piano.monitor(node)
    },at=>progress(Math.max(0,Math.min(1,at/total))),captured)
    const samples=await captured, half=samples.length/2
    let channels=[samples.subarray(0,half),samples.subarray(half)]
    let rate=ctx.sampleRate
    if(rate!==44100 && rate!==48000) {
      const offline=new OfflineAudioContext(2,Math.round(half*48000/rate),48000)
      const buffer=offline.createBuffer(2,half,rate)
      channels.forEach((c,i)=>buffer.getChannelData(i).set(c))
      const source=offline.createBufferSource()
      source.buffer=buffer
      source.connect(offline.destination)
      source.start()
      const out=await offline.startRendering()
      channels=[out.getChannelData(0),out.getChannelData(1)]
      rate=48000
    }
    return await encodeMp3(channels[0],channels[1],rate,signal)
  } finally { detach(); node?.port.close() }
}

export const videoType = () => typeof MediaRecorder==='undefined' ? undefined : [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus','video/webm','video/mp4',
].find(type=>MediaRecorder.isTypeSupported(type))

// Falling notes above a keyboard, independent of the on-screen view.
function painter(song:Song, look:Look) {
  const canvas=document.createElement('canvas')
  canvas.width=1280; canvas.height=720
  const g=canvas.getContext('2d')!
  const black=(m:number)=>[1,3,6,8,10].includes(m%12)
  let low=48, high=84
  for(const n of song.notes) { low=Math.min(low,n.pitchMidi); high=Math.max(high,n.pitchMidi) }
  low=Math.max(21,low-low%12); high=Math.min(108,high+11-high%12)
  const all=Array.from({length:high-low+1},(_,i)=>low+i)
  const width=1280/all.filter(m=>!black(m)).length
  let whites=0
  const keys=all.map(m=>black(m) ? {m,x:whites*width-width*.3,w:width*.6} : {m,x:whites++*width,w:width})
  const top=580, ahead=3
  const glowing=look.theme==='glow', title=cleanTitle(song.title)
  const [left,right]=look.colors
  const halo=(x:number,y:number,r:number,color:string)=>{
    const light=g.createRadialGradient(x,y,0,x,y,r)
    light.addColorStop(0,color+'b0'); light.addColorStop(1,color+'00')
    g.fillStyle=light; g.fillRect(x-r,y-r,r*2,r*2)
  }
  return { canvas, draw(at:number) {
    g.fillStyle='#0b0d14'; g.fillRect(0,0,1280,720)
    const down=new Map<number,string>()
    for(const n of song.notes) {
      const from=n.startTimeSeconds-at, to=endOf(n)-at
      if(from>ahead || to<0) continue
      const key=keys[n.pitchMidi-low]
      if(!key) continue
      const color=(n.hand ? n.hand==='Left' : n.pitchMidi<60) ? left : right
      if(from<=0) down.set(n.pitchMidi,color)
      const y=top-to/ahead*top, h=Math.max(4,(to-from)/ahead*top-2)
      const shown=Math.min(h,top-y), x=key.x+1, w=key.w-2
      g.fillStyle=color
      if(!glowing) { g.fillRect(x,y,w,shown); continue }
      g.beginPath(); g.roundRect(x,y,w,shown,Math.min(6,w/3,shown/2))
      g.strokeStyle=color+'30'; g.lineWidth=10; g.stroke()
      g.strokeStyle=color+'66'; g.lineWidth=5; g.stroke()
      g.fill()
      if(shown>18) {
        g.font='700 '+Math.max(10,Math.min(15,w*.5))+'px sans-serif'
        g.textAlign='center'; g.lineWidth=3; g.strokeStyle='#090a12cc'; g.fillStyle='#fff'
        g.strokeText(nameOf(n.pitchMidi),x+w/2,y+shown-6,w); g.fillText(nameOf(n.pitchMidi),x+w/2,y+shown-6,w)
        g.textAlign='left'
      }
    }
    for(const dark of [false,true]) for(const k of keys) {
      if(black(k.m)!==dark) continue
      const lit=down.get(k.m)
      g.fillStyle=lit ? (glowing ? lit : '#ffd166') : dark ? '#16181f' : '#f4f4f6'
      g.fillRect(k.x+1,top,k.w-2,dark ? 88 : 140)
    }
    if(glowing) for(const k of keys) {
      const lit=down.get(k.m)
      if(lit) halo(k.x+k.w/2,top+8,width*1.5,lit)
    }
    g.fillStyle='#fff'; g.font='24px sans-serif'; g.fillText(title,24,40,1200)
  }}
}

export async function recordVideo(piano:Piano, song:Song, signal:AbortSignal, progress:Progress, look:Look) {
  const type=videoType()
  if(!type) throw new Error('This browser cannot record video. Download the MP3 instead.')
  await piano.unlock()
  const {canvas,draw}=painter(song,look)
  const sound=getContext().createMediaStreamDestination()
  draw(0)
  const stream=new MediaStream([...canvas.captureStream(30).getVideoTracks(),...sound.stream.getAudioTracks()])
  const recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:4_000_000,audioBitsPerSecond:192_000})
  const parts:Blob[]=[]
  recorder.ondataavailable=e=>{ if(e.data.size) parts.push(e.data) }
  const stopped=new Promise<void>((resolve,reject)=>{
    recorder.onstop=()=>resolve()
    recorder.onerror=()=>reject(new Error('Video recording failed'))
  })
  const detach=piano.tap(sound)
  try {
    await perform(piano,song,signal,()=>recorder.start(1000),at=>{
      draw(at)
      progress(Math.max(0,Math.min(1,at/(song.duration+tail))))
    },undefined)
    recorder.stop()
    await stopped
    return new Blob(parts,{type:type.split(';')[0]})
  } finally {
    if(recorder.state!=='inactive') recorder.stop()
    stream.getTracks().forEach(t=>t.stop())
    detach()
  }
}

export function saveFile(blob:Blob, title:string) {
  const url=URL.createObjectURL(blob), a=document.createElement('a')
  a.href=url
  a.download=title.replace(/[^a-z0-9 _-]/gi,'_')+(blob.type==='audio/mpeg' ? '.mp3' : blob.type==='video/mp4' ? '.mp4' : '.webm')
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
