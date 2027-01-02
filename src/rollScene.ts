import { lanePlan, type Lane } from './lanes.ts'
import { HIGH, LOW, MIDDLE, clamp, endOf, isBlack, nameOf, pianoPitch } from './music.ts'
import { limitedMemory } from './device.ts'
import type { Transport } from './transport.ts'

type Ctx = CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D
type Surface=HTMLCanvasElement|OffscreenCanvas
export type RollState=Pick<Transport,'targets'|'listening'|'colors'|'effects'|'theme'|'liveStart'|'coaching'|'wait'|'playing'|'speed'|'held'|'pending'|'live'|'fullRange'|'gateNotes'|'auto'|'fingers'|'trails'|'confirmations'> & {
  song:Pick<Transport['song'],'beat'|'kind'|'grid'>
}
function surface():Surface {
  return typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas')
}
type Tile={image:Surface,x:number,y:number}
type BarArt={x:number,w:number,h:number,r:number,path:Path2D,fill:CanvasGradient,font:string,label:string}
const burstX=Array.from({length:16},(_,i)=>2*Math.sin(i*12.083))
const sparkX=Array.from({length:16},(_,i)=>Math.sin(i*7.13))
interface Key { midi: number, x: number, w: number, black: boolean }
const purple = ['#e1acff', '#ca7bff', '#a34afb', '#bd68ff', '#310c54']
const cyan = ['#a5faff', '#5bebff', '#15bde9', '#32e6ff', '#003845']
function colors(hex: string) {
  if (hex === '#bb66ff') return purple
  if (hex === '#32dfff') return cyan
  const channels = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16))
  const tint = (target: number, amount: number) => '#' + channels.map(v =>
    Math.round(v + (target - v) * amount).toString(16).padStart(2,'0')).join('')
  return [tint(255,.65), tint(255,.3), tint(0,.17), hex, channels[0]*.3 + channels[1]*.59 + channels[2]*.11 > 118 ? '#10121d' : '#ffffff']
}

export function geometry(width: number, visible = 36, first = 0) {
  const unit = width / visible
  const keys: Key[] = []
  let i = -first
  for (let midi = LOW; midi <= HIGH; midi++) {
    const black = isBlack(midi)
    const offset = [1,6].includes(midi%12) ? -.04 : [3,10].includes(midi%12) ? .04 : 0
    keys.push({ midi, x: (i + offset - (black ? .312 : 0)) * unit, w: unit * (black ? .624 : 1), black })
    if (!black) i++
  }
  return keys
}

function shape(c: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}

// In unit coordinates the radial falloff depends only on the tint. The
// current transform still determines the position and radius of each draw.
const glows = new Map<string,CanvasGradient>()
function glow(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  let g=glows.get(color)
  if(!g){
    g=c.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,color)
    g.addColorStop(1,color.slice(0,7)+'00')
    if(glows.size>=32)glows.clear()
    glows.set(color,g)
  }
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

