import { Context, setContext, Compressor, Frequency, Gain, Panner, PolySynth, Reverb, Sampler, Synth, getContext, start } from 'tone'
import { advanceAttack, compressorDelay, outputDelay, damperTail } from './timing.ts'
import { ceilingCurve, hammerStart } from './trim.ts'
import { limitedMemory } from './device.ts'
import { clamp, endOf, type Note } from './music.ts'
import type { Instrument } from './transport.ts'

export const presets = ['Grand Piano', 'Soft Piano', 'Bright Piano', 'Cinematic Piano'] as const
export type Preset = typeof presets[number]
const dynamics = [4, 8, 11, 15]
// Samples span the on-screen keys. Tone repitches the end samples for the
// remaining piano octaves instead of inventing out-of-bank URLs.
const rootOf = (m: number) => clamp(Math.round(m / 3) * 3, 36, 96)
const layerOf = (v: number) => v < .37 ? 4 : v < .59 ? 8 : v < .79 ? 11 : 15
// Cross the velocity boundaries with an equal-power fade and a flat
// slope at both ends. The requested layer is always loaded first.
const thresholds=[.37,.59,.79]
const blendWidth=.037
const blendAt=(v:number)=>{
  for(let i=0;i<thresholds.length;i++)if(Math.abs(v-thresholds[i])<blendWidth)return i
  return -1
}
const hz = (p: number) => Frequency(p, 'midi').toFrequency()

interface Entry {
  hammer: number
  skip: number
  pcm: AudioBuffer
  root: number
  layer: number
  bytes: number
  pan: Panner
  sample?: Sampler
  last: number
  busyUntil: number
}

interface Voice {
  entries: Entry[]
  stops: ((at:number, tail:number)=>void)[]
  channel: number
  tail: number
  pitch: number
  manual: boolean
  down: boolean
  lead: boolean
  velocity: number
  start: number
}

// Use Tone's native-context adapter where the browser can supply the
// whole graph. Otherwise its compatibility layer remains responsible for
// the entire instrument. Never mix nodes or buffers from two contexts.
let shared:ReturnType<typeof getContext> | undefined
function pianoContext(){
  if(shared)return shared
  const initial=getContext()
  if(typeof AudioContext!=='undefined' && !(initial.rawContext instanceof AudioContext) &&
     typeof AudioContext.prototype.createStereoPanner==='function' &&
     typeof AudioBuffer!=='undefined' && typeof AudioBufferSourceNode!=='undefined' &&
     typeof AudioBuffer.prototype.copyFromChannel==='function' &&
     typeof AudioBufferSourceNode.prototype.start==='function'){
    let native:AudioContext|undefined
    try {
      native=new AudioContext({latencyHint:'interactive'})
      const context=new Context({context:native,lookAhead:.012,updateInterval:.025})
      setContext(context,true)
    }catch{
      void native?.close().catch(()=>{})
    }
  }
  return shared=getContext()
}

