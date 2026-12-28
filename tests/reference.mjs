// All signal and score data are generated in memory. No recording dependency.
import { encodeMidi, readMidi } from '../src/midi.ts'
import { songFromNotes, endOf } from '../src/music.ts'
import assert from 'node:assert/strict'

export function study(style='ballad', transpose=0, bpm=120, bars=3) {
  const notes=[], chords=[], beats=[], beat=60/bpm
  const swing=style==='swing', quick=style==='runs'
  const add=(role,pitch,start,length,amplitude)=>notes.push({
    role,pitchMidi:pitch+transpose,startTimeSeconds:.16+start*beat,
    durationSeconds:length*beat,amplitude,channel:['voice','bass','harmony'].indexOf(role)
  })
  for(let i=0;i<bars;i++) {
    const t=4*i, k=i%4
    const triad=[[48,52,55],[48,53,57],[50,55,59],[48,52,57]][k]
    const low=[36,41,43,45][k]
    const tune=[[72,74,76,76],[77,76,74,72],[71,72,74,71],[69,71,72,69]][k]
    chords.push({at:.16+t*beat,root:(low+transpose)%12,quality:k===3?'m':'',pcs:triad.map(p=>(p+transpose)%12)})
    for(const p of triad) add('harmony',p,t,3.86,.112)
    for(let j=0;j<4;j++) {
      beats.push(.16+(t+j)*beat)
      if(!(j%2)) add('bass',low+(swing && j ? 2 : 0),t+j,1.92,j?.175:.22)
      const split=swing && j%2 ? 2/3 : quick && j%2===0 ? .5 : 1
      add('voice',tune[j],t+j,split-.06,j===0?.26:.22)
      if(split<1) add('voice',tune[j]+1,t+j+split,1-split-.055,.19)
    }
  }
  return {...songFromNotes(style,'Generated study',notes,.35+4*bars*beat,beat,'Audio'),beats,chords}
}

export async function verifyMidi(ref) {
  const song=await readMidi(new File([encodeMidi(ref)],'fixture.mid'))
  assert.equal(song.notes.length,ref.notes.length)
  // MIDI serializes by track, so simultaneous left and right attacks
  // need not come back in their input order. Match every occurrence on
  // its exact pitch and channel in time order, including duplicates.
  const order=(a,b)=>a.channel-b.channel || a.pitchMidi-b.pitchMidi || a.startTimeSeconds-b.startTimeSeconds
  const actual=song.notes.slice().sort(order)
  for(const [i,n] of ref.notes.slice().sort(order).entries()) {
    const m=actual[i]
    assert.equal(m.pitchMidi,n.pitchMidi)
    assert.equal(m.channel,n.channel)
    assert.ok(Math.abs(n.startTimeSeconds-m.startTimeSeconds)<.002 && Math.abs(endOf(n)-endOf(m))<.002)
  }
}

export function synth(ref,rate,part,channels=1,invert=false) {
  const x=new Float32Array(Math.ceil(rate*ref.duration))
  for(const n of ref.notes) {
    if(part && part!==n.role) continue
    let phase=0
    const voice=n.role==='voice'
    for(let i=0;i<n.durationSeconds*rate;i++) {
      const t=i/rate
      const bend=voice && ref.title!=='runs' ?
        .32*Math.sin(2*Math.PI*5.4*t)*Math.min(1,t*7)-.85*Math.exp(-t*46) : 0
      phase+=2*Math.PI*440*2**((n.pitchMidi+bend-69)/12)/rate
      const envelope=Math.min(1,t*110,(n.durationSeconds-t)*85)*Math.exp(-t*(voice?.24:.87))
      x[Math.round(n.startTimeSeconds*rate)+i]+=n.amplitude*envelope*
        (Math.sin(phase)+(voice?.37:.21)*Math.sin(2*phase)+.12*Math.sin(3*phase))
    }
  }
  if(part) return x
  const wav=Buffer.alloc(44+x.length*channels*2)
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(channels,22)
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2*channels,28);wav.writeUInt16LE(2*channels,32)
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40)
  x.forEach((v,i)=>{
    const value=Math.round(Math.min(1,Math.max(-1,v))*32767)
    wav.writeInt16LE(value,44+i*2*channels)
    if(channels===2) wav.writeInt16LE(invert?-value:value,46+i*4)
  })
  return wav
}

