import { endOf, clamp } from './music.ts'
import type { Song, Note, PedalEvent } from './music.ts'
import type { Instrument } from './transport.ts'

type Event = { time:number, id:number, note:Note, up:boolean } | { time:number, pedal:PedalEvent }

// A comparison may start after key-up while the strings are still
// ringing. Extend only the sample reservations, never the score or the
// scheduler's own release events. CC64 changes apply after same-time keys.
export function captureKeys(song:Song,from:number,until:number){
  const intervals=new Map<number,{start:number,end:number}[]>()
  for(const {time,value,channel} of song.pedals??[]){
    if(time>=until)break
    let row=intervals.get(channel)
    if(!row)intervals.set(channel,row=[])
    const last=row.at(-1)
    if(last?.end===until){
      if(value<.5)last.end=time
    }else if(value>=.5)row.push({start:time,end:until})
  }
  const keys:Note[]=[]
  for(const n of song.notes){
    if(n.startTimeSeconds>=until)break
    let end=endOf(n)
    const row=intervals.get(n.channel??0)
    if(row){
      let lo=0,hi=row.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(row[mid].start<end)lo=mid+1
        else hi=mid
      }
      if(lo)end=Math.max(end,row[lo-1].end)
    }
    if(end>from)keys.push(end===endOf(n)?n:{...n,durationSeconds:end-n.startTimeSeconds})
  }
  return keys
}

// A separate cursor owns future audio. Neither painting nor grading dispatches
// these notes. A new run cancels even voices already queued in Web Audio.
export class Scheduler {
  constructor(warm?:(seconds:number)=>void) {
    this.warm=warm
  }
  private readonly warm?:(seconds:number)=>void
  private events: Event[] = []
  private cursor = 0
  private continuation?: ReturnType<typeof setTimeout>
  private timer?: ReturnType<typeof setInterval>
  private audio?: Instrument
  private song?: Song
  private anchor = 0
  private offset = 0
  private speed = 1
  private stop = 0
  private media?: HTMLAudioElement
  private stalled = false
  private lastPoll?: number
  private lastStall = -Infinity
  private reserveUntil = -Infinity
  private lead = .15