// Decode only the working set. Manual and automatic playback share the PCM
// buffer but have separate release groups, even if they play the same note.
export class Piano implements Instrument {
  private readonly context=pianoContext()
  private limiter = new Compressor(-13, 3)
  private ceiling = this.context.createWaveShaper()
  private retryAt = new Map<string,number>()
  private output = new Gain(.78).connect(this.limiter)
  private room = new Reverb({ decay: 1.9, preDelay: .014, wet: .13 }).connect(this.output)
  private meter = this.context.createAnalyser()
  private wave = new Float32Array(256)
  private cache = new Map<string, Entry>()
  private voices = new Map<number, Voice>()
  private pedals = new Map<string,number>()
  private filePedals = new Map<number,number>()
  private scheduled = new Set<{ entry?:Entry, stop:(at:number,tail:number)=>void, end:number }>()
  private aux = new Panner(0).connect(this.room)
  // Pan is fixed for every dynamic layer, release and resonance of a root.
  // Share that node for the lifetime of the instrument, including cache misses.
  private pans = new Map<number,Panner>()
  private encoded = new Map<string,ArrayBuffer>()
  private encodedBytes = 0
  private ringAt = -1
  private rings = new Set<number>()
  private requested = new Set<string>()
  // Keep repeats in score order, separate from the recent coverage meter.
  private phrase:string[]=[]
  private score?:readonly Note[]
  private next=0
  private excerpt=new Map<string,Entry>()
  private pinned=new Map<Entry,number>()
  fallbacks = 0
  missingSamples = 0
  get coverage() {
    let hits = 0
    for (const key of this.requested) if (this.cache.has(key)) hits++
    return this.requested.size ? Math.round(100*hits/this.requested.size) : 0
  }
  get clockRunning() { return this.context.rawContext.state==='running' }
  clock() { return this.context.currentTime ?? this.context.now() }
  graphDelay = 0
  private presented = 0
  presentationClock() {
    const ctx=this.context.rawContext as unknown as AudioContext
    if(ctx.state==='running'){
      const rendered=ctx.currentTime
      this.presented=Math.max(this.presented,rendered-outputDelay(ctx,performance.now(),rendered))
    }
    return this.presented
  }
  private queued = new Set<string>()
  private upcoming = new Set<string>()
  private busy = 0
  private closed = false
  private controller = new AbortController()
  private readonly small = limitedMemory()
  // Make room for a chord, its releasing predecessors and the next
  // chord together. Repeatedly decoding an evicted 16s stereo layer can
  // cost more transient memory than keeping the phrase resident.
  private readonly budget = (this.small ? 88 : 128) * 1048576
  private cachedBytes=0
  readonly scheduleAhead = this.small ? { min:.76, max:1.14 } : { min:.8, max:1.4 }
  private reserve=0
  preloadSeconds(playing:boolean) {
    // On a larger cache decode the opening phrase while the score is
    // idle. Leave room for the attack layers on a small cache.
    if(!playing) return this.small ? 1.2 : 6
    // Expand only when sample delivery falls behind. Protect imminent
    // notes before speculative layers in the decoded bank.
    return this.small ? 1.92+Math.min(.8,this.reserve) : 3.6+this.reserve
  }
  private fallback = new PolySynth(Synth, {
    oscillator: { type: 'custom', partials: [1, .42, .18, .08, .035] },
    envelope: { attack: .003, decay: 2, sustain: .025, release: .28, decayCurve: 'exponential' },
    volume: -10,
  }).connect(this.room)

  preset: Preset = 'Grand Piano'
  touch = .5
  ambience = .13
  onStatus = () => {}
  failed = false
  get ready() {
    for(const entry of this.cache.values()) if(entry.layer)return true
    return false
  }
  get sustained() { return [...this.pedals.values()].some(d=>d>=.5) }

  constructor() {
    const context=this.context
    context.lookAhead = .012
    // Tone defaults to a worker message every half-lookahead (6 ms).
    // Scheduled attacks already use Web Audio timestamps. Tone still
    // needs its ticker for envelope cleanup and the manual sampler.
    if('updateInterval' in context)context.updateInterval=.025
    void compressorDelay(this.context.sampleRate).then(d=>{this.graphDelay=d}).catch(()=>{})
    this.ceiling.curve=ceilingCurve()
    this.limiter.connect(this.ceiling)
    this.ceiling.connect(this.context.rawContext.destination)
    this.meter.fftSize = this.wave.length
    this.output.connect(this.meter)
    // A full bank of speculative long stereo layers competes with the
    // opening phrase for decoder slots and forces collection during play.
    // Keep a small spread for immediate manual input. The transport
    // requests the actual dynamics and roots in score order.
    this.want('60-11')
    // Give the first phrase priority over pedal clicks.
    queueMicrotask(() => {
      this.want('pedal-D')
      this.want('pedal-U')
      if(!this.small)for(const p of [45,57,69,81])this.want(p+'-8')
    })
  }

  monitor(node:AudioWorkletNode) {
    this.ceiling.connect(node)
    node.connect(this.context.rawContext.destination)
    return () => { this.ceiling.disconnect(node); node.disconnect() }
  }