const mean=values=>values.length ? values.reduce((a,b)=>a+b,0)/values.length : null
const ms=arr=>arr.length ? +(1000*mean(arr)).toFixed(2) : null
// One detection may satisfy only one reference. Sorted greedy matching per
// pitch maximizes cardinality with a common symmetric tolerance.
export function evaluate(expected,actual,tolerance=.09) {
  const byTime=(a,b)=>a.startTimeSeconds-b.startTimeSeconds
  expected=expected.slice().sort(byTime)
  actual=actual.map(n=>({...n})).sort(byTime)
  const offsetErrors=[],velocities=[],voicing={}
  const free=new Set(actual), onset=[], signed=[], times=[], duration=[], missing=[]
  const distance=(n,m)=>Math.abs(n.startTimeSeconds-m.startTimeSeconds)
  for(const n of expected) {
    const m=actual.find(m=>free.has(m) && m.pitchMidi===n.pitchMidi && distance(n,m)<=tolerance)
    if(!m) { missing.push(n); continue }
    free.delete(m)
    signed.push(m.startTimeSeconds-n.startTimeSeconds)
    times.push(n.startTimeSeconds)
    offsetErrors.push(Math.abs(endOf(n)-endOf(m)))
    if(Number.isFinite(n.amplitude+m.amplitude)) velocities.push([n.amplitude,m.amplitude])
    onset.push(distance(n,m));duration.push(Math.abs(n.durationSeconds-m.durationSeconds))
    if(n.role) (voicing[n.role]??=[]).push(m.durationSeconds-n.durationSeconds)
  }
  const hits=onset.length
  let wrong=0,octaves=0,fragments=0,repeats=0,ornaments=0
  const unused=new Set(free)
  for(const n of missing) {
    const m=[...unused].filter(m=>distance(n,m)<=tolerance).sort((a,b)=>distance(n,a)-distance(n,b))[0]
    if(!m) continue
    wrong++
    if(Math.abs(n.pitchMidi-m.pitchMidi)===12) octaves++
    unused.delete(m)
  }
  for(const m of unused) {
    const inside=expected.filter(n=>m.startTimeSeconds>n.startTimeSeconds+tolerance && m.startTimeSeconds<endOf(n))
    if(inside.some(n=>m.pitchMidi===n.pitchMidi && n.durationSeconds>=.4)) fragments++
    if(expected.some(n=>m.pitchMidi===n.pitchMidi && distance(n,m)<.23)) repeats++
    if(m.durationSeconds<.18 && inside.some(n=>Math.abs(m.pitchMidi-n.pitchMidi)===1)) ornaments++
  }
  const quantile=(arr,q)=>arr.length ? +(1000*arr.slice().sort((a,b)=>a-b)[Math.ceil(arr.length*q)-1]).toFixed(2) : null
  const t=mean(times), offset=mean(signed)
  const spread=times.reduce((s,x)=>s+(x-t)**2,0)
  const slope=spread ? times.reduce((s,x,i)=>s+(x-t)*(signed[i]-offset),0)/spread : null
  const length=expected.reduce((s,n)=>Math.max(s,endOf(n)),0)
  const thirds=[0,1,2].map(k=>ms(signed.filter((_,j)=>Math.floor(times[j]*3/length)===k)))
  const [x,y]=[0,1].map(k=>mean(velocities.map(v=>v[k])))
  let xx=0,xy=0,yy=0
  for(const [a,b] of velocities){xx+=(a-x)**2;xy+=(a-x)*(b-y);yy+=(b-y)**2}
  const dynamics=xx*yy>1e-16 ? +(xy/Math.sqrt(xx*yy)).toFixed(4) : null
  const velocityMAE=mean(velocities.map(([a,b])=>Math.abs(a-b)))
  const releases=Object.fromEntries(Object.entries(voicing).map(([role,errors])=>{
    const abs=errors.map(Math.abs)
    return [role,{count:errors.length,biasMs:ms(errors),maeMs:ms(abs),p95Ms:quantile(abs,.95),worstMs:quantile(abs,1)}]
  }))
  return {releases,offsetMs:ms(offsetErrors),velocityMAE,dynamics,falsePositive:actual.length-hits,falseNegative:missing.length,
    signedMs:ms(signed),medianMs:quantile(onset,.5),p95Ms:quantile(onset,.95),thirds,
    driftMsPerMinute:slope===null ? null : +(60000*slope).toFixed(2),
    hits,precision:hits/(actual.length||1),recall:hits/(expected.length||1),
    f1:2*hits/((actual.length+expected.length)||1),missing:missing.length,wrong,extra:unused.size,
    octaves,fragments,repeats,ornaments,onsetMs:ms(onset),durationMs:ms(duration)}
}

