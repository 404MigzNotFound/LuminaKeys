import { clamp, endOf, lowerBound } from './music.ts'
import type { Note, Interpretation } from './music.ts'

// A measurement travels from the vocal worker to score assembly only. Keep
// fractions of a semitone until the instrumental part is available.
export type VocalTone = Note & {
  center?:number
  spread?:number
  strength?:number
  onsetDip?:number
}

function harmony(bed:Note[]) {
  const weights=new Float64Array(12)
  for (const n of bed) {
    if(n.pitchMidi<36) continue
    weights[n.pitchMidi%12]+=Math.min(.8,n.durationSeconds)*n.amplitude
  }
  const total=weights.reduce((a,b)=>a+b,0)
  const scale=[0,2,4,5,7,9,11]
  let coverage=0, mask=0
  for(let root=0;root<12;root++){
    const pcs=scale.map(i=>(i+root)%12)
    const value=pcs.reduce((s,p)=>s+weights[p],0)
    if(value>coverage){
      coverage=value
      mask=pcs.reduce((m,p)=>m|(1<<p),0)
    }
  }
  // A chromatic piece or a single chord supplies no dependable key prior.
  if(total<1 || coverage<total*.865 || weights.filter(v=>v>.02*total).length<5) mask=0
  let cursor=0
  return (n:VocalTone)=>{
    const at=n.startTimeSeconds
    while(cursor<bed.length && bed[cursor].startTimeSeconds<at-1.25) cursor++
    const local=new Float64Array(12)
    for(let j=cursor;j<bed.length && bed[j].startTimeSeconds<at+.23;j++){
      const key=bed[j], distance=Math.abs(at-key.startTimeSeconds)
      if(key.pitchMidi<33 || endOf(key)<at-.12) continue
      const near=distance<.105 ? 1 : distance<.23 ? .68 : .38
      local[key.pitchMidi%12]+=near*(key.pitchMidi===n.pitchMidi ? 1.18 : 1)
    }
    const raw=n.pitchMidi
    const measured=n.center ?? raw
    const inScale=(p:number)=>!!(mask & (1<<(p%12)))
    const strong=(n.spread??0)<.29 && Math.abs(measured-raw)<.21 &&
      n.durationSeconds>=.14 && (n.confidence??1)>.82
    const foreign=!!mask && !inScale(raw)
    const separate=(n.onsetDip??1)<.25 && Math.abs(measured-raw)<.18
    if(!mask || strong || separate || local[raw%12]>=.6 || n.durationSeconds>.43)
      return {pitch:raw,foreign,weak:foreign && !strong && !separate && local[raw%12]<.6}
    let pitch=raw,best=0
    for(const p of [raw-1,raw+1]){
      if(!inScale(p)) continue
      const towards=(p-raw)*(measured-raw)
      // Let a strong local doubling resolve ambiguous syllables such as a
      // scoop ending just below a chord tone. Never hard-quantize to a key.
      const support=Math.min(1,local[p%12])
      const preference=foreign ? .37 : 0
      const score=towards+preference+.49*support
      if(score>best && score>.69 && (towards>.15 || (foreign && support>.65))) {
        pitch=p
        best=score
      }
    }
    return {pitch,foreign,weak:foreign && pitch===raw}
  }
}

type Key = VocalTone & { weak:boolean, foreign:boolean }
const extend=(a:Note,b:Note)=>{a.durationSeconds=Math.max(endOf(a),endOf(b))-a.startTimeSeconds}
const gap=(a:Note,b:Note)=>b.startTimeSeconds-endOf(a)