  unlock() { return start() }
  // A silent side connection for recorders without an audio output.
  tap(node:AudioNode) {
    this.ceiling.connect(node)
    return () => { this.ceiling.disconnect(node) }
  }
  volume(v: number) { this.output.gain.rampTo(v, .025) }
  setRoom(v: number) {
    this.ambience = clamp(v, 0, .55)
    this.room.wet.rampTo(this.ambience, .08)
  }
  setPreset(name: Preset) {
    this.preset = name
    this.setRoom([.13, .17, .07, .38][presets.indexOf(name)])
  }
  level() {
    this.meter.getFloatTimeDomainData(this.wave)
    let power = 0
    for (let i=0;i<this.wave.length;i++) power+=this.wave[i]*this.wave[i]
    return Math.min(1, Math.sqrt(power / this.wave.length) * 6)
  }

  private want(name: string, priority: 'strike' | 'phrase' | 'background' = 'background') {
    const loaded = this.cache.get(name)
    if (loaded) { loaded.last = performance.now(); return loaded }
    if (this.closed || this.pending.has(name) || (this.retryAt.get(name)??0)>performance.now()) return
    if(priority!=='background') this.queued.delete(name)
    if (priority === 'strike') this.upcoming = new Set([name, ...this.upcoming])
    else if (priority === 'phrase') this.upcoming.add(name)
    else if(!this.upcoming.has(name)) this.queued.add(name)
    this.pump()
  }

  private pending = new Set<string>()
  private pump() {
    // Stagger releases and resonance while playback is active. One
    // background decode leaves room for the next attack and avoids a
    // burst of stereo buffer allocations at a chord change.
    const limit = this.small ? 2 : 4
    while (!this.closed && this.busy < limit && (this.upcoming.size || this.queued.size)) {
      if(this.scheduled.size && this.busy>=(this.upcoming.size?2:1))break
      const queue = this.upcoming.size ? this.upcoming : this.queued
      const key = queue.values().next().value!
      queue.delete(key)
      if (this.pending.has(key) || this.cache.has(key)) continue
      this.pending.add(key)
      ++this.busy
      void this.loadSample(key).catch(() => {
        this.retryAt.set(key,performance.now()+2500)
        if (!this.closed && !this.failed) { this.failed = true; this.onStatus() }
      }).finally(() => {
        this.pending.delete(key)
        --this.busy
        this.pump()
      })
    }
  }

  private async loadSample(key:string) {
    try { await this.decode(key) }
    catch (error) {
      if(this.closed) throw error
      await new Promise(resolve=>setTimeout(resolve,160))
      if(!this.closed) await this.decode(key)
    }
    this.retryAt.delete(key)
    if(!this.closed && this.failed && this.ready && !this.retryAt.size) {
      this.failed=false
      this.onStatus()
    }
  }

  private async decode(key:string) {
    const entry=await this.loadEntry(key,this.controller.signal)
    if(!entry) return
    const first=entry.layer>0 && !this.ready
    this.cache.set(key,entry)
    this.cachedBytes+=entry.bytes
    this.trim()
    if(first || this.requested.has(key)) this.onStatus()
  }

  // decodeAudioData detaches its input. Retain a bounded compressed
  // copy of repeat samples instead of making another service worker
  // round trip each time an idle PCM layer is evicted.
  private async sampleBytes(key:string,signal:AbortSignal){
    const hit=this.encoded.get(key)
    if(hit){
      this.encoded.delete(key)
      this.encoded.set(key,hit)
      return hit.slice(0)
    }
    const response = await fetch('./c5-v1/' + key + '.mp3', {signal})
    if (!response.ok) throw new Error('Sample missing')
    const data=await response.arrayBuffer()
    signal.throwIfAborted()
    const limit=(this.small?6:12)*1048576
    if(!this.closed && !this.encoded.has(key) && data.byteLength<=limit){
      while(this.encodedBytes+data.byteLength>limit){
        const oldest=this.encoded.keys().next().value!
        this.encodedBytes-=this.encoded.get(oldest)!.byteLength
        this.encoded.delete(oldest)
      }
      this.encoded.set(key,data.slice(0))
      this.encodedBytes+=data.byteLength
    }
    return data
  }