export function measure(ref,song,line,recognized,tolerance=.09) {
  const grid=song.grid?.map(g=>g.time) ?? ref.beats.map((_,i)=>i*song.beat)
  const correct=ref.chords.map(({pcs,at})=>{
    const live=new Set(song.notes.filter(n=>n.startTimeSeconds<=at+.17 && endOf(n)>at+.17 && n.pitchMidi<65)
      .map(n=>n.pitchMidi%12))
    return +(live.size===pcs.length && pcs.every(p=>live.has(p)))
  })
  return {
    full:evaluate(ref.notes,song.notes,tolerance),
    melody:evaluate(ref.notes.filter(n=>n.role==='voice'),line,tolerance),
    bass:evaluate(ref.notes.filter(n=>n.role==='bass'),song.notes.filter(n=>n.pitchMidi<48),tolerance),
    chordPitchSet:mean(correct), chordLabel:recognized ? mean(ref.chords.map(c=>{
      const guess=recognized.findLast(g=>g.time<=c.at+.17 && g.end>c.at+.17)
      return +(guess?.root===c.root && guess.quality===c.quality)
    })) : null,
    bpmError:Math.abs(60/ref.beat-60/song.beat),
    beatMs:grid.length ? ms(ref.beats.map(t=>Math.min(...grid.map(g=>Math.abs(t-g))))) : null
  }
}

// Weight pooled scores by actual events, never by the number of files.
// Include substitutions in both error counts. "extra" excludes them.
export function summary(rows){
  const aggregate=studies=>Object.fromEntries(['full','natural','melody','bass'].map(part=>{
    const total=key=>studies.reduce((sum,r)=>sum+r[part][key],0)
    const tp=total('hits'),fp=total('falsePositive'),fn=total('falseNegative')
    const macro=key=>studies.reduce((sum,r)=>sum+r[part][key],0)/studies.length
    const matched=key=>tp?studies.reduce((sum,r)=>sum+r[part].hits*r[part][key],0)/tp:null
    const worst=studies.reduce((a,b)=>a[part].f1<=b[part].f1?a:b)
    return [part,{hits:tp,falsePositive:fp,falseNegative:fn,octaves:total('octaves'),
      fragments:total('fragments'),repeats:total('repeats'),
      onsetMs:matched('onsetMs'),durationMs:matched('durationMs'),offsetMs:matched('offsetMs'),
      pooled:{precision:tp/(tp+fp||1),recall:tp/(tp+fn||1),f1:2*tp/(2*tp+fp+fn||1)},
      macro:{precision:macro('precision'),recall:macro('recall'),f1:macro('f1')},
      worst:{style:worst.style,f1:worst[part].f1}}]
  }))
  const average=(group,key)=>mean(group.map(r=>r[key]).filter(Number.isFinite))
  const summarize=group=>({
    meanBeatMs:average(group,'beatMs'),meanBpmError:average(group,'bpmError'),
    ms:group.reduce((sum,r)=>sum+r.ms,0),
    peakSampledHeapMiB:Math.max(...group.map(r=>r.heapMiB??0))||null,
    chordAccuracy:group.reduce((sum,r)=>sum+r.chordLabel*r.chordCount,0)/group.reduce((sum,r)=>sum+r.chordCount,0),
    ms90:aggregate(group),ms50:aggregate(group.map(r=>({...r.strict,style:r.style})))
  })
  return {all:summarize(rows),byGenre:Object.fromEntries([...new Set(rows.map(r=>r.genre))]
    .map(genre=>[genre,summarize(rows.filter(r=>r.genre===genre))]))}
}
