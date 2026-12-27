import { useEffect, useRef } from 'react'
import type { PointerEvent } from 'react'
import { Roll } from './roll.ts'
import type { Transport } from './transport.ts'

interface Props {
  transport: Transport
  labels: boolean
  onUpdate: () => void
  unlock: () => void
}

// Keep note positions out of React. Sleeping when the view is stationary also
// lets an idle studio keep the model ready without continually repainting it.
export function PianoCanvas({ transport: t, labels, unlock, onUpdate }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const roll = useRef<Roll | null>(null)
  useEffect(() => {
    const element = canvas.current!
    const view = roll.current = new Roll(element)
    let frame = 0, lastUI = -Infinity, dirty = true, last = '', previousSong = t.song
    const resize = () => {
      view.resize(labels)
      dirty = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    document.fonts.ready.then(() => { if (roll.current === view) resize() })
    const redraw = (now: number) => {
      t.tick(now)
      const signature = [t.song.title, t.time, t.playing, t.listening, t.visualRevision, t.sustain, ...t.held.values(), '/', ...t.pending].join(',')
      if (dirty || previousSong !== t.song || t.listening || t.held.size || t.sustain || (t.playing && !t.pending.size) || signature !== last || view.animating(now)) {
        view.draw(t, now)
        if (dirty || now - lastUI > 60 || (last !== signature && (!t.playing || t.pending.size))) {
          onUpdate()
          lastUI = now
        }
        last = signature
        previousSong = t.song
        dirty = false
      }
      frame = requestAnimationFrame(redraw)
    }
    frame = requestAnimationFrame(redraw)
    return () => {
      roll.current = null
      observer.disconnect()
      cancelAnimationFrame(frame)
      t.clearHands('pointer:')
    }
  }, [t, labels, onUpdate])

  function input(event: PointerEvent<HTMLCanvasElement>) {
    const el = event.currentTarget
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return
      unlock()
      el.setPointerCapture(event.pointerId)
    } else if (!el.hasPointerCapture(event.pointerId)) return
    const rect = el.getBoundingClientRect()
    const p = roll.current?.hit(event.clientX - rect.left, event.clientY - rect.top)
    const id = 'pointer:' + event.pointerId
    if (p === undefined) t.release(id)
    else {
      const strength = event.pointerType === 'pen' && event.pressure ? event.pressure :
        Math.max(.3, .92 - (rect.bottom - event.clientY) / Math.min(270, rect.height * .48))
      t.press(id, p, strength)
    }
  }
  const up = (e: PointerEvent<HTMLCanvasElement>) => t.release('pointer:' + e.pointerId)
  return <canvas className="absolute inset-0 h-full w-full touch-none" ref={canvas}
    aria-label="61-key piano, C2 to C7. Use the keyboard shortcuts button for computer controls."
    onPointerDown={input} onPointerMove={input} onPointerUp={up} onLostPointerCapture={up}
    onPointerCancel={up} onContextMenu={e => e.preventDefault()} />
}