  private async loadEntry(key:string,signal:AbortSignal,seconds=Infinity) {
    const bytes=await this.sampleBytes(key,signal)
    const decoded=await this.context.decodeAudioData(bytes).catch(error=>{
      const invalid=this.encoded.get(key)
      if(invalid){
        this.encoded.delete(key)
        this.encodedBytes-=invalid.byteLength
      }
      throw error
    })
    if (this.closed || signal.aborted) return
    const onset=hammerStart(decoded)
    const skip=Math.max(0,onset-Math.round(.002*decoded.sampleRate))
    let pcm = decoded
    const length=Math.min(decoded.length-skip,Math.ceil(seconds*decoded.sampleRate))
    // Web Audio can start at an exact frame offset in the decoded bank.
    // Only comparison excerpts need their own short buffers here.
    if (Number.isFinite(seconds) && length<decoded.length) {
      pcm = this.context.createBuffer(decoded.numberOfChannels,length,decoded.sampleRate)
      for(let ch=0;ch<pcm.numberOfChannels;ch++)
        pcm.getChannelData(ch).set(decoded.getChannelData(ch).subarray(skip,skip+length))
    }
    const [a,b] = key.split('-')
    const layer = Number(a) ? Number(b) : 0
    const root = layer ? Number(a) : Number(b) || 60
    let pan=this.pans.get(root)
    if(!pan){
      pan=new Panner({pan:clamp((root-63)/112,-.27,.27),channelCount:2}).connect(this.room)
      this.pans.set(root,pan)
    }
    const hammer=layer ? Math.max(0,onset-skip)/pcm.sampleRate : 0
    return {pcm,skip:pcm===decoded ? skip : 0,hammer,root,layer,bytes:pcm.length*pcm.numberOfChannels*4,
      pan,last:performance.now(),busyUntil:0}
  }

  // Scheduled playback already owns its source and envelope. Create the
  // interactive sampler only for layers actually played by the user.
  private manualLayer(e:Entry){
    // Tone's manual sampler always starts at frame zero. Trim once on
    // first manual use. Sources already scheduled retain the old buffer.
    if(e.skip){
      const {pcm,skip}=e
      const trimmed=this.context.createBuffer(pcm.numberOfChannels,pcm.length-skip,pcm.sampleRate)
      for(let ch=0;ch<pcm.numberOfChannels;ch++)pcm.copyFromChannel(trimmed.getChannelData(ch),ch,skip)
      const saved=skip*pcm.numberOfChannels*4
      this.cachedBytes-=saved
      e.bytes-=saved
      e.pcm=trimmed
      e.skip=0
    }
    return e.sample??=new Sampler({urls:{[e.root]:e.pcm},attack:.001,
      release:e.root<55?.52:.33,curve:'exponential'}).connect(e.pan)
  }

