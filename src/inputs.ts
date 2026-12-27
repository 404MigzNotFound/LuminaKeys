import { useEffect, useState, type RefObject } from 'react'
import { keyboardPitch, pianoPitch } from './music.ts'
import type { Transport } from './transport.ts'

export function useInputs(t: Transport, octave: RefObject<number>, shift: (step: number) => void,
  unlock: () => void, toggle: () => void, blocked: boolean) {
  const [access, setAccess] = useState<MIDIAccess | null>(null)
  const [devices, setDevices] = useState<string[]>([])
  const [message, setMessage] = useState('')
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (blocked || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
      if (e.code === 'Space') {
        if (e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return
        e.preventDefault()
        if (!e.repeat) { unlock(); t.pedal('space', true) }
        return
      }
      if (e.repeat) return
      if (e.key.toLowerCase() === 'p') { e.preventDefault(); toggle(); return }
      if (e.key === '[' || e.key === ']') return shift(e.key === '[' ? -1 : 1)
      const p = keyboardPitch(e.key, octave.current)
      if (p === undefined) return
      e.preventDefault()
      unlock()
      t.press('kbd:' + e.code, p)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') t.pedal('space', false)
      t.release('kbd:' + e.code)
    }
    const blur = () => t.clearHands()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      blur()
    }
  }, [blocked, octave, t, toggle, shift, unlock])

  useEffect(() => {
    if (!access) return
    const attached = new Set<MIDIInput>()
    const detach = () => {
      for (const input of attached) input.onmidimessage = null
      attached.clear()
      t.clearHands('midi:')
    }
    const refresh = () => {
      detach()
      const connected = Array.from(access.inputs.values()).filter(i => i.state === 'connected')
      setDevices(connected.map(i => i.name || 'MIDI keyboard'))
      for (const input of connected) {
        attached.add(input)
        input.onmidimessage = event => {
          if (!event.data) return
          const [status, n, v] = event.data
          const command = status & 240
          const prefix = 'midi:' + input.id + ':' + (status & 15) + ':'
          if (command === 144 && v > 0) t.press(prefix + n, pianoPitch(n), v / 127)
          else if (command === 128 || command === 144) t.release(prefix + n)
          else if (command === 176 && n === 64) t.pedal(prefix, v >= 64)
          else if (command === 176 && (n === 120 || n === 123)) t.clearHands(prefix)
        }
      }
    }
    refresh()
    access.onstatechange = refresh
    return () => { access.onstatechange = null; detach() }
  }, [access, t])

  async function midi() {
    setMessage('')
    if (access) {
      setAccess(null)
      setDevices([])
      return
    }
    if (!navigator.requestMIDIAccess) return setMessage('Web MIDI needs a supported browser on HTTPS or localhost.')
    unlock()
    try { setAccess(await navigator.requestMIDIAccess({ sysex: false })) }
    catch { setMessage('MIDI permission was denied or the device is unavailable.') }
  }
  return { midi, connected: !!access, devices, message }
}
