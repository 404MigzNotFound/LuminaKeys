import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Roll } from './roll.ts'
import { clamp, isBlack } from './music.ts'
import type { Transport } from './transport.ts'

interface Props {
  transport: Transport
  labels: boolean
  visible: number
  first: number
  onUpdate: () => void
  unlock: () => void
}

// Only the audio scheduler dispatches future playback. Park the drawing loop
// when the viewport and the practice prompt have stopped changing.
export function PianoCanvas({ transport:t, labels, visible, first, unlock, onUpdate }:Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [local,setLocal]=useState(false)
  const roll = useRef<Roll | null>(null)
  useEffect(() => {
    const element=canvas.current!
    const view=roll.current=new Roll(element,local,()=>setLocal(true))
    let frame=0, lastUI=-Infinity, dirty=true, expiry=0, gradeAt=-1
    const redraw = (now:number) => {
      frame=0
      const wasPlaying=t.playing, waiting=t.pending.size
      // Sample before tick warms the next phrase. A slow cache refill
      // must not shift the audio timestamp sent to the roll.
      const stamp=performance.now()
      t.tick(now)
      view.draw(t,now,stamp)
      const gradeChanged=gradeAt!==t.coach.changedAt
      if (gradeChanged) {
        gradeAt=t.coach.changedAt
        window.clearTimeout(expiry)
        if (t.coach.grade) expiry=window.setTimeout(onUpdate,1020)
      }
      if (dirty || wasPlaying!==t.playing || waiting!==t.pending.size || gradeChanged) {
        lastUI=now
        onUpdate()
      } else if ((t.playing || t.listening) && now-lastUI>=65) {
        lastUI=now
        if (t.listening) onUpdate()
        else t.onPosition()
      }
      dirty=false
      if (!frame && (t.listening || (t.playing && !t.pending.size) ||
          view.animating(t,now)))
        frame=requestAnimationFrame(redraw)
    }
    t.wake=(paintOnly=false)=>{
      if(!paintOnly)dirty=true
      if (!frame) frame=requestAnimationFrame(redraw)
    }
    const resize=()=>{ view.resize(); t.wake() }
    const observer=new ResizeObserver(resize)
    observer.observe(element)
    document.fonts.ready.then(()=>{
      if (roll.current===view) { view.resize(true); t.wake() }
    })
    return ()=>{
      t.wake=()=>{}
      roll.current=null
      observer.disconnect()
      view.dispose()
      cancelAnimationFrame(frame)
      window.clearTimeout(expiry)
      t.clearHands('pointer:')
    }
  },[t,onUpdate,local])
  useEffect(()=>{
    roll.current?.setRange(visible,first,labels)
    t.wake()
  },[t,visible,first,labels,t.visualRevision,t.song,t.listening,local])

  function input(event:PointerEvent<HTMLCanvasElement>) {
    const el=event.currentTarget
    if (event.type==='pointerdown') {
      if (event.button!==0) return
      unlock()
      el.setPointerCapture(event.pointerId)
    } else if (!el.hasPointerCapture(event.pointerId)) return
    const rect=el.getBoundingClientRect()
    const x=event.clientX-rect.left, y=event.clientY-rect.top
    const view=roll.current
    if (!view) return
    const p=view.hit(x,y)
    const id='pointer:'+event.pointerId
    const last=t.held.get(id)
    if (p===undefined) t.release(id)
    else {
      if (last!==undefined && isBlack(last)===isBlack(p) && view.retain(last,x,y)) return
      const strength=event.pointerType==='pen' && event.pressure ?
        clamp(event.pressure,.08,1) : view.velocity(p,y)
      t.press(id,p,strength,event.timeStamp)
    }
  }
  const up=(e:PointerEvent<HTMLCanvasElement>)=>t.release('pointer:'+e.pointerId)
  return <canvas key={String(local)} className="absolute inset-0 h-full w-full touch-none" ref={canvas}
    aria-label={visible===36?'61-key piano, C2 to C7. Use the keyboard shortcuts button for computer controls.':
      'Focused piano. Use the lower and higher key buttons to move across the keyboard.'}
    onPointerDown={input} onPointerMove={input} onPointerUp={up} onLostPointerCapture={up}
    onPointerCancel={up} onContextMenu={e=>e.preventDefault()} />
}