  private trimTimer?:ReturnType<typeof setTimeout>
  private trim() {
    if (this.cachedBytes <= this.budget) return
    const used = new Set<Entry>()
    for(const voice of this.voices.values())for(const e of voice.entries)used.add(e)
    // A cancelled voice can still be fading through its panner. Wait for
    // onended, and evict speculative effects before the approaching chord.
    for (const item of this.scheduled) if (item.entry) used.add(item.entry)
    const now=this.clock()
    // A later decode can finish just before a chord starts. Evict the
    // most distant unused layers first, even when the first key is old.
    const priority=new Map<string,number>()
    // The same layers often return just outside the prefetch window.
    // Rank cached entries by their next use without decoding ahead or
    // retaining a second copy of the score. Prefer the small damper and
    // resonance buffers to a large layer with no upcoming strike.
    const score=this.score
    if(score){
      const end=Math.min(score.length,this.next+96)
      for(let i=end-1;i>=this.next;i--){
        const n=score[i]
        const root=rootOf(n.pitchMidi)
        const layer=layerOf(this.response(n.amplitude,false))
        priority.set(root+'-'+layer,end-i)
        priority.set('up-'+root,end-i)
        priority.set('ring-'+root,end-i)
      }
    }
    for(const key of this.phrase){
      const root=key.slice(0,key.indexOf('-'))
      priority.set('up-'+root,97)
      priority.set('ring-'+root,97)
    }
    for(let i=this.phrase.length-1;i>=0;i--) priority.set(this.phrase[i],97+this.phrase.length-i)
    const order=[...this.cache].sort(([a,x],[b,y]) =>
      (priority.get(a)??0)-(priority.get(b)??0) ||
      Number(this.requested.has(a))-Number(this.requested.has(b)) ||
      // A key-up sample costs a small fraction of an attack. Keep
      // short effects ahead of speculative long layers on equal priority.
      Number(!x.layer)-Number(!y.layer) || x.last-y.last)
    for (const [key,e] of order) {
      if (used.has(e) || this.pinned.has(e) || now < e.busyUntil) continue
      this.free(e)
      this.cache.delete(key)
      this.cachedBytes-=e.bytes
      if (this.cachedBytes <= this.budget) return
    }
    // Manual releases have no onended notification. Revisit a pinned tail
    // after it decays even when no more samples arrive.
    if (!this.trimTimer && !this.closed && order.some(([,e])=>e.busyUntil>now)) {
      this.trimTimer=setTimeout(()=>{
        this.trimTimer=undefined
        this.trim()
      },500)
    }
  }

  private free(e: Entry) {
    e.sample?.dispose()
  }

  private response(v: number, manual: boolean) {
    const curve = manual ? Math.pow(v, 1.7 - this.touch * 1.4) : v
    return clamp(curve + [0, -.2, .17, -.07][presets.indexOf(this.preset)], .08, 1)
  }

  // An eight-second comparison only consumes the PCM up to each key's
  // release (including any in-progress sustain at the seek position).
  // Reserve those frames independently of the scrolling live LRU.
  async prepareCapture(signal:AbortSignal,notes:Note[],from:number,until:number) {
    const required=new Map<string,number>()
    for(const n of notes) {
      if(n.startTimeSeconds>=until) break
      if(endOf(n)<=from) continue
      const m=clamp(n.pitchMidi,21,108),root=rootOf(m)
      const v=this.response(n.amplitude,false)
      const key=root+'-'+layerOf(v)
      const length=(Math.min(until,endOf(n)+.88)-n.startTimeSeconds)*2**((m-root)/12)
      required.set(key,Math.max(length,required.get(key)??0))
    }
    const entries=new Map<string,Entry>()
    const borrowed=new Set<Entry>()
    // Repeated comparisons can share the normal bank. Protect borrowed
    // entries from eviction until the cancellation envelope has ended.
    for(const key of required.keys()){
      const entry=this.cache.get(key)
      if(!entry) continue
      entries.set(key,entry)
      borrowed.add(entry)
      this.pinned.set(entry,1+(this.pinned.get(entry)??0))
    }
    const jobs=[...required].filter(([key])=>!entries.has(key))
    let cursor=0,bytes=0
    const load=async()=>{
      while(cursor<jobs.length && !signal.aborted && !this.closed){
        const [key,length]=jobs[cursor++]
        const cost=length*this.context.sampleRate*8
        if(bytes+cost>this.budget*.85) continue
        bytes+=cost
        const entry=await this.loadEntry(key,signal,length).catch(()=>undefined)
        if(entry) entries.set(key,entry)
      }
    }
    await Promise.all(Array.from({length:this.small?2:4},load))
    const release=()=>{
      if(this.excerpt===entries) this.excerpt=new Map()
      // Let the 8 ms cancellation envelope complete before unpinning layers.
      setTimeout(()=>{
        for(const e of entries.values()){
          if(!borrowed.has(e)) this.free(e)
          else {
            const count=(this.pinned.get(e)??1)-1
            if(count) this.pinned.set(e,count)
            else this.pinned.delete(e)
          }
        }
        entries.clear()
        if(!this.closed) this.trim()
      },60)
    }
    if(signal.aborted || this.closed) {
      release()
      throw new DOMException('Cancelled','AbortError')
    }
    this.excerpt=entries
    return release
  }

