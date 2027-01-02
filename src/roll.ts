import { Scene, type RollState } from './rollScene.ts'
import { DisplayClock, rollMotion } from './timing.ts'
import type { Transport } from './transport.ts'

export { geometry } from './rollScene.ts'
export type PaintRequest={
  stamp:number, time:number, level:number, stop:number, coast:boolean, horizon:number, restart?:number,
  layout:[number,number,number,number,number,boolean,boolean],
  score?:Pick<RollState,'targets'|'song'>,
  state:Omit<RollState,'targets'|'song'>
}

export type ClockUpdate=Pick<PaintRequest,'stamp'|'time'|'level'|'coast'|'stop'|'horizon'|'restart'>

export class Roll extends Scene {
  private display=new DisplayClock()
  private worker?:Worker
  private sent?:Transport['targets']
  private sentTime=-1
  private lastSent=0
  private revision=-1
  private moving=false
  private steady?:PaintRequest

  override resize(force=false){
    super.resize(force)
    // Prepare the background before the first attack. After playback
    // starts, resize and present the next frame as one operation.
    if(this.worker && !this.sent && this.w && this.h)
      this.worker.postMessage({prepare:this.dimensions()})
  }
  private dimensions():PaintRequest['layout']{
    return [this.w,this.h,this.ratio,this.visible,this.first,this.labels,this.motion]
  }

  constructor(canvas:HTMLCanvasElement,local=false,recover?:()=>void){
    const threaded=!local && typeof Worker!=='undefined' && typeof OffscreenCanvas!=='undefined' &&
      !!canvas.transferControlToOffscreen && typeof FontFace!=='undefined' && typeof requestAnimationFrame!=='undefined'
    super(canvas,threaded)
    if(!threaded)return
    let transferred=false
    const fail=()=>{
      this.dispose()
      // A transferred canvas cannot be reclaimed. React mounts a fresh
      // one for the local path without replacing the transport or its song.
      if(transferred)recover?.()
      else this.attach()
    }
    try{
      const worker=this.worker=new Worker(new URL('./roll.worker.ts',import.meta.url),{type:'module'})
      worker.onerror=worker.onmessageerror=fail
      worker.onmessage=({data})=>{
        this.active.clear()
        for(const p of data.keys)this.active.add(p)
      }
      const surface=canvas.transferControlToOffscreen()
      transferred=true
      worker.postMessage({surface,origin:performance.timeOrigin},[surface])
    }catch{fail()}
  }
  draw(t:Transport,now:number,stamp=performance.now()){
    if(!this.worker){
      this.paint(t,now,this.display.position(t,now),t.effects && t.theme==='glow' && this.motion ? t.level() : 0)
      return
    }
    const {effects,theme,colors,coaching,wait,playing,speed,held,trails,pending,live,liveStart,listening,
      fullRange,auto,fingers,confirmations}=t
    const running=playing && !wait && !listening && !pending.size
    const media=t.useBacking
    const changed=t.targets!==this.sent
    // The worker presents intermediate frames. Idle audio updates need
    // only resynchronize its clock, while input and seeks go immediately.
    const delta=t.time-this.sentTime
    const elapsed=stamp-this.lastSent
    const reset=changed || this.revision!==t.clockRevision
    // The click handler can occupy several frames. If the sampled audio
    // has already moved, the worker has a valid clock on this first poll.
    // Reset the old trajectory and never project before the seek target.
    const restart=reset && running && !media && t.pianoRunning && t.time>t.pianoStart
      ? t.pianoStart : undefined
    const motion=running && !reset
      ? rollMotion(delta,elapsed,speed,media,this.moving,delta===0 && t.pianoRunning) : 'reset'
    const coast=restart!==undefined || motion!=='reset'
    this.revision=t.clockRevision
    this.moving=coast
    // A dynamic frame (input, wait, confirmation, or layout change)
    // must always be followed by a complete snapshot to clear it.
    const idle=running && !held.size && !trails.size && !confirmations.size
    const old=idle ? this.steady : undefined
    const prev=old?.state
    const stop=t.loop && t.loopRegion ? t.loopRegion[1] : t.song.duration
    const compact=!reset && coast && old && prev && old.stop===stop && prev.speed===speed &&
      prev.auto===auto && prev.fullRange===fullRange && prev.fingers===fingers &&
      prev.effects===effects && prev.theme===theme && prev.coaching===coaching &&
      prev.colors[0]===colors[0] && prev.colors[1]===colors[1] &&
      old.layout[0]===this.w && old.layout[1]===this.h && old.layout[2]===this.ratio &&
      old.layout[3]===this.visible && old.layout[4]===this.first &&
      old.layout[5]===this.labels && old.layout[6]===this.motion
    if(compact && (motion==='hold' || elapsed<(media ? 16 : 26)))return
    const level=effects && theme==='glow' && this.motion ? t.level() : 0
    if(motion!=='hold'){
      this.sentTime=t.time
      this.lastSent=stamp
    }
    // A stable piano clock has audio queued ahead. Media can stall at
    // any instant, so only interpolate a couple of frames on that route.
    const horizon=media ? 50 : t.auto ? 650 : 350
    const clock:ClockUpdate={stamp:performance.timeOrigin+this.lastSent,time:this.sentTime,level,coast,stop,horizon,restart}
    if(compact){
      this.worker.postMessage(clock)
      return
    }
    for(const [p,at] of confirmations){
      if(now-at>=180)confirmations.delete(p)
      else this.burstUntil=Math.max(this.burstUntil,at+180)
    }
    const score=changed?{targets:t.targets,song:{beat:t.song.beat,kind:t.song.kind,grid:t.song.grid}}:undefined
    this.sent=t.targets
    const req:PaintRequest= { ...clock,score,
      layout:this.dimensions(),
      state:{effects,theme,colors:colors.slice(),coaching,wait,playing,speed,held,trails,pending,live,liveStart,listening,
        fullRange,auto,fingers,confirmations,gateNotes:t.gateNotes}}
    this.steady=idle?req:undefined
    this.worker.postMessage(req)
  }
  dispose(){
    if(this.worker){
      this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null
      this.worker.terminate()
      this.worker=undefined
    }
    this.steady=undefined
    this.sent=undefined
  }
}