// A separator can leave part of the tune entirely in the accompaniment.
// Reuse an EXISTING attack only when another performance of the phrase
// sings that exact key. Match timing on both sides, without beat snapping.
function restoreDoublings(line:Key[],bed:Note[]) {
  if(line.length<11 || !bed.length) return line
  const byPitch=new Map<number,number[]>()
  for(let i=2;i+2<line.length;i++){
    const p=line[i].pitchMidi
    if(!byPitch.has(p)) byPitch.set(p,[])
    byPitch.get(p)!.push(i)
  }
  const out:Key[]=[]
  for(let i=0;i<line.length;i++){
    const left=line[i],right=line[i+1]
    out.push(left)
    if(i<2 || i+3>=line.length) continue
    const span=right.startTimeSeconds-left.startTimeSeconds
    if(span<.32 || span>1.18) continue
    let match:Note|undefined, error=.085
    const start=left.startTimeSeconds+.135
    for(let j=lowerBound(bed,start);j<bed.length && bed[j].startTimeSeconds<right.startTimeSeconds-.105;j++){
      const n=bed[j]
      if(n.pitchMidi===left.pitchMidi || n.pitchMidi===right.pitchMidi ||
         n.durationSeconds<.095 || (n.confidence??0)<.32 ||
         Math.max(Math.abs(n.pitchMidi-left.pitchMidi),Math.abs(n.pitchMidi-right.pitchMidi))>7) continue
      for(const k of byPitch.get(n.pitchMidi)??[]){
        const ref=line[k]
        if(Math.abs(k-i)<5 || ref.durationSeconds<.115 || ref.weak) continue
        if(line[k-1].pitchMidi!==left.pitchMidi || line[k+1].pitchMidi!==right.pitchMidi) continue
        const ratio=span/(line[k+1].startTimeSeconds-line[k-1].startTimeSeconds)
        if(ratio<.85 || ratio>1.17) continue
        const predict=(at:number)=>left.startTimeSeconds+(at-line[k-1].startTimeSeconds)*ratio
        const miss=Math.abs(predict(ref.startTimeSeconds)-n.startTimeSeconds)
        if(miss>=error) continue
        let anchors=0
        for(const d of [-3,-2,2,3]){
          const a=line[k+d],b=line[i+d+(d<0?1:0)]
          if(a && b && a.pitchMidi===b.pitchMidi &&
             Math.abs(predict(a.startTimeSeconds)-b.startTimeSeconds)<.115) anchors++
        }
        if(anchors<2) continue
        error=miss
        match=n
      }
    }
    if(!match) continue
    const at=match.startTimeSeconds
    if(endOf(left)>at) left.durationSeconds=at-left.startTimeSeconds
    out.push({...match,weak:false,foreign:false,amplitude:clamp(match.amplitude,.69,.8),
      durationSeconds:Math.min(match.durationSeconds,right.startTimeSeconds-at)})
  }
  return out
}

// Resolve octave aliases after attaching slides and filling short consonant
// gaps. Those edits can change both the effective gap and the next pitch.
function settleOctaves(tones:Key[]) {
  const result:Key[]=[]
  for(let i=0;i<tones.length;i++){
    const n=tones[i],prev=result.at(-1),next=tones[i+1]
    const moving=(n.spread??0)>.44 || (n.strength??1)<.19 || n.weak
    if(prev && Math.abs(prev.pitchMidi-n.pitchMidi)===12 && gap(prev,n)<.075 &&
       (prev.durationSeconds<.24 || n.durationSeconds<.18) && (moving || prev.weak ||
         (prev.strength??1)<.4 || (n.onsetDip??1)>.45 ||
         (n.startTimeSeconds-prev.startTimeSeconds<.285 && (n.confidence??1)<.83 && (prev.confidence??1)<.87))) {
      // Minimize voice-leading distance on both sides of a short octave
      // flip. The following note alone can favor the wrong register.
      const prior=result.at(-2)
      const distance=(p:number)=>(next && gap(n,next)<.45 ? Math.abs(next.pitchMidi-p) : 0)+
        (prior && gap(prior,prev)<.45 ? Math.abs(prior.pitchMidi-p) : 0)
      const delta=distance(n.pitchMidi)-distance(prev.pitchMidi)
      if(delta<0 || (delta===0 && prev.durationSeconds<n.durationSeconds)) prev.pitchMidi=n.pitchMidi
      extend(prev,n)
      continue
    }
    result.push(n)
  }
  return result
}

