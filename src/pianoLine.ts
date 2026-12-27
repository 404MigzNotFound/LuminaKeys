import { clamp, endOf } from './music.ts'
import type { Note } from './music.ts'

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
      return {pitch:raw,weak:foreign && !strong && !separate && local[raw%12]<.6}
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
    return {pitch,weak:foreign && pitch===raw}
  }
}

type Key = VocalTone & { weak:boolean }
const extend=(a:Note,b:Note)=>{a.durationSeconds=Math.max(endOf(a),endOf(b))-a.startTimeSeconds}
const gap=(a:Note,b:Note)=>b.startTimeSeconds-endOf(a)

// Convert continuous vocal gestures into separate piano attacks. Keep
// supported quick changes and detached notes, even on adjacent keys.
export function pianoLine(bed:Note[],tracked:VocalTone[]) {
  if(!tracked.some(n=>n.center!==undefined)) return tracked.map(n=>({...n}))
  const choose=harmony(bed)
  const tones:Key[]=tracked.map(n=>{
    const {pitch,weak}=choose(n)
    return {...n,pitchMidi:pitch,weak}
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
    if(prev && entered && before===0) {
      extend(prev,n)
      continue
    }
    // Slides up to a stable note often start on two very short steps.
    // Retain the first audible attack, without three fast hammers.
    if(next && linked && brief && (moving || n.durationSeconds<.095) &&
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
    if(prev && entered && Math.abs(before)===1 &&
       ((n.durationSeconds<.165 && moving) || (linked && before===-after && n.durationSeconds<.18))) {
      extend(prev,n)
      continue
    }
    if(prev && entered && brief && moving && !linked) {
      extend(prev,n)
      continue
    }
    if(n.durationSeconds<.115 && moving && (n.strength??1)<.15 && (n.onsetDip??1)>.34 && !entered && !linked) continue
    if(prev && Math.abs(before)===12 && gap(prev,n)<.075 &&
       (prev.durationSeconds<.24 || n.durationSeconds<.18) && (moving || prev.weak ||
         (prev.strength??1)<.4 || (n.onsetDip??1)>.45)) {
      const other=next && Math.abs(next.pitchMidi-n.pitchMidi)<Math.abs(next.pitchMidi-prev.pitchMidi)
      if(other || (!next && prev.durationSeconds<n.durationSeconds)) prev.pitchMidi=n.pitchMidi
      extend(prev,n)
      continue
    }
    // Avoid a staccato gap for an intermittent consonant inside a phrase.
    if(prev && gap(prev,n)>0 && gap(prev,n)<.105 && (n.onsetDip??1)>.18)
      prev.durationSeconds=Math.max(prev.durationSeconds,n.startTimeSeconds-prev.startTimeSeconds-.018)
    result.push(n)
  }
  return result.map(n=>{
    const {pitchMidi,startTimeSeconds,durationSeconds,confidence}=n
    const amplitude=clamp(n.amplitude-.065-(durationSeconds<.14 ? .05 : 0),.5,.825)
    return {pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude,lead:true,hand:'Right' as const}
  })
}
