import { probe } from './continuity.ts'
import { clamp, endOf, lowerBound, type Note } from './music.ts'

const tau=2*Math.PI
const wrap=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle))

// A monophonic tracker can miss a second singer and the separator can
// remove both from the piano input. Search the original mix for a separate
// pair of partials. A sustained chord or a single moving peak is insufficient.
function partner(mix:Int16Array,lead:Note,pitch:number) {
  const t=lead.startTimeSeconds
  const f=440*2**((pitch-69)/12)
  const fundamental=probe(mix,f,.066)
  const upper=probe(mix,2*f,.047)
  const body=fundamental(t+.092)
  if(body.share<.009 || fundamental(t-.041).amp>body.amp*.48)return
  const second=upper(t+.092)
  if(second.share<.003 || upper(t-.041).amp>second.amp*.5)return

  // Both partials must bend together around the same key. Estimate
  // detuning by phase difference, not the strongest neighboring bin.
  const hop=.019
  let a=fundamental(t+.076),b=upper(t+.076)
  let low=0,high=0,error=0,offset=0
  for(let i=1;i<=9;i++){
    const time=t+.076+i*hop
    const u=fundamental(time),v=upper(time)
    if(u.share<.004 || v.share<.001 || v.amp<u.amp*.24 || v.amp>u.amp*1.7)return
    const drift=wrap(u.phase-a.phase)
    const detune=drift/(tau*f*hop)
    if(Math.abs(detune)>.036)return
    offset+=detune
    low=Math.min(low,detune)
    high=Math.max(high,detune)
    error+=Math.abs(wrap(v.phase-b.phase-2*drift))
    a=u
    b=v
  }
  if(low>-.006 || high<.006 || Math.abs(offset/9)>.01 || error/9>.48)return

  // Locate the backing entrance and release independently of the lead.
  // Both partials must rise from a quiet interval and release together.
  let start=t+.066
  while(start>t-.066 && fundamental(start).amp>body.amp*.36)start-=.006
  if(start<=t-.066 || upper(start-.015).amp>second.amp*.38)return
  let end=t+.25
  const limit=Math.min(endOf(lead)+.16,mix.length/11025)
  while(end<limit && fundamental(end).amp>body.amp*.32 && upper(end).amp>second.amp*.18)end+=.012
  if(end>=limit || fundamental(end+.022).amp>body.amp*.32 || upper(end+.022).amp>second.amp*.28)return
  return {pitchMidi:pitch,startTimeSeconds:Math.max(0,start+.006),durationSeconds:end-start-.012,
    amplitude:clamp(lead.amplitude*Math.sqrt(body.share),.12,.5),confidence:.64,
    reason:'Recovered · independent vocal harmony'}
}

export function backingVoices(bed:Note[],guide:Note[],mix:Int16Array){
  // Include sustained keys even if they began in a previous analysis
  // window. Recovered partners end no later than the guide plus 160 ms.
  let lookback=0
  for(const notes of [bed,guide])for(const n of notes)
    lookback=Math.max(lookback,n.durationSeconds+.33)
  const added:Note[]=[]
  for(const lead of guide){
    const t=lead.startTimeSeconds
    if(lead.durationSeconds<.25 || (lead.confidence??1)<.65)continue
    const occupied=(notes:Note[],pitch:number)=>{
      for(let j=lowerBound(notes,t-lookback);j<notes.length && notes[j].startTimeSeconds<=endOf(lead)+.18;j++){
        const n=notes[j]
        if(endOf(n)>t-.09 && Math.abs(n.pitchMidi-pitch)<=1)return true
      }
      return false
    }
    const candidates:Note[]=[]
    for(let p=Math.max(53,lead.pitchMidi-16);p<=Math.min(83,lead.pitchMidi+9);p++){
      const distance=Math.abs(p-lead.pitchMidi)
      if(distance<3 || distance===12 || occupied(bed,p) || occupied(guide,p) || occupied(added,p))continue
      const note=partner(mix,lead,p)
      if(note)candidates.push(note)
    }
    // Ambiguous simultaneous alternatives get no extra hammer.
    if(candidates.length===1)added.push(candidates[0])
  }
  return added
}
