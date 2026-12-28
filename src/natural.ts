import { chordEnd, clamp, endOf, type Note } from './music.ts'
export type Density='Minimal'|'Balanced'|'Detailed'
type Parts={Melody:Note[],Bass:Note[],Chords:Note[]}

// Rolled bass octaves can land in adjacent chord groups. Treat the two
// as one bass gesture instead of clipping the first to a few milliseconds.
// Keep independent steps, detached pickups and both keys in Detailed.
function bassOctaves(bass:Note[],beat:number) {
  const recent=new Map<number,Note>()
  const doubles=new Set<Note>()
  for(const n of bass){
    const p=n.pitchMidi
    if(n.lead || p>=48)continue
    const prior=recent.get(p<36?p+12:p-12)
    recent.set(p,n)
    if(!prior || n.startTimeSeconds-prior.startTimeSeconds>Math.min(.13,beat*.24))continue
    const overlap=Math.min(endOf(n),endOf(prior))-n.startTimeSeconds
    if(overlap<.12 || overlap<Math.min(prior.durationSeconds,n.durationSeconds)*.58)continue
    const [low,high]=p<36?[n,prior]:[prior,n]
    if((low.confidence??0)>.54 && (high.confidence??1)<.84 &&
       low.durationSeconds>=high.durationSeconds*.56)doubles.add(high)
  }
  return doubles
}