// Bake the nonmoving lane grid, ambient light and key bed at device resolution.
export class Scene {
  protected canvas: Surface
  protected ctx!: Ctx
  private backdrop = surface()
  private keys: Key[] = []
  protected w = 0
  protected h = 0
  protected ratio = 1
  private line = 0
  private keyHeight = 0
  protected labels = true
  protected targets?: Transport['targets']
  private ends: number[] = []
  // Each entry skips a block whose last release has passed, even
  // while a long pedal point pins the global prefix search in place.
  private releases: number[] = []
  private fade!: CanvasGradient
  private rim?: CanvasGradient
  private lanes:Lane[]=[]
  protected visible = 36
  protected first = 0
  protected readonly lowPower = limitedMemory()
  setRange(visible:number,first:number,labels:boolean) {
    const changed=this.first!==first || this.visible!==visible || this.labels!==labels
    this.first=first
    this.visible=visible
    this.labels=labels
    this.resize(changed)
  }
  velocity(m:number,y:number) {
    const height = this.keyHeight*(isBlack(m) ? .625 : 1)
    return .2 + .75*clamp((y-this.line)/height,0,1)
  }
  retain(m:number,x:number,y:number) {
    const k=this.keys[m-LOW]
    const pad=Math.min(2.5,k.w*.11)
    return x>=k.x-pad && x<k.x+k.w+pad && y>=this.line &&
      y<=this.line+this.keyHeight*(k.black ? .625 : 1)+pad
  }
  private impacts = new Map<number, number>()
  protected active = new Set<number>()
  private staged = new Set<number>()
  private pendingKeys = new Set<number>()
  private light = 0
  private beams = new Map<number, number>()
  protected burstUntil = 0
  private cachedColors: string[] = []
  // Paths are relative to the leading edge, so the whole bar can travel
  // by a fractional distance without rebuilding or resampling its outline.
  private bars=new Map<number,BarArt>()
  private tiles=new Map<number,Tile>()
  private faces=new Map<number,{shadow?:Path2D,bed:Path2D,top:Path2D,fill:CanvasGradient,side?:CanvasGradient}>()
  private lights:Tile[]=[]
  private halos:Tile[]=[]
  private sparkAge=new Float64Array(16)
  private sparkOffset=new Float64Array(16)
  private tilePixels=0
  private invalidateTiles(){
    this.bars.clear()
    this.tiles.clear()
    this.faces.clear()
    this.lights.length=0
    this.halos.length=0
    this.tilePixels=0
  }
  private shades = [purple, cyan]
  private byNote = new Map<number, number>()
  private palette(m: number) { return this.shades[this.byNote.get(m) ?? (m < MIDDLE ? 0 : 1)] }
  get activeKeys(){return this.active}
  private glowing = true
  animating(t:Pick<RollState,'effects'|'theme'|'held'|'trails'>, now:number) {
    return now < this.burstUntil || (this.motion && t.effects && t.theme!=='clean' && (t.held.size>0 || t.trails.size>0))
  }
  protected motion = typeof matchMedia==='undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(canvas: Surface,geometryOnly=false) {
    this.canvas = canvas
    if(!geometryOnly)this.attach()
  }
  protected attach(){
    this.ctx = this.canvas.getContext('2d', { alpha: false })!
  }

  resize(repaint = false) {
    if(!('clientWidth' in this.canvas))return
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight
    const r=Math.min(devicePixelRatio || 1,2,Math.sqrt((this.lowPower?2000000:4600000)/(w*h)))
    this.layout(w,h,r,this.visible,this.first,this.labels,this.motion,repaint)
  }
  layout(w:number,h:number,r:number,visible:number,first:number,labels:boolean,motion:boolean,repaint=false){
    if(!w || !h){this.w=this.h=0;return}
    if(this.visible!==visible || this.first!==first || this.labels!==labels)repaint=true
    this.visible=visible;this.first=first;this.labels=labels;this.motion=motion
    if (!repaint && w===this.w && h===this.h && r===this.ratio) return
    this.w = w
    this.h = h
    this.ratio = r
    this.keyHeight = Math.min(h * .38, clamp(w * .112, 94, 166), Math.max(82, h * .26))
    this.line = h - this.keyHeight
    this.keys = geometry(w,this.visible,this.first)
    if(!this.ctx)return
    // Assigning an unchanged dimension still clears and reallocates a canvas.
    // Panning, font loading and label changes only require repainting the bed.
    const width=Math.round(w*r), height=Math.round(h*r)
    for (const surface of [this.canvas,this.backdrop]) {
      if (surface.width!==width) surface.width=width
      if (surface.height!==height) surface.height=height
    }
    const c = this.backdrop.getContext('2d')!
    c.setTransform(r, 0, 0, r, 0, 0)
    this.ctx.setTransform(r, 0, 0, r, 0, 0)
    this.invalidateTiles()
    this.rim=undefined
    this.fade=this.ctx.createLinearGradient(0,0,0,Math.min(94,this.line*.32))
    this.fade.addColorStop(0,'#0d0e16ec')
    this.fade.addColorStop(1,'#0d0e1600')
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
      if (k.black === black && k.x+k.w>=-4 && k.x<=w+4) this.key(c, k, false)
  }

  hit(x: number, y: number) {
    if (y < this.line || y > this.h || x < 0 || x >= this.w) return
    if (y < this.line + this.keyHeight * .625) {
      const black = this.keys.find(k => k.black && x >= k.x && x < k.x + k.w)
      if (black) return black.midi
    }
    return this.keys.find(k => !k.black && x >= k.x && x < k.x + k.w)?.midi
  }

  // Only the opacity changes with the meter. Keep the two lights
  // independent, preserving their original source-over blend and clip.
  private ahead(beat:number){ return clamp(beat*5.25,3,5.4) }
  // Screen rectangle of a falling bar, shared by note editing and drawing scale.
  noteRect(n:{pitchMidi:number,startTimeSeconds:number,durationSeconds:number},time:number,beat:number){
    const k=this.keys[pianoPitch(n.pitchMidi)-LOW]
    if(!k)return
    const scale=this.line/this.ahead(beat)
    const bottom=this.line-(n.startTimeSeconds-time)*scale, top=bottom-n.durationSeconds*scale
    if(bottom<=0 || top>=this.line || k.x+k.w<0 || k.x>this.w)return
    const y=Math.max(0,top)
    return {x:k.x+k.w*.08,y,w:k.w*.84,h:Math.max(4,Math.min(this.line,bottom)-y),black:k.black}
  }
  noteAt<T extends {pitchMidi:number,startTimeSeconds:number,durationSeconds:number}>(notes:readonly T[],x:number,y:number,time:number,beat:number){
    let found:T|undefined, black=false
    for(const n of notes){
      const r=this.noteRect(n,time,beat)
      if(!r || x<r.x || x>r.x+r.w || y<r.y || y>r.y+r.h || (black && !r.black))continue
      found=n;black=r.black
    }
    return found
  }

  private ambient(c:Ctx){
    const w=this.w,r=this.ratio,line=this.line
    for(let side=0;side<2;side++){
      let tile=this.lights[side]
      if(!tile){
        const cx=w*(.21+side*.47),rx=w*.45,ry=line*.86
        const left=Math.max(0,Math.floor((cx-rx)*r)),top=Math.floor((line-ry)*r)
        const image=surface()
        image.width=Math.ceil(Math.min(w,cx+rx)*r)-left
        image.height=Math.ceil(line*r)-top
        const ctx=image.getContext('2d')!
        ctx.setTransform(r,0,0,r,-left,-top)
        glow(ctx,cx,line,rx,ry,this.shades[side][3]+'44')
        tile=this.lights[side]={image,x:left/r,y:top/r}
      }
      c.drawImage(tile.image,tile.x,tile.y,tile.image.width/r,tile.image.height/r)
    }
  }

  // Contact lighting depends only on the key width and hand color. Bake
  // the three radial layers once per hand at the widest key resolution.
  // A black key uses the same horizontal falloff over a narrower span.
  private prepareHalos(c:Ctx){
    const r=this.ratio,w=this.w/this.visible
    const half=Math.ceil(2.6*w*r)+1,top=Math.floor((this.line-83)*r)
    for(const col of this.shades){
      const image=surface()
      image.width=half*2
      image.height=Math.ceil((this.line+83)*r)-top
      const ctx=image.getContext('2d')!
      ctx.setTransform(r,0,0,r,half,-top)
      glow(ctx,0,this.line,w*2.6,82,col[3]+'42')
      glow(ctx,0,this.line-1,w*1.6,16,col[3]+'cb')
      glow(ctx,0,this.line-1,w*.96,5,'#ffffffed')
      this.halos.push({image,x:half/(r*w),y:top/r})
      c.drawImage(image,0,0)
    }
  }

  // Keep labels at the screen's exact pixel phase. Copying a freshly
  // allocated canvas on a strike can block the worker on the compositor.
  private stamp(c:Ctx,k:Key,lit:boolean){
    if(typeof document==='undefined'){this.key(c,k,lit);return}
    const col=this.palette(k.midi)
    const variant=lit ? (col===this.shades[0]?1:2) : 0
    const id=k.midi*3+variant
    let tile=this.tiles.get(id)
    const r=this.ratio
    if(!tile){
      const pad=4
      const x=Math.floor((k.x-pad)*r), y=Math.floor((this.line-1)*r)
      const width=Math.ceil((k.x+k.w+pad)*r)-x
      const height=Math.ceil((this.line+this.keyHeight*(k.black?.625:1)+4)*r)-y
      const limit=this.lowPower ? 600000 : 1500000
      if(width*height>limit/4){this.key(c,k,lit);return}
      while(this.tilePixels+width*height>limit && this.tiles.size){
        const [old,value]=this.tiles.entries().next().value!
        this.tilePixels-=value.image.width*value.image.height
        this.tiles.delete(old)
      }
      const image=surface()
      image.width=width;image.height=height
      const ctx=image.getContext('2d')!
      ctx.setTransform(r,0,0,r,-x,-y)
      this.key(ctx,k,lit)
      tile={image,x:x/r,y:y/r}
      this.tiles.set(id,tile)
      this.tilePixels+=width*height
    }
    c.drawImage(tile.image,tile.x,tile.y,tile.image.width/r,tile.image.height/r)
  }

  private key(c: Ctx, k: Key, lit: boolean) {
    const { midi, black } = k, col = this.palette(midi)
    const y = this.line, x = k.x + .65, w = k.w - 1.3
    const h = this.keyHeight * (black ? .625 : 1)
    // A pressed key pivots downward. Narrow the front lip and darken the bed.
    const lip = lit ? (black ? 2.5 : 1.5) : (black ? 7 : 5)
    const id=midi*3+(lit ? (col===this.shades[0]?1:2) : 0)
    let face=this.faces.get(id)
    if(!face){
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
      const path=(left:number,width:number,height:number)=>{
        const result=new Path2D()
        result.roundRect(left,y,width,height,[0,0,radius,radius])
        return result
      }
      const shadow=black ? path(x-2,w+5,h+3) : undefined
      const bed=path(x,w,h-1)
      const top=path(black?x+1:x,black?w-2:w,h-lip)
      const side=lit ? c.createLinearGradient(x,0,x+w,0) : undefined
      if(side){
        side.addColorStop(0,'#16102b70')
        side.addColorStop(.13,'#ffffff16')
        side.addColorStop(.85,'#ffffff00')
        side.addColorStop(1,'#12092c73')
      }
      face={shadow,bed,top,fill:g,side}
      this.faces.set(id,face)
    }
    if(face.shadow){
      c.fillStyle='#00061a42'
      c.fill(face.shadow)
    }
    c.fillStyle = lit ? col[4] : black ? '#08090e' : '#a7abbb'
    c.fill(face.bed)
    c.fillStyle=face.fill
    c.fill(face.top)
    if(black){
      c.strokeStyle=lit ? col[0] : '#ffffff21'
      c.lineWidth=1
      c.stroke(face.top)
    }
    if(face.side){
      c.fillStyle=face.side
      c.fill(face.top)
    }
    if (!this.labels) return
    const octave = midi % 12 === 0
    const text = nameOf(midi)
    const rotate = w < (black ? 18 : 12)
    const size = rotate ? clamp(w, 6.5, 10) : clamp(w * (black ? .47 : .37), 8, black ? 11 : 13)
    c.save()
    const inset = rotate ? 15 : black ? 11 : 16
    const center = black ? h-lip-inset : Math.max(h-lip-inset, (h*.625+h-lip)/2)
    c.translate(x + w / 2, y + center)
    if (rotate) c.rotate(-Math.PI / 2)
    c.font = (octave || lit ? '700 ' : '550 ') + size + 'px "Geist Variable", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = lit ? col[4] : black ? '#c5c6d3' : octave ? '#25283b' : '#65697c'
    c.fillText(text, 0, 0, rotate ? Math.min(32,2*center-1) : w - 1)
    c.restore()
  }

  private bar(c: Ctx, m: number, length: number, bottom: number, side?: number, finger?: number, raw = m, index=-1, uncertain=false) {
    const k = this.keys[m - LOW], col = side === undefined ? this.palette(m) : this.shades[side]
    let art=this.bars.get(index)
    if(!art){
      const lane=this.lanes[index]
      const centerX=k.x+k.w/2
      if (centerX<0 || centerX>this.w) return
      const half=k.w*(k.black ? .48 : .405)
      // Keep the bar centered over the key even with a neighbor on one side.
      const room=(other:Key)=>Math.abs(other.x+other.w/2-centerX)/2-.6
      const radius=Math.max(1,Math.min(half,lane?.trimLeft?room(this.keys[m-LOW-1]):half,
        lane?.trimRight?room(this.keys[m-LOW+1]):half))
      const left=centerX-radius,width=radius*2
      const registers=lane?.registers
      const split=registers && registers.length>1
      const w=split ? width/registers.length : width
      const x=split ? left+w*registers.indexOf(raw) : left
      // The leading edge is the attack. Shorten only the release edge
      // for a same-key re-strike, never an isolated short note.
      const h = Math.max(1,length-Math.min(length*.3,lane?.gap??0))
      if (h<=2 || w<=2) {
        c.fillStyle=col[1]
        c.fillRect(x,bottom-h,Math.max(.5,w-.4),h)
        return
      }
      const r=Math.min(w/3,h/2,6)
      const path=new Path2D()
      path.roundRect(x+.5,.5-h,w-1,h-1,r)
      const fill=c.createLinearGradient(0,-h,0,0)
      fill.addColorStop(0,col[1])
      fill.addColorStop(1,col[2])
      art={x,w,h,r,path,fill,font:'700 '+clamp(w*.42,7,13)+'px "Geist Variable", sans-serif',label:nameOf(split?raw:m)}
      if(index>=0){
        if(this.bars.size>=256)this.bars.delete(this.bars.keys().next().value!)
        this.bars.set(index,art)
      }
    }
    const {x,w,h,r}=art
    const top=bottom-h
    const ratio=this.ratio
    c.setTransform(ratio,0,0,ratio,0,bottom*ratio)
    if(this.glowing){
      c.strokeStyle=col[3]+'30';c.lineWidth=8;c.stroke(art.path)
      c.strokeStyle=col[3]+'60';c.lineWidth=4;c.stroke(art.path)
    }
    c.fillStyle=art.fill
    c.fill(art.path)
    c.strokeStyle=col[0]
    c.lineWidth=1
    c.stroke(art.path)
    c.setTransform(ratio,0,0,ratio,0,0)
    c.fillStyle = '#ffffff35'
    c.fillRect(x + 2, top + r, 1.25, h - 2 * r)
    if(uncertain && w>4 && h>5) {
      c.fillStyle='#ffcb69'
      c.fillRect(x+1,bottom-5,w-2,3)
    }
    const octaveMark = raw!==m && this.labels && w>=12 && h>(finger ? 51 : 34)
    if (octaveMark) {
      c.fillStyle=col[4]
      c.font='700 10px "Geist Variable", sans-serif'
      c.textAlign='center'
      c.textBaseline='middle'
      c.fillText((raw>m?'↑':'↓')+Math.abs(raw-m)/12, x+w/2, top+(finger ? 23 : 9), w-2)
    }
    // Keep the hand initial clear of the octave and fingering annotations.
    if (side!==undefined && w>(octaveMark && !finger ? 34 : finger ? 28 : 23) && h>42) {
      c.fillStyle=col[4]
      c.font='700 9px "Geist Variable", sans-serif'
      c.textAlign='left'
      c.textBaseline='middle'
      c.fillText(side?'R':'L',x+3,top+10)
    }
    if (finger && w >= 12 && h > (this.labels ? 36 : 15)) {
      c.fillStyle = col[4]
      c.font = '650 11px "Geist Variable", sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(String(finger), x + w / 2, top + 10)
    }
    if (this.labels && h > 12) {
      const outline = this.glowing && w >= 13
      if (outline) { c.strokeStyle = col[4]==='#ffffff' ? '#090a12cc' : '#ffffffaa'; c.lineWidth = 2.5; c.lineJoin = 'round' }
      c.fillStyle = col[4]
      c.font = art.font
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      const center = bottom - Math.min(16, h / 2)
      if (w < 13 && h > 16) {
        c.save()
        c.translate(x + w / 2, center)
        c.rotate(-Math.PI / 2)
        c.fillText(art.label, 0, 0, Math.min(h - 3, 23))
        c.restore()
      } else {
        if (outline) c.strokeText(art.label, x + w / 2, center, w - 2)
        c.fillText(art.label, x + w / 2, center, w - 2)
      }
    }
  }

  paint(t:RollState,now:number,time:number,level:number) {
    const { ctx: c, line, w, h, ratio } = this
    if (w <= 0 || h <= 0 || !this.fade) return
    const { song, listening } = t
    const glowing=t.theme!=='clean'
    if (this.glowing!==glowing || this.cachedColors[0]!==t.colors[0] || this.cachedColors[1]!==t.colors[1]) {
      this.glowing=glowing
      this.invalidateTiles()
      this.cachedColors = t.colors.slice()
      this.shades = t.colors.map(colors)
      this.rim = undefined
    }
    this.byNote.clear()
    if (t.targets !== this.targets) {
      this.bars.clear()
      this.targets = t.targets
      let end=0
      this.releases.length=0
      this.ends=t.targets.map((n,i)=>{
        const until=endOf(n),block=i>>4
        this.releases[block]=Math.max(this.releases[block]??0,until)
        return end=Math.max(end,until)
      })
      this.lanes=lanePlan(t.targets,t.fullRange)
      this.impacts.clear()
      this.beams.clear()
      this.active.clear()
    }
    const fx = glowing && t.effects && this.motion
    // The first drawImage of a new surface can synchronously rasterize
    // it. Prime both textures behind the opaque bed on the setup frame
    // so that work never waits for the first audible hammer.
    if(fx && !this.lights.length)this.ambient(c)
    if(glowing && t.effects && !this.halos.length)this.prepareHalos(c)
    c.drawImage(this.backdrop, 0, 0, this.backdrop.width / ratio, this.backdrop.height / ratio)
    const ahead = this.ahead(song.beat), scale = line / ahead
    c.save()
    c.beginPath()
    c.rect(0, 0, w, line)
    c.clip()
    if (fx) {
      this.light = Math.max(level, this.light * .86)
      if (this.light > .015) {
        c.globalAlpha = Math.min(.85, this.light * 1.15)
        this.ambient(c)
        c.globalAlpha = 1
      }
    }
    const position = listening ? (now - t.liveStart) / 1000 : time
    const beatLine = (at:number,measure?:number) => {
      const y = line - (at-position)*scale
      c.fillStyle = measure ? '#c6d1ff38' : '#c6d1ff16'
      c.fillRect(0,y,w,measure ? 1.5 : 1)
      if (measure && y>22 && y<line-8) {
        c.font='600 11px "Geist Variable", sans-serif'
        c.fillStyle='#bec7eaad'
        c.fillText(String(measure),7,y-4)
      }
    }
    if (!listening && song.grid?.length) {
      const grid=song.grid
      let a=0,b=grid.length
      while(a<b) { const j=(a+b)>>1; if(grid[j].time<position) a=j+1; else b=j }
      for(let i=a;i<grid.length && grid[i].time<=position+ahead;i++)
        beatLine(grid[i].time,grid[i].measure)
    } else for (let i=Math.floor(position/song.beat);i<=(position+ahead)/song.beat;i++)
      beatLine(i*song.beat,!listening && (song.kind==='Demo'||song.kind==='Lesson') && i%4===0 ? 1+i/4:undefined)
    if (t.coaching && !t.wait && t.playing) {
      for (const window of [.105,.045]) {
        c.fillStyle=window<.05?'#bbf8ff33':'#c2a4ff1c'
        c.fillRect(0,line-window*t.speed*scale,w,window*t.speed*scale)
      }
    }
    const active = this.staged
    active.clear()
    for (const p of t.held.values()) active.add(pianoPitch(p))
    const pending=this.pendingKeys
    pending.clear()
    for (const p of t.pending) pending.add(pianoPitch(p))
    if (listening) {
      for (const [p, since] of t.live) {
        active.add(p)
        const age = Math.max(0, now - since)
        const gap = this.motion ? Math.max(0, 1 - age / 210) ** 2 * line * .6 : 0
        this.bar(c, p, 32 + age * scale / 1000, line - gap)
      }
    } else {
      const notes = t.targets
      let first=0,last=this.ends.length
      while(first<last) { const j=(first+last)>>1; if(this.ends[j]<=time) first=j+1; else last=j }
      const targets=t.gateNotes
      for (let i = first; i < notes.length; i++) {
        if(!(i&15) && this.releases[i>>4]<=time){i+=15;continue}
        const n = notes[i], start = n.startTimeSeconds
        if (start > time + ahead) break
        if (endOf(n) <= time) continue
        const p = pianoPitch(n.pitchMidi)
        const waiting = targets.length>0 && targets.some(target=>target.startTimeSeconds===start && pianoPitch(target.pitchMidi)===p)
        const bottom = waiting ? line - 5 : line - (start - time) * scale
        const side = (n.hand ?? (n.pitchMidi < MIDDLE ? 'Left':'Right')) === 'Left' ? 0 : 1
        if (start <= time && !waiting && !t.wait && (!t.coaching || t.auto)) active.add(p)
        if (start <= time || waiting) this.byNote.set(p,side)
        const key=this.keys[p-LOW],center=key.x+key.w/2
        if(center<0 || center>w)continue
        this.bar(c, p, n.durationSeconds * scale, bottom, side, t.fingers ? n.finger : undefined, n.sourcePitch ?? n.pitchMidi, i, (n.confidence??1)<.5)
      }

    }
    if (fx) {
      for (const p of active) {
        if (this.active.has(p)) continue
        this.impacts.set(p, now)
        this.burstUntil = Math.max(this.burstUntil, now + 610)
      }
      for (const p of t.trails) this.beams.set(p, now)
      for (const [p, stamp] of this.beams) {
        const fade = 1 - (now - stamp) / 500
        if (fade <= 0) { this.beams.delete(p); continue }
        this.burstUntil = Math.max(this.burstUntil, stamp + 520)
        const k = this.keys[p - LOW]
        c.globalAlpha = fade
        glow(c, k.x+k.w/2,line,k.w*.8,line*.55,this.palette(p)[3]+'a0')
      }
      for (const [m, stamp] of this.impacts) {
        const age = Math.max(0, (now-stamp)/560)
        if (age >= 1) { this.impacts.delete(m); continue }
        const k = this.keys[m-LOW]
        if(k.x+2.5*k.w+2<0 || k.x-1.5*k.w>w)continue
        const tint=this.palette(m)[0]
        c.globalAlpha = (1-age) ** 1.3
        for (let i=0;i<16;i++) {
          const x = k.x + k.w * (.5 + age * burstX[i])
          const y = line - (54 + i*7) * age + 45 * age ** 2
          c.fillStyle = i % 4 ? tint : '#ffffff'
          c.fillRect(x,y,1.8,3)
        }
      }
      c.globalAlpha = 1
    }
    c.fillStyle = this.fade
    c.fillRect(0, 0, w, Math.min(94,line*.32))
    c.restore()
    for (const m of active) {
      const k=this.keys[m-LOW]
      if(!k.black && k.x+k.w>=-4 && k.x<=w+4)this.stamp(c,k,true)
    }
    // Redraw black keys over their neighbours whenever a white key lights.
    for (const k of this.keys) if (k.black && k.x+k.w>=-4 && k.x<=w+4 && (active.has(k.midi) ||
      active.has(k.midi - 1) || active.has(k.midi + 1))) this.stamp(c, k, active.has(k.midi))
    if (glowing) for (const m of active) {
      const k=this.keys[m-LOW]
      glow(c,k.x+k.w/2,line+this.keyHeight*(k.black?.3:.6),k.w*(k.black?1.1:.9),this.keyHeight*.45,this.palette(m)[0]+'70')
    }
    for (const p of pending) {
      const k=this.keys[p-LOW]
      const center=k.x+k.w/2
      if (center<0 || center>w) {
        const left=center<0
        c.fillStyle=this.palette(p)[1]
        c.font='700 14px "Geist Variable", sans-serif'
        c.textAlign=left ? 'left' : 'right'
        c.fillText(left ? '← '+nameOf(p) : nameOf(p)+' →',left ? 6 : w-6,line-12)
        continue
      }
      c.strokeStyle=this.palette(p)[3]
      c.lineWidth=Math.min(3,k.w/5)
      const top = k.black ? line+3 : line+this.keyHeight*.65
      shape(c,k.x+1.5,top,Math.max(2,k.w-3),this.keyHeight*(k.black ? .625 : 1)+line-top-6,3)
      c.stroke()
      if (fx) glow(c,k.x+k.w/2,line,k.w*1.7,42,this.palette(p)[3]+'89')
    }
    // A short tap may begin and end between two animation frames.
    for (const [p,at] of t.confirmations) {
      if (now-at>=180) { t.confirmations.delete(p); continue }
      const key=this.keys[p-LOW]
      this.burstUntil=Math.max(this.burstUntil,at+180)
      c.fillStyle='#94ffe4'
      c.globalAlpha=fx ? clamp(1-(now-at)/180,0,1) : 1
      c.fillRect(key.x+1,line+1,key.w-2,5)
      c.globalAlpha=1
    }
    if (!this.rim) {
      const rim=this.rim=c.createLinearGradient(0,0,w,0)
      rim.addColorStop(0,this.shades[0][2])
      rim.addColorStop(.36,this.shades[0][1])
      rim.addColorStop(.43,this.shades[1][1])
      rim.addColorStop(1,this.shades[1][2])
    }
    c.fillStyle = this.rim
    c.fillRect(0, line - 2, w, 2)
    if(fx && active.size){
      const elapsed=now*.001
      for(let j=1;j<=15;j++){
        const age=this.sparkAge[j]=(j*.618+elapsed*(.64+j%3*.2))%1
        this.sparkOffset[j]=sparkX[j]*(.3+age*.65)
      }
    }
    for (const m of active) {
      const k = this.keys[m - LOW], x = k.x + k.w / 2, col = this.palette(m)
      if (!glowing || !t.effects || x+k.w*2.6<0 || x-k.w*2.6>w) continue
      const halo=this.halos[col===this.shades[0]?0:1]
      const half=halo.x*k.w
      c.drawImage(halo.image,x-half,halo.y,half*2,halo.image.height/ratio)
      if (!fx) continue
      for (let j = 1; j <= 15; j++) {
        const age = this.sparkAge[j]
        const dx = this.sparkOffset[j] * k.w
        const dy = age * (28 + (j * 37) % 60)
        c.globalAlpha = (1 - age) * .95
        c.fillStyle = j % 4 === 0 ? '#ffffff' : col[0]
        c.beginPath()
        c.arc(x + dx, line - dy, .6 + j % 4 * .31, 0, Math.PI * 2)
        c.fill()
      }
      c.globalAlpha = 1
    }
    this.staged = this.active
    this.active = active
  }
}