  resetPhrase() {
    this.score=undefined
    this.phrase.length=0
    this.requested.clear()
    this.upcoming.clear()
  }

  // Warm upcoming notes without waiting for the slower AI worker or a full bank.
  prefetch(m: number, velocity: number, score?:readonly Note[],next=0) {
    this.score=score
    this.next=next
    const root = rootOf(m)
    const v=this.response(velocity,false)
    const key = root + '-' + layerOf(v)
    // Bound the queue even when piano output is disabled or in Wait mode.
    if(this.phrase.length===96) this.phrase.shift()
    this.phrase.push(key)
    this.requested.delete(key)
    this.requested.add(key)
    if (this.requested.size > 12) this.requested.delete(this.requested.values().next().value!)
    this.want(key,'phrase')
    if(!this.small) {
      const blend=blendAt(v)
      if(blend>=0) this.want(root+'-'+dynamics[blend+Number(v<thresholds[blend])])
    }
    this.want('up-' + root)
    if (root <= 87) this.want('ring-' + root)
  }

  // Scheduled voices have their own source and envelope so a seek can
  // cancel future starts without touching the player's live sampler.
  private queue(e:Entry | undefined, pitch:number, when:number, volume:number, offset=0) {
    const ctx = this.context, gain = ctx.createGain()
    const source = e ? ctx.createBufferSource() : ctx.createOscillator()
    const rate = e ? 2 ** ((pitch-e.root)/12) : 1
    when=advanceAttack(when,this.clock(),this.graphDelay,offset===0 ? e?.hammer??0 : 0,rate)
    const skip=e ? e.skip/e.pcm.sampleRate : 0
    const life = e ? (e.pcm.duration-skip)/rate-offset : 2.5
    if (life<=0) { gain.disconnect(); source.disconnect(); return }
    // Native hold preserves the current point on the attack, including
    // cancellation during a seek ramp. Keep the independent gate for
    // compatibility contexts and oscillator decay.
    const level = gain.gain
    const gate=e && typeof level.cancelAndHoldAtTime==='function' ? gain : ctx.createGain()
    source.connect(gain)
    if(gate!==gain)gain.connect(gate)
    gate.connect((e?.pan ?? this.aux).input)
    level.setValueAtTime(0,when)
    level.linearRampToValueAtTime(volume,when+(offset > .01 ? .008 : .001))
    const item = {
      entry:e,
      end:when+life,
      stop:(at:number,tail:number) => {
        if (item.end <= at) return
        item.end = Math.min(item.end,at+tail)
        const release=gate.gain
        if(gate===gain && at>when)release.cancelAndHoldAtTime(at)
        else release.cancelScheduledValues(at)
        if (at<=when) release.setValueAtTime(0,at)
        else release.setTargetAtTime(0,at,Math.max(.001,tail/6))
        source.stop(item.end)
      }
    }
    this.scheduled.add(item)
    source.onended = () => {
      this.scheduled.delete(item)
      source.disconnect()
      gain.disconnect()
      if(gate!==gain)gate.disconnect()
      if (!this.closed) this.trim()
    }
    if ('buffer' in source && e) {
      source.buffer = e.pcm
      source.playbackRate.value = rate
      source.start(when,skip+offset*rate)
    } else if ('frequency' in source) {
      source.frequency.value = hz(pitch)
      source.type = 'triangle'
      level.setTargetAtTime(0,when+.015,.38)
      source.start(when)
      source.stop(when+life)
    }
    return item.stop
  }

  private effect(key:string, gain:number, when:number, manual:boolean, pitch?:number) {
    const e = this.want(key)
    if (!e) return
    const target = pitch ?? e.root
    e.busyUntil = Math.max(e.busyUntil,when+(e.pcm.duration-e.skip/e.pcm.sampleRate)*2**((e.root-target)/12)+.05)
    if (manual) this.manualLayer(e).triggerAttack(hz(target),when,gain)
    else this.queue(e,target,when,gain)
  }

