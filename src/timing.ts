import { clamp } from './music.ts'

type Output = Pick<AudioContext,'currentTime'> & Partial<Pick<AudioContext,'getOutputTimestamp'|'outputLatency'|'baseLatency'>>

// Keep rendering time for scheduling. This is the position at the speakers
// for the roll and for timestamped MIDI, pointer and keyboard events.
export function outputDelay(ctx:Output, now=performance.now()) {
  const stamp=ctx.getOutputTimestamp?.()
  if(stamp?.contextTime && stamp.performanceTime && stamp.performanceTime<=now+5 && now-stamp.performanceTime<120) {
    const delay=ctx.currentTime-stamp.contextTime-(now-stamp.performanceTime)/1000
    if(delay>=0 && delay<1) return delay
  }
  return clamp((ctx.baseLatency||0)+(ctx.outputLatency||0),0,1)
}

export function advanceAttack(when:number, now:number, latency:number, hammer:number, rate:number) {
  return Math.max(now,when-latency-hammer/rate)
}

export function inputAge(event:number, now=performance.now()) {
  const elapsed=now-event
  return elapsed>=0 && elapsed<500 ? elapsed/1000 : 0
}

const key='lumina-keys:input-ms'
export function calibration(ms?:number) {
  try {
    if(ms===undefined) ms=Number(localStorage.getItem(key))
    else localStorage.setItem(key,String(clamp(Math.round(ms),-200,200)))
  } catch { /* Optional on private devices. */ }
  return Number.isFinite(ms) ? clamp(Math.round(ms!),-200,200) : 0
}

// Probe the actual browser graph, including its dynamics processor, once.
// The parallel reverb has an immediate dry path.
export async function compressorDelay(rate:number) {
  const ctx=new OfflineAudioContext(1,Math.ceil(rate*.04),rate)
  const impulse=ctx.createBufferSource()
  impulse.buffer=ctx.createBuffer(1,1,rate)
  impulse.buffer.getChannelData(0)[0]=.1
  impulse.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
  impulse.start()
  const first=(await ctx.startRendering()).getChannelData(0).findIndex(x=>Math.abs(x)>.00001)
  return first<0 ? 0 : first/rate
}
