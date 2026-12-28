import { clamp } from './music.ts'

type Output = Pick<AudioContext,'currentTime'> & Partial<Pick<AudioContext,'getOutputTimestamp'|'outputLatency'|'baseLatency'>>

// Keep rendering time for scheduling. This is the position at the speakers
// for the roll and for timestamped MIDI, pointer and keyboard events.
export function outputDelay(ctx:Output, now=performance.now(),rendered=ctx.currentTime) {
  const stamp=ctx.getOutputTimestamp?.()
  if(stamp?.contextTime && stamp.performanceTime && stamp.performanceTime<=now+5 && now-stamp.performanceTime<120) {
    const delay=rendered-stamp.contextTime-(now-stamp.performanceTime)/1000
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

// A frame remains visible until the next refresh. Sample the middle of
// that interval so a crossing is rounded to the nearest frame instead of
// always being drawn one frame late. Never advance the playback clock.
export class DisplayClock {
  private frame=-Infinity
  private positionAtDraw=0
  private score?:object
  position(t:import('./transport.ts').Transport,now:number) {
    const interval=now-this.frame
    const delta=t.time-this.positionAtDraw
    const continuous=this.score===t.song && interval>=3 && interval<=26 &&
      delta>0 && delta<=t.speed*(interval+12)/1000
    this.frame=now
    this.score=t.song
    this.positionAtDraw=t.time
    if(!continuous || !t.playing || !t.auto || t.wait || t.listening || t.mix!=='Piano') return t.time
    const stop=t.loop && t.loopRegion ? t.loopRegion[1] : t.song.duration
    return Math.max(t.time,Math.min(stop-1e-7,t.time+t.speed*Math.min(interval,17)/2000))
  }
}

// Partial pedal lifts damp short treble strokes faster than resonant bass.
// A dry release keeps the selected piano's original envelope.
export function damperTail(base:number,key:number,depth:number,held:number){
  const lift=clamp(depth*2,0,1)
  const weight=.55+.25*clamp((76-key)/40,0,1)+.16*clamp(held/.55,0,1)
  return base*(1+lift*lift*weight)
}

// Consecutive polls can fall in the same audio render quantum after a
// delayed animation frame. Keep the last moving sample as the anchor.
// Explicit transport changes and stalled media must stop immediately.
export function rollMotion(delta:number,elapsed:number,speed:number,media:boolean,moving:boolean,scheduled=false){
  // When the presentation timestamp repeats across a long UI task, the
  // queued piano can still be sounding. Keep the original stamp, never
  // extend the grace period on successive polls or across a suspension.
  if(delta===0 && moving && !media && elapsed>=0 && elapsed<(scheduled?180:40))return 'hold'
  // The piano can be queued well past a long frame. A moving audio
  // clock may recover in two polls, one short and the next long.
  const tolerance=media ? .026 : moving ? .35 : .12
  if(delta>0 && Math.abs(delta/speed-elapsed/1000)<tolerance)return 'advance'
  return 'reset'
}

// Convert sparse audio positions into smooth frame positions. A paused
// transport, seek or loop boundary overrides the short interpolation.
export class RollClock {
  private at=-Infinity
  private last=0
  reset(){
    this.at=-Infinity
    this.last=0
  }
  position(now:number,stamp:number,time:number,speed:number,stop:number,running:boolean,horizon=350,from=0){
    const dt=now-this.at
    // rAF reports the start of the refresh. A clock message delivered
    // later in the same frame describes a slightly *future* position.
    // Project it back too, otherwise every new poll speeds up the roll.
    const age=clamp(now-stamp,-horizon,horizon)
    const aim=time+(running?(age+clamp(dt/2,0,8))*speed/1000:0)
    const step=this.last+Math.max(0,dt)*speed/1000
    const drift=aim-step
    // Correct sub-frame audio clock quantization over several images.
    // Keep the displayed leading edge moving in the same direction.
    const smooth=running && dt>=0 && dt<horizon && age<horizon &&
      Math.abs(drift)<(horizon>50?.35:.027)*speed
    // Limit correction to a fraction of a frame, including the first
    // poll after a busy main thread. Do not stretch a seek into a slide.
    const limit=Math.min(.003,dt*.00018)*speed
    this.last=clamp(smooth?step+clamp(drift*.16,-limit,limit):aim,from,stop)
    this.at=now
    return this.last
  }
}
