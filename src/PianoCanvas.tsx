import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Roll } from './roll.ts'
import { clamp, isBlack, nameOf } from './music.ts'
import type { Note, NoteEdit } from './music.ts'
import type { Transport } from './transport.ts'

interface Props {
  transport: Transport
  labels: boolean
  visible: number
  first: number
  onUpdate: () => void
  unlock: () => void
  editing?: { selected?: Note, canUndo: boolean, select: (note?: Note) => void,
    edit: (kind: NoteEdit, note: Note) => void, undo: () => void }
}

// Only the audio scheduler dispatches future playback. Park the drawing loop
// when the viewport and the practice prompt have stopped changing.
export function PianoCanvas({ transport:t, labels, visible, first, unlock, onUpdate, editing }:Props) {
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

  // Capture phase: while a bar is selected, its shortcuts win over the computer piano (M is a key).
  useEffect(()=>{
    if(!editing) return
    const down=(e:KeyboardEvent)=>{
      if((e.target as HTMLElement).closest?.('input,select,textarea,dialog')) return
      const note=editing.selected
      const take=(run:()=>void)=>{ e.preventDefault(); e.stopPropagation(); run() }
      if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z') return take(editing.undo)
      if(!note || e.ctrlKey || e.metaKey || e.altKey) return
      const kind:NoteEdit|undefined = e.key==='Delete'||e.key==='Backspace' ? 'delete' :
        e.key==='ArrowUp' ? 'up' : e.key==='ArrowDown' ? 'down' : e.key.toLowerCase()==='m' ? 'merge' : undefined
      if(kind) take(()=>editing.edit(kind,note))
      else if(e.key==='Escape') take(()=>editing.select())
    }
    window.addEventListener('keydown',down,true)
    return ()=>window.removeEventListener('keydown',down,true)
  },[editing])

  function noteUnder(element:HTMLCanvasElement,clientX:number,clientY:number) {
    const rect=element.getBoundingClientRect()
    return roll.current?.noteAt(t.song.notes,clientX-rect.left,clientY-rect.top,t.time,t.song.beat)
  }
  function input(event:PointerEvent<HTMLCanvasElement>) {
    const el=event.currentTarget
    if (event.type==='pointerdown') {
      if (event.button!==0) return
      if (editing) {
        const note=noteUnder(el,event.clientX,event.clientY)
        const rect=el.getBoundingClientRect()
        if (note || roll.current?.hit(event.clientX-rect.left,event.clientY-rect.top)===undefined) {
          if (t.playing) { t.pause(); onUpdate() }
          editing.select(note)
          return
        }
      }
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
  const selected=editing?.selected
  const box=selected && !t.playing ? roll.current?.noteRect(selected,t.time,t.song.beat) : undefined
  return <>
    <canvas key={String(local)} className="absolute inset-0 h-full w-full touch-none" ref={canvas}
    aria-label={visible===36?'61-key piano, C2 to C7. Use the keyboard shortcuts button for computer controls.':
      'Focused piano. Use the lower and higher key buttons to move across the keyboard.'}
    onPointerDown={input} onPointerMove={input} onPointerUp={up} onLostPointerCapture={up}
    onPointerCancel={up} onContextMenu={e=>e.preventDefault()}
      onDoubleClick={e=>{
        const note=editing && noteUnder(e.currentTarget,e.clientX,e.clientY)
        if (note) editing.edit('merge',note)
      }} />
    {box && <div className="note-selection" aria-hidden="true"
      style={{left:box.x,top:box.y,width:box.w,height:box.h}}/>}
    {editing && <div className="note-editor" role="toolbar" aria-label="Note editing">
      <span role="status">{selected ? nameOf(selected.pitchMidi)+' at '+selected.startTimeSeconds.toFixed(2)+'s' : 'Click a note bar'}</span>
      {selected && ([['delete','Delete note','Delete'],['up','Semitone up','\u2191'],['down','Semitone down','\u2193'],['merge','Merge with next','Merge']] as const)
        .map(([kind,label,text])=><button key={kind} aria-label={label} title={label} onClick={()=>editing.edit(kind,selected)}>{text}</button>)}
      <button aria-label="Undo note edit" disabled={!editing.canUndo} onClick={editing.undo}>Undo</button>
    </div>}
  </>
}