  attack(m:number, velocity:number, manual:boolean, when=this.clock(), index=m, channel=0, offset=0, lead=false) {
    const id = manual ? -1-m : index
    const v = this.response(velocity, manual)
    const root = rootOf(m), layer = layerOf(v)
    this.finish(id,false,when)
    const limit = this.small ? 24 : 48
    if (this.voices.size >= limit) {
      let victim: number | undefined, best = Infinity
      for (const [key,s] of this.voices) {
        if (s.manual && s.down && !manual) continue
        const rank = (s.down ? 3 : 0) + (s.manual ? 2 : 0) + (s.down && s.lead ? 1 : 0) +
          s.velocity*Math.exp(-Math.max(0,when-s.start)*.7)
        if (rank < best) { victim=key; best=rank }
      }
      if (victim === undefined || (!manual && !lead && best>=4)) return
      this.finish(victim,false,when,true)
    }
    const key=root+'-'+layer
    if(!manual){
      const played=this.phrase.indexOf(key)
      if(played>=0) this.phrase.splice(0,played+1)
      // Recheck the front of the queue if a small cache could not hold
      // the full phrase. Active and releasing sources remain protected.
      for(let i=0;i<3 && i<this.phrase.length;i++){
        const next=this.phrase[i]
        if(!this.cache.has(next)) this.want(next,'phrase')
      }
    }
    let entry = (!manual ? this.excerpt.get(key) : undefined) ?? this.want(key,'strike')
    if(!manual && !this.excerpt.size) {
      this.reserve=clamp(this.reserve+(entry ? -.012 : .36),0,2)
    }
    if (!entry) {
      this.fallbacks++
      let best = Infinity
      for (const e of this.cache.values()) {
        if (!e.layer) continue
        const d = Math.abs(e.root-m) + .65*Math.abs(dynamics.indexOf(e.layer)-dynamics.indexOf(layer))
        if (d < best) { entry=e; best=d }
      }
    }
    if(!entry) this.missingSamples++
    // A second hammer shares the strings of a pedal-held key. Let
    // the old vibration decay under it instead of stacking full voices.
    if(!manual && !offset && (this.filePedals.size || this.pedals.size)){
      for(const [key,old] of this.voices)
        if(!old.down && !old.manual && old.pitch===m && old.channel===channel)
          this.finish(key,false,when)
    }
    const tail = (.27+.19*clamp((64-m)/18,0,1)) * (this.preset === 'Cinematic Piano' ? 1.6 : 1)
    const voice:Voice = { entries:[], stops:[], pitch:m, channel, manual, lead, down:true, start:when-offset, velocity:v, tail }
    // Leave headroom for coincident accompaniment while the lead stays
    // articulated. Use scheduled times, independent of the polling interval.
    let simultaneous=0
    if(!manual && !lead) for(const voice of this.voices.values())
      if(!voice.manual && Math.abs(voice.start-when)<.045) simultaneous++
    const gain=(.12+.78*v**1.25)/Math.sqrt(1+.11*Math.max(0,simultaneous-2))
    const play = (e:Entry|undefined, amount:number) => {
      if (e) { e.last=performance.now(); voice.entries.push(e) }
      if (manual) {
        if (e) this.manualLayer(e).release=tail
        const player=e?.sample ?? this.fallback
        player.triggerAttack(hz(m),when,amount)
      } else {
        const stop=this.queue(e,m,when,amount,offset)
        if (stop) voice.stops.push(stop)
      }
    }
    const blend = blendAt(v)
    if (blend>=0 && this.voices.size<limit*.65 && this.scheduled.size<limit) {
      const layerAt=(i:number)=>{
        const name=root+'-'+dynamics[i]
        return (!manual ? this.excerpt.get(name) : undefined) ?? this.cache.get(name)
      }
      const lo=layerAt(blend),hi=layerAt(blend+1)
      if (lo && hi) {
        const mix=.5+.5*(v-thresholds[blend])/blendWidth
        const angle=mix*mix*(3-2*mix)*Math.PI*.5
        play(lo,gain*Math.cos(angle))
        play(hi,gain*Math.sin(angle))
      }
    }
    if (!voice.entries.length) play(entry,gain)
    this.voices.set(id,voice)
    this.want('up-'+root)
    if (root<=87) this.want('ring-'+root)
  }