// Select from supported keys only. Work on copies so changing density,
// exporting the original and returning to an edit never compounds dynamics.
export function naturalPiano(notes:Note[],parts:Parts,beat:number,density:Density) {
  const sparse=density==='Minimal',rich=density==='Detailed'
  const tune=new Set(parts.Melody),bass=new Set(parts.Bass)
  const out:Note[]=[]
  let lastBass:Note|undefined, lastTop:Note|undefined, inner:number[]=[]
  let voice=0
  const leads=notes.filter(n=>n.lead)
  const doubles=rich || !leads.length ? undefined : bassOctaves(parts.Bass,beat)
  const recent=new Map<number,Note>()
  for(let i=0;i<notes.length;){
    const j=chordEnd(notes,i),at=notes[i].startTimeSeconds
    const chord=notes.slice(i,j)
    i=j
    while(voice<leads.length && endOf(leads[voice])<at-.04) voice++
    const sung=leads[voice]?.startTimeSeconds<at+.1 ? leads[voice] : undefined
    const around=sung ?? (leads[voice]?.startTimeSeconds<at+.32 ? leads[voice] :
      voice && endOf(leads[voice-1])>at-.32 ? leads[voice-1] : undefined)
    const group=around && doubles ? chord.filter(n=>!doubles.has(n)) : chord
    if(!group.length)continue
    const outer=group.filter(n=>tune.has(n) || n.lead)
    const bottom=group.find(n=>bass.has(n) && !n.lead)
    const pitches=new Set(outer.map(n=>n.pitchMidi%12))
    const keep:Note[]=[]
    for(const n of outer) {
      const onset=n.startTimeSeconds
      const phrase=!lastTop || onset-endOf(lastTop)>beat*.72
      const copy={...n,amplitude:clamp(n.amplitude*(phrase?1.055:1.015),.18,.91)}
      if(lastTop && !phrase && n.pitchMidi!==lastTop.pitchMidi && onset-endOf(lastTop)<.04 &&
         lastTop.durationSeconds>.13 && lastTop.pitchMidi>48)
        lastTop.durationSeconds=Math.max(lastTop.durationSeconds,onset-lastTop.startTimeSeconds+.012)
      lastTop=copy
      keep.push(copy)
    }
    if(bottom) {
      const bassAt=bottom.startTimeSeconds
      const same=lastBass && bottom.pitchMidi===lastBass.pitchMidi
      const close=lastBass && bassAt-lastBass.startTimeSeconds<beat*(sparse?.66:.41)
      if(!rich && lastBass && same && close && bottom.durationSeconds<beat*.42 &&
        (bottom.confidence??1)<.59 && bassAt-endOf(lastBass)<.06) {
        lastBass.durationSeconds=Math.max(endOf(lastBass),endOf(bottom))-lastBass.startTimeSeconds
      } else {
        // A soft passing bass note can overlap a still sounding pedal
        // point. Keep its measured end instead of cutting off the foundation.
        const pickup=lastBass && bottom.durationSeconds<beat*.34 &&
          endOf(bottom)<endOf(lastBass)-.045 && bottom.amplitude<lastBass.amplitude*.8
        // A later octave can share most of the original sustain. Keep
        // both measured releases instead of chopping the lower key at
        // the upper entrance and leaving a hole after a merged repeat.
        const octave=lastBass && Math.abs(lastBass.pitchMidi-bottom.pitchMidi)===12 &&
          endOf(lastBass)-bassAt>.1 && (bassAt-lastBass.startTimeSeconds<.13 ||
            (bottom.pitchMidi>lastBass.pitchMidi && Math.min(endOf(lastBass)-bassAt,bottom.durationSeconds)>
              Math.max(lastBass.durationSeconds,bottom.durationSeconds)*.6))
        const abovePedal=lastBass && bottom.pitchMidi>=48 && bottom.pitchMidi-lastBass.pitchMidi>12 &&
          endOf(bottom)<endOf(lastBass)-.045
        // A verified low sustain can continue beneath a second moving
        // line. Keep its measured release when the upper voice leaves
        // first and there is still energy in the low band at key-up.
        const ringing=lastBass && (lastBass.decayRatio??0)>.08 && (lastBass.confidence??0)>.5 &&
          bottom.pitchMidi>=lastBass.pitchMidi+3 && endOf(bottom)<endOf(lastBass)-.075
        if(!pickup && !octave && !abovePedal && !ringing && lastBass && endOf(lastBass)>bassAt && bottom.pitchMidi!==lastBass.pitchMidi && lastBass.pitchMidi<48)
          lastBass.durationSeconds=Math.max(.025,bassAt-lastBass.startTimeSeconds-.016)
        const low={...bottom,amplitude:bottom.amplitude*(bottom.pitchMidi<38?.84:.94)}
        if(!pickup && !abovePedal && !ringing)lastBass=low
        keep.push(low)
      }
      pitches.add(bottom.pitchMidi%12)
    }
    const inside=group.filter(n=>n!==bottom && !outer.includes(n))
    const weight=(n:Note)=>{
      const step=inner.length ? Math.min(...inner.map(p=>Math.abs(p-n.pitchMidi))) : 0
      const interval=bottom ? (n.pitchMidi-bottom.pitchMidi+120)%12 : -1
      const color=[3,4,10,11].includes(interval)
      return (n.confidence??1)+n.amplitude+Math.min(.36,n.durationSeconds)+(color?.21:0)-Math.min(step,12)*.026
    }
    const limit=rich?4:sparse?(keep.length?0:1):sung?2:3
    // Keep a long inner voice under a moving singer only if the player
    // can reach the complete voicing, including previously held keys.
    const reachable=(n:Note)=>{
      const keys=keep.concat(n)
      for(const old of recent.values())if(endOf(old)>n.startTimeSeconds &&
          !keys.some(k=>k.pitchMidi===old.pitchMidi))keys.push(old)
      for(const hand of ['Left','Right']){
        const pitches=keys.filter(k=>k.hand===hand).map(k=>k.pitchMidi)
        if(pitches.length>4 || Math.max(...pitches)-Math.min(...pitches)>12)return false
      }
      return true
    }
    const chosen:number[]=[]
    const support:Note[]=[]
    for(const n of inside.sort((a,b)=>weight(b)-weight(a))) {
      const p=n.pitchMidi,confidence=n.confidence??1
      let deferred=chosen.length>=limit
      const prior=recent.get(p)
      // A brief treble double or a low octave from another instrument
      // can overpower a centered vocal line on an acoustic keyboard.
      if(!rich && around && p-around.pitchMidi>=11 &&
         (n.durationSeconds<.36 || confidence<.76 || p-around.pitchMidi>16)) continue
      if(!rich && around && p<48 && lastBass && Math.abs(p-lastBass.pitchMidi)===12 &&
         at-lastBass.startTimeSeconds<.13) continue
      if(!rich && (sung || group.length>3)) {
        // A sustained inner octave often supplies the piano's chord
        // while the bass moves on. Keep its own verified attack and end.
        const heldOctave=!sung && bottom && p===bottom.pitchMidi+12 && p>=48 &&
          n.durationSeconds>=.36 && confidence>=.5 && !sparse
        if(!heldOctave && pitches.has(p%12) && (confidence<.75 || group.length>4)) deferred=true
        if(sung && p>sung.pitchMidi+8 && (confidence<.69 || n.durationSeconds<.2)) continue
        if(sung && Math.abs(p-sung.pitchMidi)===1 && confidence<.67) continue
        if(bottom && p<48 && p-bottom.pitchMidi<5 && confidence<.66) continue
        if(prior && at-endOf(prior)<.045 && at-prior.startTimeSeconds<.2 &&
           confidence<.5 && n.durationSeconds<.15) continue
      }
      // Balance against the actual melodic level. Chord-only passages
      // keep their original contrast and isolated fills retain their attack.
      const tuneLevel=sung?.amplitude ?? outer[0]?.amplitude
      const ceiling=tuneLevel ? tuneLevel*(rich?.93:.86) : 1
      const copy={...n,amplitude:Math.min(ceiling,n.amplitude*(sung?.86:.95))}
      if(deferred){
        if(!rich && !sparse && sung && !n.lead && n.hand && confidence>=.58 &&
           n.durationSeconds>beat*1.2 && endOf(n)>endOf(sung)+beat*.35)support.push(copy)
        continue
      }
      keep.push(copy)
      chosen.push(p)
      pitches.add(p%12)
    }
    // Fill remaining reach after the original melody and voicing have
    // been secured. Never displace a more important key for a doubling.
    for(const n of support){
      if(chosen.length>=3)break
      if(!reachable(n))continue
      keep.push(n)
      chosen.push(n.pitchMidi)
    }
    if(chosen.length) inner=chosen
    for(const n of keep.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds || a.pitchMidi-b.pitchMidi)) {
      const old=recent.get(n.pitchMidi)
      if(!rich && old && !old.lead && !n.lead && n.continuationOf===old.startTimeSeconds &&
         n.startTimeSeconds-endOf(old)<.02 && n.startTimeSeconds-old.startTimeSeconds<.12){
        old.durationSeconds=Math.max(endOf(old),endOf(n))-old.startTimeSeconds
        if(lastBass===n)lastBass=old
        if(lastTop===n)lastTop=old
        continue
      }
      // A weak, short fragment can reach right up to the downbeat of a
      // strong unison syllable. Leave room for the singer's actual attack.
      if(!rich && old && !old.lead && n.lead && (n.confidence??0)>.8 &&
         (old.confidence??1)<.5 && old.amplitude<n.amplitude*.58 &&
         n.startTimeSeconds-old.startTimeSeconds<.13 && n.startTimeSeconds-endOf(old)<.018)
        old.durationSeconds=0
      if(old && endOf(old)>n.startTimeSeconds) old.durationSeconds=n.startTimeSeconds-old.startTimeSeconds
      recent.set(n.pitchMidi,n)
      out.push(n)
    }
  }
  return out.filter(n=>n.durationSeconds>0)
}