  get active() { return !!this.audio }
  get startPosition() { return this.offset }
  // The roll and the grader must stop with a suspended AudioContext and
  // include the same startup latency as the scheduled hammer strikes.
  get position() {
    if (!this.audio?.clock || this.media) return undefined
    return this.offset + Math.max(0,(this.audio.presentationClock?.()??this.audio.clock())-this.anchor)*this.speed
  }
  // Prepare on load. Sorting a long score in the Play gesture competes
  // with constructing the first chord and painting the first frame.
  prepare(song:Song) {
    if (song !== this.song) {
      this.song = song
      const events: Event[] = []
      song.notes.forEach((note,id)=>{
        events.push({time:note.startTimeSeconds,note,id,up:false},{time:endOf(note),note,id,up:true})
      })
      for (const pedal of song.pedals ?? []) events.push({time:pedal.time,pedal})
      this.events = events.sort((a,b)=>a.time-b.time)
    }
  }
  start(audio:Instrument, song:Song, from:number, speed:number, stop:number, media?:HTMLAudioElement, epoch?:number, heldSpeed=speed) {
    this.cancel()
    if (!audio.clock) return
    this.audio = audio
    this.media = media
    this.offset = from
    this.speed = speed
    this.stop = stop
    this.prepare(song)
    if (this.media && (this.media.paused || this.media.seeking || this.media.readyState<3)) this.stalled=true
    else this.restore(from,epoch,heldSpeed)
    this.fill()
    this.timer = setInterval(this.fill,20)
  }
  private restore(from:number,epoch?:number,heldSpeed=this.speed) {
    const audio = this.audio!
    this.cursor = 0
    const pedals = new Map<number,number>()
    const sustained = new Map<number,Note>()
    while (this.cursor < this.events.length && this.events[this.cursor].time < from) {
      const e = this.events[this.cursor++]
      if ('pedal' in e) {
        const {channel,value} = e.pedal
        pedals.set(channel,value)
        if (value < .5) for (const [id,n] of sustained)
          if ((n.channel ?? 0) === channel && endOf(n) <= e.time) sustained.delete(id)
      } else if (!e.up) {
        // A later hammer damps the old, lifted key on this channel.
        // Seeking past that strike must not revive both voices.
        const channel=e.note.channel??0
        if((pedals.get(channel)??0)>=.5)for(const [id,n] of sustained)
          if((n.channel??0)===channel && n.pitchMidi===e.note.pitchMidi && endOf(n)<=e.time)
            sustained.delete(id)
        sustained.set(e.id,e.note)
      } else if ((pedals.get(e.note.channel ?? 0) ?? 0) < .5) sustained.delete(e.id)
    }
    // Scan history before reading the clock. A long seek can otherwise
    // exhaust the attack budget before we even construct a source.
    let opening=0
    if (epoch===undefined && audio.scheduleAhead && !this.media) {
      opening=sustained.size
      for(let i=this.cursor;i<this.events.length && opening<9;i++){
        const event=this.events[i]
        if(event.time>=this.stop || event.time>from+.012*this.speed)break
        if('note' in event && !event.up)opening++
      }
    }
    // Account for hammer compensation, the graph and construction of the
    // other keys at the same instant. Keep the ordinary 12 ms lead for
    // single notes, rests, media and explicitly timed comparison captures.
    const margin=clamp((opening-1)*.0025,0,.020)
    this.anchor = epoch ?? audio.clock!() + .012 + margin
    for (const [channel,depth] of pedals) audio.pedal?.('file:'+channel,depth>=.5,depth,this.anchor,true)
    for (const [id,n] of sustained) {
      if (endOf(n) === from && (pedals.get(n.channel ?? 0) ?? 0)<.5) continue
      const pitch = clamp(n.pitchMidi,21,108)
      audio.attack(pitch,n.amplitude,false,this.anchor,id,n.channel,(from-n.startTimeSeconds)/heldSpeed,n.lead)
      if (endOf(n)<from) audio.release(pitch,false,this.anchor,id,true)
    }
  }
  private fill = () => {
    const audio = this.audio
    if (!audio?.clock) return
    const now = audio.clock()
    if (this.media && (this.media.paused || this.media.seeking || this.media.readyState<3)) {
      if (!this.stalled) audio.silence?.(false)
      this.stalled = true
      return
    }
    if (this.media) {
      const drift = this.media.currentTime - (this.offset+(now-this.anchor)*this.speed)
      if (this.stalled || Math.abs(drift) > .075) {
        if (!this.stalled) audio.silence?.(false)
        this.offset=this.media.currentTime
        this.restore(this.offset,now)
        this.stalled = false
      } else {
        // Filter small media clock quantization errors without retriggering.
        this.offset += clamp(drift*.22,-.003,.003)
      }
    }
    // Queue more of the piano part if the main thread was busy. Shrink the
    // lead by 100 ms per second once polls recover. Backing playback keeps
    // the short window so it can follow changes in the media clock.
    const range = audio.scheduleAhead
    if (range && !this.media) {
      const gap = now - (this.lastPoll ?? now)
      // Long frames often come in bursts. Hold the extra room through
      // the burst, then let it decay without rescheduling earlier events.
      // A stream of individually tolerable delays is also a warning.
      // Leave queueing time for the other keys of a simultaneous chord.
      const crowded=gap>.085 && now-this.lastStall<.8
      if(gap>.085) this.lastStall=now
      // One quiet beat between stalls does not guarantee recovery. A
      // second delay in the burst earns the full instrument budget for
      // four seconds. Never enlarge the cache or reschedule an attack.
      if(crowded)this.reserveUntil=now+4
      const decay=now-this.lastStall<.8 ? 0 : gap*.1
      const reserve=now<this.reserveUntil ? range.max : 0
      this.lead = clamp(Math.max(gap*2+.075,this.lead-decay,reserve),range.min,range.max)
      this.lastPoll = now
    }
    // A display frame may be skipped or suspended while audio continues.
    // Keep sample prefetch ahead of dispatch, including after a seek.
    this.warm?.(Math.min(this.stop,this.offset+Math.max(0,now-this.anchor)*this.speed))
    const horizon = now + this.lead
    // Constructing a large chord's source nodes in one timer can occupy
    // an entire refresh. Yield only while there is ample queued audio.
    // Dispatch urgent events, including startup and seeks, synchronously.
    const first=this.cursor
    const slice = range && !this.media ? performance.now()+3 : Infinity
    while (this.cursor < this.events.length) {
      const e = this.events[this.cursor]
      const when = this.anchor+(e.time-this.offset)/this.speed
      if (when > horizon || e.time >= this.stop) break
      if(this.cursor>first && when-now>.3 && slice!==Infinity &&
         performance.now()>=slice && when-audio.clock()>.3){
        this.continuation??=setTimeout(()=>{
          this.continuation=undefined
          this.fill()
        },0)
        break
      }
      ++this.cursor
      const at = Math.max(now,when)
      // When a poll overruns the horizon, apply the historical damping
      // state without replaying a cluster of key-up and pedal sounds.
      const quiet = now-when>.03 ? true : undefined
      if ('pedal' in e) {
        const {channel,value} = e.pedal
        audio.pedal?.('file:'+channel,value>=.5,value,at,quiet)
      } else {
        const pitch = clamp(e.note.pitchMidi,21,108)
        if (e.up) audio.release(pitch,false,at,e.id,quiet)
        else if (when+e.note.durationSeconds/this.speed>now)
          audio.attack(pitch,e.note.amplitude,false,at,e.id,e.note.channel,at-when,e.note.lead)
      }
    }
  }
  extendTo(end:number) {
    if (!this.audio || end<=this.stop) return
    this.stop=end
    this.fill()
  }
  reset() {
    this.cancel()
    this.events = []
    this.song = undefined
  }
  cancel() {
    clearTimeout(this.continuation)
    this.continuation=undefined
    clearInterval(this.timer)
    this.timer = undefined
    this.audio?.silence?.(false)
    this.audio = this.media = undefined
    this.lastPoll = undefined
    this.lastStall = -Infinity
    this.reserveUntil = -Infinity
    this.lead = .15
    this.stalled = false
  }
}