// Convert continuous vocal gestures into separate piano attacks. Keep
// supported quick changes and detached notes, even on adjacent keys.
export function pianoLine(bed:Note[],tracked:VocalTone[],mode:Interpretation='Natural'):Note[] {
  if(mode==='Simplified') {
    const natural=pianoLine(bed,tracked,'Natural')
    const out:Note[]=[]
    const onset=new Map(tracked.map(n=>[n.startTimeSeconds,n.onsetDip??0]))
    for(const [i,n] of natural.entries()) {
      const prev=out.at(-1),next=natural[i+1]
      // Remove only connected, fast neighbor tones. Do not bridge rests
      // or remove detached syllables, independent repeats or chromatic runs.
      if(prev && next && n.durationSeconds<.225 && gap(prev,n)<.05 && gap(n,next)<.05 &&
        (onset.get(n.startTimeSeconds)??0)>.42 && (onset.get(next.startTimeSeconds)??0)>.42 &&
        prev.pitchMidi===next.pitchMidi && Math.abs(n.pitchMidi-prev.pitchMidi)<=2 &&
        n.durationSeconds<Math.max(prev.durationSeconds,next.durationSeconds)*.75) {
        extend(prev,next)
        continue
      }
      if(prev && n.startTimeSeconds<endOf(prev)-.001 && prev.pitchMidi===n.pitchMidi) continue
      if(prev && next && n.durationSeconds<.18 && gap(prev,n)<.035 && gap(n,next)<.035 &&
        prev.pitchMidi===next.pitchMidi && Math.abs(n.pitchMidi-prev.pitchMidi)===1 &&
        (n.confidence??1)<.9 && n.amplitude<prev.amplitude*.91) extend(prev,n)
      else out.push(n)
    }
    return out
  }
  if(!tracked.some(n=>n.center!==undefined)) return tracked.map(n=>({...n}))
  const choose=harmony(bed)
  const tones:Key[]=tracked.map(n=>{
    const {pitch,weak,foreign}=choose(n)
    if(mode==='Faithful') return {...n,weak:false,foreign:false}
    return {...n,pitchMidi:pitch,weak,foreign}
  })
  const result:Key[]=[]
  for(let i=0;i<tones.length;i++) {
    const n=tones[i], prev=result.at(-1), next=tones[i+1]
    const close=prev && gap(prev,n)<.052
    const ahead=next && gap(n,next)<.052
    const entered=close && (n.onsetDip??1)>.34
    const linked=ahead && (next.onsetDip??1)>.34
    const brief=n.durationSeconds<.135
    const moving=(n.spread??0)>.44 || (n.strength??1)<.19 || n.weak
    const before=prev ? n.pitchMidi-prev.pitchMidi : 0
    const after=next ? next.pitchMidi-n.pitchMidi : 0
    if(mode==='Faithful' && (n.confidence??1)>.8 && (n.strength??1)>.2 &&
      (n.spread??0)<.45 && (before!==0 || !entered)) {
      result.push(n)
      continue
    }
    // A short unstable upper partial can break through a doubled chorus.
    // A wide leap alone is never enough to reject an articulated high note.
    if(mode==='Natural' && prev && next && gap(prev,n)<.36 && gap(n,next)<.36 &&
       before>=12 && after<=-12 && Math.abs(before+after)<=5 && n.durationSeconds<.24 &&
       (n.spread??0)>.55 && (n.onsetDip??0)>.6 && (n.confidence??1)<.81) continue
    // A short, unsupported chromatic detour in a sustained vowel is
    // usually pitch drift. Never erase a separately articulated key.
    if(mode==='Natural' && prev && next && entered && linked &&
       n.durationSeconds<.22 && before===-after && Math.abs(before)===1 &&
       (n.onsetDip??0)>.58 && (next.onsetDip??0)>.58 &&
       ((n.spread??0)>.34 || Math.abs((n.center??n.pitchMidi)-n.pitchMidi)>.24) &&
       prev.durationSeconds+next.durationSeconds>.34) {
      extend(prev,n)
      continue
    }
    if(prev && next && entered && linked && n.foreign && n.durationSeconds<.21 &&
       next.pitchMidi===prev.pitchMidi && Math.abs(tracked[i].pitchMidi-prev.pitchMidi)===1 &&
       (n.weak || n.pitchMidi!==tracked[i].pitchMidi || (n.strength??1)<.35)){
      extend(prev,n)
      continue
    }
    // A low, short period estimate between two close pitches is often
    // a subharmonic during a consonant. Keep detached, clean leaps.
    if(prev && next && close && ahead && n.durationSeconds<.145 &&
       Math.abs(before)>=5 && Math.abs(after)>=5 && Math.abs(before+after)<=3 &&
       ((n.confidence??1)<.9 || moving) && (entered || linked)){
      extend(prev,n)
      continue
    }
    if(prev && entered && before===0) {
      extend(prev,n)
      continue
    }
    // Slides up to a stable note often start on two very short steps.
    // Retain the first audible attack, without three fast hammers.
    const articulated=(n.onsetDip??1)<.22 && (n.confidence??0)>.8 &&
      Math.abs((n.center??n.pitchMidi)-n.pitchMidi)<.2 && (n.spread??1)<.27
    if(!articulated && next && linked && brief && (moving || n.durationSeconds<.095) &&
       (Math.abs(after)<=3 || (n.durationSeconds<.105 && Math.abs(after)>=5)) &&
       (next.durationSeconds>=n.durationSeconds || next.durationSeconds>=.1)) {
      if(prev && entered && Math.abs(before)<=1) extend(prev,n)
      else {
        const until=endOf(next)
        next.startTimeSeconds=n.startTimeSeconds
        next.durationSeconds=until-next.startTimeSeconds
      }
      continue
    }
    // A repeated chromatic turn can be as fast as vibrato. Compare
    // measured pitch centers before discarding its middle key.
    const centered=Math.abs((n.center??n.pitchMidi)-n.pitchMidi)<.2 &&
      (n.spread??1)<.3 && (n.confidence??0)>.83 && (n.strength??0)>.24
    if(prev && entered && Math.abs(before)===1 && !centered &&
       ((n.durationSeconds<.165 && moving) || (linked && before===-after && n.durationSeconds<.18))) {
      extend(prev,n)
      continue
    }
    if(prev && entered && brief && moving && !linked) {
      extend(prev,n)
      continue
    }
    if(n.durationSeconds<.115 && moving && (n.strength??1)<.15 && (n.onsetDip??1)>.34 && !entered && !linked) continue
    // Avoid a staccato gap for an intermittent consonant inside a phrase.
    if(prev && gap(prev,n)>0 && gap(prev,n)<.105 && (n.onsetDip??1)>.18)
      prev.durationSeconds=Math.max(prev.durationSeconds,n.startTimeSeconds-prev.startTimeSeconds-.018)
    result.push(n)
  }
  return restoreDoublings(settleOctaves(result),bed).map(n=>{
    const {pitchMidi,startTimeSeconds,durationSeconds,confidence}=n
    const amplitude=mode==='Faithful' ? n.amplitude : clamp(n.amplitude-.065-(durationSeconds<.14 ? .05 : 0),.5,.825)
    const reason=n.reason??(confidence!==undefined && confidence<.5 ? 'Uncertain · harmonic recovery' :
      Math.abs((n.center??pitchMidi)-pitchMidi)>.5 ? 'Corrected · vocal center and harmony' : 'Accepted · vocal phrase')
    return {pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude,sourceLevel:n.strength,lead:true,hand:'Right' as const,reason}
  })
}
