import { endOf, HIGH, isBlack, LOW, pianoPitch, type Note } from './music.ts'

export type Lane = {
  start:number, end:number, registers?:number[], trimLeft:boolean, trimRight:boolean, gap?:number
}

// Assign one immutable horizontal span per sounding interval. In full-range
// mode multiple octaves can occupy one displayed key. Keep that group intact
// until its last release, even if one of the octaves leaves the viewport.
export function lanePlan(notes:Note[],fullRange:boolean){
  const keys=Array.from({length:HIGH-LOW+1},()=>[] as Lane[])
  const rows:Lane[]=[]
  for(const n of notes){
    const list=keys[pianoPitch(n.pitchMidi)-LOW]
    let span=list.at(-1)
    if(!span || span.end<=n.startTimeSeconds+1e-7){
      if(span && n.startTimeSeconds-span.end<.018)span.gap=2
      span={start:n.startTimeSeconds,end:endOf(n),trimLeft:false,trimRight:false}
      if(fullRange)span.registers=[n.pitchMidi]
      list.push(span)
    }else{
      span.end=Math.max(span.end,endOf(n))
      if(span.registers && !span.registers.includes(n.pitchMidi)){
        span.registers.push(n.pitchMidi)
        span.registers.sort((a,b)=>a-b)
      }
    }
    rows.push(span)
  }
  // Merge adjacent lanes in time order. Endpoints touching at a release
  // are independent. Both sides of each actual collision share the seam.
  for(let i=1;i<keys.length;i++){
    if(isBlack(LOW+i)===isBlack(LOW+i-1))continue
    const left=keys[i-1],right=keys[i]
    for(let j=0,k=0;j<left.length && k<right.length;){
      const a=left[j],b=right[k]
      if(a.start<b.end-1e-7 && b.start<a.end-1e-7) a.trimRight=b.trimLeft=true
      if(a.end<=b.end)j++
      if(b.end<=a.end)k++
    }
  }
  return rows
}
