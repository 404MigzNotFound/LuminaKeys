import { Scene, type RollState } from './rollScene.ts'
import { DisplayClock } from './timing.ts'
import type { Transport } from './transport.ts'

export { geometry } from './rollScene.ts'
export type PaintRequest={
  stamp:number, time:number, level:number, stop:number, coast:boolean,
  layout:[number,number,number,number,number,boolean,boolean],
  score?:Pick<RollState,'targets'|'song'>,
  state:Omit<RollState,'targets'|'song'>
}

export class Roll extends Scene {
  private display=new DisplayClock()
  private worker?:Worker
  private sent?:Transport['targets']
  private sentTime=-1
  private lastSent=0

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
  draw(t:Transport,now:number){
    const level=t.effects && this.motion ? t.level() : 0
    if(!this.worker){
      this.paint(t,now,this.display.position(t,now),level)
      return
    }
    const {effects,colors,coaching,wait,playing,speed,held,trails,pending,live,liveStart,listening,
      fullRange,auto,fingers,confirmations}=t
    const stamp=performance.now()
    const running=playing && !wait && !listening && !pending.size && t.mix==='Piano'
    const changed=t.targets!==this.sent
    // The worker presents intermediate frames. Idle audio updates need
    // only resynchronize its clock, while input and seeks go immediately.
    const delta=t.time-this.sentTime
    const elapsed=stamp-this.lastSent
    const coast=running && !changed && delta>0 && Math.abs(delta-speed*elapsed/1000)<.055
    if(coast && elapsed<26 && !held.size && !trails.size && !confirmations.size)return
    this.sentTime=t.time
    this.lastSent=stamp
    for(const [p,at] of confirmations){
      if(now-at>=180)confirmations.delete(p)
      else this.burstUntil=Math.max(this.burstUntil,at+180)
    }
    const score=changed?{targets:t.targets,song:{beat:t.song.beat,kind:t.song.kind,grid:t.song.grid}}:undefined
    this.sent=t.targets
    const req:PaintRequest={stamp:performance.timeOrigin+stamp,time:t.time,level,score,coast,
      stop:t.loop && t.loopRegion ? t.loopRegion[1] : t.song.duration,
      layout:this.dimensions(),
      state:{effects,colors,coaching,wait,playing,speed,held,trails,pending,live,liveStart,listening,
        fullRange,auto,fingers,confirmations,gateNotes:t.gateNotes}}
    this.worker.postMessage(req)
  }
  dispose(){
    if(this.worker){
      this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null
      this.worker.terminate()
      this.worker=undefined
    }
    this.sent=undefined
  }
}