  private depth(v:Voice) {
    return Math.max(v.manual?0:this.filePedals.get(v.channel) ?? 0, ...this.pedals.values())
  }
  release(m:number, manual:boolean, when=this.clock(), index=m, quiet=false) {
    const id = manual ? -1-m : index
    const voice = this.voices.get(id)
    if (!voice?.down) return
    voice.down = false
    if (!quiet) {
      const lift=clamp((when-voice.start)/.35,0,1)
      this.effect('up-'+rootOf(m),voice.velocity*(.032-.009*lift),when,manual)
    }
    if (this.depth(voice)<.5) this.finish(id,!quiet,when)
  }

  private finish(id:number,resonance:boolean,when:number,steal=false) {
    const v=this.voices.get(id)
    if (!v) return
    const depth=this.depth(v)
    const tail=steal ? .009 : damperTail(v.tail,v.pitch,depth,when-v.start)
    for (const e of v.entries) {
      e.busyUntil=Math.max(e.busyUntil,when+Math.max(tail,v.tail+depth*.14)+.08)
      if (v.manual) e.sample?.triggerRelease(hz(v.pitch),when+(steal?0:depth*.14))
    }
    if (v.manual && !v.entries.length) this.fallback.triggerRelease(hz(v.pitch),when)
    for (const stop of v.stops) stop(Math.max(this.clock(),when-this.graphDelay),tail)
    const root=rootOf(v.pitch)
    if (resonance && root<=87) {
      if (Math.abs(when-this.ringAt)>.025) { this.rings.clear(); this.ringAt=when }
      if (!this.rings.has(root) && this.rings.size<(this.small ? 8 : 14)) {
        this.rings.add(root)
        this.effect('ring-'+root,.11*v.velocity*Math.exp((v.start-when)*.9)/Math.sqrt(this.rings.size),
          when,v.manual,v.pitch)
      }
    }
    this.voices.delete(id)
  }

  pedal(source:string,down:boolean,depth=Number(down),when=this.clock(),quiet=false) {
    const file=source.startsWith('file:'), channel=Number(source.slice(5))
    const previous=file ? (this.filePedals.get(channel) ?? 0)>=.5 : this.sustained
    if (file) {
      if(depth>0)this.filePedals.set(channel,depth)
      else this.filePedals.delete(channel)
    }
    else if (depth>0) this.pedals.set(source,depth)
    else this.pedals.delete(source)
    const current=file?down:this.sustained
    if (!quiet && previous!==current) this.effect(current?'pedal-D':'pedal-U',.048,when,!file)
    if (!current) for (const [id,v] of this.voices) {
      if (file && (v.manual || v.channel!==channel)) continue
      if (!v.down && this.depth(v)<.5) this.finish(id,!quiet,when)
    }
  }

  silence(manual:boolean) {
    const now=this.clock()
    if (!manual) {
      this.filePedals.clear()
      for (const item of this.scheduled) item.stop(now,.008)
    }
    for (const [id,v] of this.voices) if (v.manual===manual) {
      if (manual) this.finish(id,false,now)
      else this.voices.delete(id)
    }
    this.trim()
  }

  dispose() {
    this.silence(false)
    this.silence(true)
    this.aux.dispose()
    this.closed = true
    clearTimeout(this.trimTimer)
    this.controller.abort()
    this.cache.forEach(e => this.free(e))
    this.cache.clear()
    this.score=undefined
    this.encoded.clear()
    this.encodedBytes=0
    for(const pan of this.pans.values())pan.dispose()
    this.pans.clear()
    this.cachedBytes=0
    this.fallback.dispose()
    this.room.dispose()
    this.meter.disconnect()
    this.output.dispose()
    this.limiter.dispose()
    this.ceiling.disconnect()
  }
}
