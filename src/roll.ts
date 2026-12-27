import { HIGH, LOW, MIDDLE, clamp, endOf, isBlack, lowerBound, nameOf, pianoPitch } from './music.ts'
import type { Song } from './music.ts'
import type { Transport } from './transport.ts'

type Ctx = CanvasRenderingContext2D
interface Key { midi: number, x: number, w: number, black: boolean }
const purple = ['#e1acff', '#ca7bff', '#a34afb', '#bd68ff', '#310c54']
const cyan = ['#a5faff', '#5bebff', '#15bde9', '#32e6ff', '#003845']
const palette = (m: number) => m < MIDDLE ? purple : cyan

export function geometry(width: number) {
  const unit = width / 36
  const keys: Key[] = []
  let i = 0
  for (let midi = LOW; midi <= HIGH; midi++) {
    const black = isBlack(midi)
    keys.push({ midi, x: (i - (black ? .312 : 0)) * unit, w: unit * (black ? .624 : 1), black })
    if (!black) i++
  }
  return keys
}

function shape(c: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}

function glow(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

// Bake the nonmoving lane grid, ambient light and key bed at device resolution.
export class Roll {
  private canvas: HTMLCanvasElement
  private ctx: Ctx
  private backdrop = document.createElement('canvas')
  private keys: Key[] = []
  private w = 0
  private h = 0
  private ratio = 1
  private line = 0
  private keyHeight = 0
  private labels = true
  private song?: Song
  private maxLength = 0
  private impacts = new Map<number, number>()
  private active = new Set<number>()
  private motion = !matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })!
  }

  resize(labels: boolean) {
    const w = this.w = this.canvas.clientWidth, h = this.h = this.canvas.clientHeight
    if (!w || !h) return
    this.labels = labels
    this.keyHeight = Math.min(h * .38, clamp(w * .112, 94, 166), Math.max(82, h * .26))
    this.line = h - this.keyHeight
    const r = this.ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4600000 / (w * h)))
    this.canvas.width = this.backdrop.width = Math.round(w * r)
    this.canvas.height = this.backdrop.height = Math.round(h * r)
    const c = this.backdrop.getContext('2d')!
    c.scale(r, r)
    this.ctx.setTransform(r, 0, 0, r, 0, 0)
    this.keys = geometry(w)
    const line = this.line
    const bg = c.createLinearGradient(0, 0, 0, line)
    bg.addColorStop(0, '#0d0e16')
    bg.addColorStop(.6, '#10121e')
    bg.addColorStop(1, '#171a2a')
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    glow(c, .22 * w, line, w * .49, line * 1.03, '#722cd02e')
    glow(c, .69 * w, line, w * .5, line * .94, '#038fbc21')
    for (const k of this.keys) if (!k.black) {
      c.fillStyle = k.midi % 12 === 0 ? '#b7bbe725' : '#abbff112'
      c.fillRect(Math.round(k.x) + .5, 0, 1, line)
    }
    // Repeatable particles avoid shimmering when a resize invalidates the cache.
    let seed = 27
    function random() {
      seed = seed * 16807 % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < w * line / 1260; ++i) {
      const x = random() * w, y = line * (1 - random() ** 2.3)
      const r = random() ** 4 + .3
      c.globalAlpha = (.07 + random() * .43) * (.35 + .65 * y / line)
      c.fillStyle = x < w * 14 / 36 ? '#d79dff' : '#78eaff'
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
    c.fillStyle = '#080910'
    c.fillRect(0, line, w, this.keyHeight)
    for (const black of [false, true]) for (const k of this.keys)
      if (k.black === black) this.key(c, k, false)
  }

  hit(x: number, y: number) {
    if (y < this.line || y > this.h || x < 0 || x >= this.w) return
    if (y < this.line + this.keyHeight * .625) {
      const black = this.keys.find(k => k.black && x >= k.x && x < k.x + k.w)
      if (black) return black.midi
    }
    return this.keys.find(k => !k.black && x >= k.x && x < k.x + k.w)?.midi
  }

  private key(c: Ctx, k: Key, lit: boolean) {
    const { midi, black } = k, col = palette(midi)
    const y = this.line, x = k.x + .65, w = k.w - 1.3
    const h = this.keyHeight * (black ? .625 : 1)
    const lip = black ? 6 : 4
    const radius = Math.min(w / 3, black ? 4 : 5)
    const g = c.createLinearGradient(0, y, 0, y + h)
    if (lit) {
      g.addColorStop(0, col[0])
      g.addColorStop(.35, col[1])
      g.addColorStop(1, col[2])
    } else if (black) {
      g.addColorStop(0, '#111218')
      g.addColorStop(.82, '#22232d')
      g.addColorStop(1, '#3a3b45')
    } else {
      g.addColorStop(0, '#959bad')
      g.addColorStop(.17, '#d0d4e0')
      g.addColorStop(.67, '#edecf4')
      g.addColorStop(1, '#fafaff')
    }
    if (black) {
      c.fillStyle = '#00061a42'
      shape(c, x - 2, y, w + 5, h + 3, [0, 0, radius, radius])
      c.fill()
    }
    c.fillStyle = lit ? col[4] : black ? '#08090e' : '#a7abbb'
    shape(c, x, y, w, h - 1, [0, 0, radius, radius])
    c.fill()
    c.fillStyle = g
    shape(c, x + (black ? 1 : 0), y, w - (black ? 2 : 0), h - lip, [0, 0, radius, radius])
    c.fill()
    if (black) {
      c.strokeStyle = lit ? col[0] : '#ffffff21'
      c.lineWidth = 1
      c.stroke()
    }
    if (!this.labels) return
    const octave = midi % 12 === 0
    const text = nameOf(midi)
    const rotate = w < (black ? 18 : 12)
    const size = rotate ? clamp(w, 6.5, 10) : clamp(w * (black ? .47 : .37), 8, black ? 11 : 13)
    c.save()
    c.translate(x + w / 2, y + h - lip - (rotate ? 15 : black ? 11 : 16))
    if (rotate) c.rotate(-Math.PI / 2)
    c.font = (octave || lit ? '700 ' : '550 ') + size + 'px "Geist Variable", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = lit ? col[4] : black ? '#c5c6d3' : octave ? '#25283b' : '#65697c'
    c.fillText(text, 0, 0, rotate ? 32 : w - 1)
    c.restore()
  }

  private bar(c: Ctx, m: number, top: number, bottom: number) {
    const k = this.keys[m - LOW], col = palette(m)
    const w = k.w * (k.black ? .96 : .81), x = k.x + (k.w - w) / 2
    const h = Math.max(4, bottom - top - 3)
    top = bottom - h
    const g = c.createLinearGradient(0, top, 0, bottom)
    g.addColorStop(0, col[1])
    g.addColorStop(1, col[2])
    const r = Math.min(w / 3, h / 2, 6)
    shape(c, x + .5, top + .5, w - 1, h - 1, r)
    c.fillStyle = g
    c.fill()
    c.strokeStyle = col[0]
    c.lineWidth = 1
    c.stroke()
    c.fillStyle = '#ffffff35'
    c.fillRect(x + 2, top + r, 1.25, h - 2 * r)
    if (this.labels && h > 12) {
      c.fillStyle = col[4]
      c.font = '700 ' + clamp(w * .42, 7, 13) + 'px "Geist Variable", sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      const center = Math.min(bottom, this.line) - Math.min(16, h / 2)
      if (w < 13 && h > 16) {
        c.save()
        c.translate(x + w / 2, center)
        c.rotate(-Math.PI / 2)
        c.fillText(nameOf(m), 0, 0, Math.min(h - 3, 23))
        c.restore()
      } else c.fillText(nameOf(m), x + w / 2, center, w - 2)
    }
  }

  draw(t: Transport, now: number) {
    const { ctx: c, line, w, h, ratio } = this
    if (w <= 0 || h <= 0) return
    const { song, time, listening } = t
    if (song !== this.song) {
      this.song = song
      this.maxLength = song.notes.reduce((max, n) => Math.max(max, n.durationSeconds), 0)
      this.impacts.clear()
    }
    c.drawImage(this.backdrop, 0, 0, this.backdrop.width / ratio, this.backdrop.height / ratio)
    const ahead = clamp(song.beat * 5.25, 3, 5.4), scale = line / ahead
    c.save()
    c.beginPath()
    c.rect(0, 0, w, line)
    c.clip()
    const position = listening ? (now - t.liveStart) / 1000 : time
    for (let i = Math.floor(position / song.beat); i <= (position + ahead) / song.beat; i++) {
      const y = Math.round(line - (i * song.beat - position) * scale)
      c.fillStyle = i % 4 === 0 ? '#c6d1ff21' : '#c6d1ff0e'
      c.fillRect(0, y, w, 1)
    }
    const active = new Set(t.held.values())
    if (listening) {
      for (const [p, since] of t.live) {
        active.add(p)
        const age = Math.max(0, now - since)
        const gap = this.motion ? Math.max(0, 1 - age / 210) ** 2 * line * .6 : 0
        this.bar(c, p, line - gap - 32 - age * scale / 1000, line - gap)
      }
    } else {
      const notes = song.notes
      const first = lowerBound(notes, time - this.maxLength)
      for (let i = first; i < notes.length; i++) {
        const n = notes[i], start = n.startTimeSeconds
        if (start > time + ahead) break
        if (endOf(n) <= time) continue
        const p = pianoPitch(n.pitchMidi)
        const waiting = !!t.pending.size && Math.abs(start - time) <= .061
        const bottom = waiting ? line - 5 : line - (start - time) * scale
        if (start <= time && !waiting) active.add(p)
        this.bar(c, p, bottom - n.durationSeconds * scale, bottom)
      }
      for (const p of t.pending) active.add(p)
    }
    const fade = c.createLinearGradient(0, 0, 0, Math.min(94, line * .32))
    fade.addColorStop(0, '#0d0e16ec')
    fade.addColorStop(1, '#0d0e1600')
    c.fillStyle = fade
    c.fillRect(0, 0, w, line)
    c.restore()
    for (const k of this.keys) if (!k.black && active.has(k.midi))
      this.key(c, k, active.has(k.midi))
    // Redraw black keys over their neighbours whenever a white key lights.
    for (const k of this.keys) if (k.black && (active.has(k.midi) ||
      active.has(k.midi - 1) || active.has(k.midi + 1))) this.key(c, k, active.has(k.midi))
    const rim = c.createLinearGradient(0, 0, w, 0)
    rim.addColorStop(0, '#995aee')
    rim.addColorStop(.36, '#cd84ff')
    rim.addColorStop(.43, '#64eafe')
    rim.addColorStop(1, '#208ab2')
    c.fillStyle = rim
    c.fillRect(0, line - 2, w, 2)
    for (const m of active) {
      const k = this.keys[m - LOW], x = k.x + k.w / 2, col = palette(m)
      if (!this.active.has(m)) this.impacts.set(m, now)
      glow(c, x, line, k.w * 2.6, 82, col[3] + '42')
      glow(c, x, line - 1, k.w * 1.6, 16, col[3] + 'cb')
      glow(c, x, line - 1, k.w * .96, 5, '#ffffffed')
      if (!this.motion) continue
      const elapsed = Math.max(0, now - (this.impacts.get(m) ?? now)) * .001
      for (let j = 1; j <= 15; j++) {
        const age = (j * .618 + elapsed * (.64 + j % 3 * .2)) % 1
        const dx = Math.sin(j * 7.13) * k.w * (.3 + age * .65)
        const dy = age * (28 + (j * 37) % 60)
        c.globalAlpha = (1 - age) * .95
        c.fillStyle = j % 4 === 0 ? '#ffffff' : col[0]
        c.beginPath()
        c.arc(x + dx, line - dy, .6 + j % 4 * .31, 0, Math.PI * 2)
        c.fill()
      }
      c.globalAlpha = 1
    }
    this.active = active
  }
}
