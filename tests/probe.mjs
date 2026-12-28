// Separate test entry, never imported by the studio or included in dist.
import { AudioTranscriber } from '../src/audioTranscriber.ts'
import { arrange, arrangement, defaults, voices } from '../src/arrange.ts'
import { Piano } from '../src/piano.ts'
import { Transport } from '../src/transport.ts'
import { Roll } from '../src/roll.ts'
import { trimLeadIn } from '../src/trim.ts'
import { getContext } from 'tone'
import captureURL from '../src/capture.js?url&no-inline'
import { compare } from '../src/comparison.ts'

const detector=new AudioTranscriber()
const piano=new Piano()
const t=new Transport()
const view=new Roll(document.querySelector('canvas'))
view.resize()
// Locate the nearest fundamental in the sustain. Search a whole tone
// either way, then compare against peaks an octave above and below.
// A piano can be stretch-tuned, especially at the ends of the bank.
function tuning(pcm,root){
  const rate=pcm.sampleRate
  const offset=Math.round(rate*.09)
  const length=Math.min(pcm.length-offset,Math.ceil(rate*.54))
  const data=new Float64Array(length)
  const left=pcm.getChannelData(0),right=pcm.getChannelData(1)
  for(let i=0;i<length;i++)
    data[i]=(left[i+offset]+right[i+offset])*
      (.5-.5*Math.cos(2*Math.PI*i/length))
  function energy(cents,multiple=1){
    const f=multiple*440*2**((root-69+cents/100)/12)
    const c=2*Math.cos(2*Math.PI*f/rate)
    let a=0,b=0
    for(let i=0;i<data.length;i++){
      const next=data[i]+c*a-b
      b=a
      a=next
    }
    return Math.max(0,a*a+b*b-c*a*b)
  }
  let best=0,power=0
  for(let cents=-200;cents<=200;cents+=4){
    const p=energy(cents)
    if(p>power) {best=cents;power=p}
  }
  const center=best
  for(let cents=center-3;cents<=center+3;cents++){
    const p=energy(cents)
    if(p>power) {best=cents;power=p}
  }
  if(!power) throw new Error('Missing fundamental '+root)
  const partials=[2,3].map(h=>{
    let value=0,offset=0
    for(let i=-70;i<=70;i+=2){
      const q=energy(i,h)
      if(q>value) {value=q;offset=i}
    }
    return [offset,+(value/power).toFixed(4)]
  })
  return {cents:best,partials,lowerRatio:+(energy(best-1200)/power).toFixed(3),upperRatio:+(energy(best+1200)/power).toFixed(3)}
}

// Exercise the actual output graph, including the limiter and release
// envelope. Inspect the captured PCM before comparison normalization.
window.chordStress=async()=>{
  await piano.unlock()
  const ctx=getContext()
  await ctx.addAudioWorkletModule(captureURL)
  const notes=Array.from({length:61},(_,i)=>({pitchMidi:36+i,startTimeSeconds:0,durationSeconds:.34,amplitude:1}))
  const cleanup=await piano.prepareCapture(new AbortController().signal,notes,0,1)
  const start=piano.clock()+.12
  const node=ctx.createAudioWorkletNode('lumina-capture',{outputChannelCount:[1],processorOptions:{start,duration:.8}})
  const detach=piano.monitor(node)
  let timer
  try {
    const captured=new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(new Error('Missing stress capture')),5000)
      node.port.onmessage=e=>resolve(e.data)
      node.onprocessorerror=()=>reject(new Error('Stress capture failed'))
    })
    const before=piano.fallbacks
    notes.forEach((n,i)=>piano.attack(n.pitchMidi,1,false,start,i))
    notes.forEach((n,i)=>piano.release(n.pitchMidi,false,start+.34,i,true))
    const pcm=await captured
    let peak=0,clipped=0
    for(const x of pcm){
      peak=Math.max(peak,Math.abs(x))
      if(Math.abs(x)>=1) clipped++
    }
    return {peak,clipped,fallbacks:piano.fallbacks-before}
  } finally {
    clearTimeout(timer)
    piano.silence(false)
    node.port.close()
    detach()
    cleanup()
  }
}

// Decode the shipped MP3 bank with the same browser decoder as the sampler.
window.auditBank=async ()=>{
  const ctx=new OfflineAudioContext(2,1,48000)
  const rows=[]
  for(let root=36;root<=96;root+=3)for(const layer of [4,8,11,15]){
    const key=root+'-'+layer
    const start=performance.now()
    const response=await fetch('./c5-v1/'+key+'.mp3')
    if(!response.ok) throw new Error('Missing '+key)
    const pcm=await ctx.decodeAudioData(await response.arrayBuffer())
    const trim=trimLeadIn(pcm)
    const x=pcm.getChannelData(0),y=pcm.getChannelData(1)
    const count=Math.min(pcm.length,Math.ceil(pcm.sampleRate*.16))
    let peak=0,first=0
    for(let i=0;i<count;i++) peak=Math.max(peak,Math.abs(x[i]),Math.abs(y[i]))
    while(first<count && Math.max(Math.abs(x[first]),Math.abs(y[first]))<peak*.015)first++
    if(peak<.0001 || first===count || trim>first)throw new Error('Invalid attack '+key)
    const ms=n=>+(1000*n/pcm.sampleRate).toFixed(3)
    let l=0,r=0,lr=0,tail=0,last=0
    for(let i=0;i<x.length;i++) {
      l+=x[i]**2
      r+=y[i]**2
      lr+=x[i]*y[i]
      if(Math.max(Math.abs(x[i]),Math.abs(y[i]))>peak*.001) last=i
      if(i>pcm.length-pcm.sampleRate*.1) tail+=x[i]**2+y[i]**2
    }
    if(!l || !r) throw new Error('Silent channel '+key)
    rows.push({key,balanceDb:10*Math.log10(l/r),correlation:lr/Math.sqrt(l*r),
      sustainMs:ms(last-first),crestDb:20*Math.log10(peak/Math.sqrt((l+r)/(2*x.length))),
      tailPower:tail/(l+r),attack:ms(first),retained:ms(first-trim),load:Math.round(performance.now()-start),...tuning(pcm,root)})
  }
  return rows
}
let song
window.runScore=async ({name,mixed,trace})=>{
  const file=new File([await (await fetch('/fixture')).blob()],name)
  let heap=0
  const poll=()=>{heap=Math.max(heap,performance.memory?.usedJSHeapSize??0)}
  const start=performance.now()
  const id=setInterval(poll,40)
  try {
    song=await detector.transcribe(file,poll,mixed)
    poll()
    return {ms:Math.round(performance.now()-start),heapMiB:heap?+(heap/1048576).toFixed(1):null,
      ...(trace && {analysisVersion:song.analysisVersion,detected:song.detected,
        parts:voices(arrange(song,'Original','Both').notes,song.beat)}),
      audit:song.audit,notes:song.notes,beat:song.beat,grid:song.grid,chords:song.chords,
      natural:arrangement(song,'Original','Both',true,{...defaults,natural:true}).notes,
      residualLine:song.vocalLine,
      modes:Object.fromEntries(['Natural','Faithful','Simplified'].map(interpretation=>[
        interpretation,arrangement(song,'Original','Both',true,{...defaults,interpretation}).notes
      ])),
      line:arrange(song,'Beginner','Both').notes}
  } finally { clearInterval(id) }
}
window.sync=async speed=>{
  await piano.unlock()
  t.load(arrange(song,'Original','Both'))
  t.connect(piano)
  t.setSpeed(speed)
  const errors=[],presented=[]
  const start=piano.clock()
  t.play()
  do {
    const now=await new Promise(requestAnimationFrame)
    const audible=piano.presentationClock()
    t.tick(now)
    presented.push(Math.abs(t.time-Math.max(0,audible-start-.012)*speed)*1000)
    view.draw(t,now)
    errors.push(Math.abs(t.time-Math.max(0,piano.clock()-start-.012)*speed)*1000)
  } while(piano.clock()-start<.7)
  t.pause()
  const percentile=q=>+presented.slice().sort((a,b)=>a-b)[Math.ceil(q*presented.length)-1].toFixed(2)
  return {speed,frames:errors.length,medianMs:percentile(.5),p95Ms:percentile(.95),graphMs:piano.graphDelay*1000,maxPresentationMs:+Math.max(...presented).toFixed(2),maxClockMs:+Math.max(...errors).toFixed(2)}
}
window.capture=async part=>{
  const full=arrange(song,'Original','Both')
  const parts=voices(full.notes,song.beat)
  const notes=part==='full'?full.notes:parts[part[0].toUpperCase()+part.slice(1)]
  for(const n of notes) piano.prefetch(n.pitchMidi,n.amplitude)
  for(let i=0;i<100 && (!piano.ready || piano.coverage<100);i++) await new Promise(r=>setTimeout(r,50))
  return compare(piano,{...full,notes},0,song.duration,new AbortController().signal)
}

// Measure auxiliaries independently of the pitched layer survey. Discard
// each buffer after the scan so the full sample bank never has to fit in RAM.
window.auditEffects=async()=>{
  const ctx=new OfflineAudioContext(2,1,44100)
  const {files}=await (await fetch('./c5-v1/bank.json')).json()
  const result=[]
  for(const name of files.filter(f=>/^(up|pedal|ring)-/.test(f))){
    const response=await fetch('./c5-v1/'+name)
    if(!response.ok) throw Error('Missing '+name)
    const audio=await ctx.decodeAudioData(await response.arrayBuffer())
    const [a,b]=[audio.getChannelData(0),audio.getChannelData(1)]
    let l=0,r=0,cross=0,peak=0
    for(let i=0;i<a.length;i++){
      l+=a[i]*a[i];r+=b[i]*b[i];cross+=a[i]*b[i]
      peak=Math.max(peak,Math.abs(a[i]),Math.abs(b[i]))
    }
    if(!(l>0 && r>0 && peak<1)) throw Error('Invalid stereo effect '+name)
    result.push({name,peak,length:audio.duration,trim:trimLeadIn(audio),
      balanceDb:10*Math.log10(l/r),correlation:cross/Math.sqrt(l*r)})
  }
  return result
}
window.cancelAnalysis=async()=>{
  const file=new File([await (await fetch('/fixture')).blob()],'cancel.wav')
  let cancelled=false
  try {
    await detector.transcribe(file,stage=>{
      if(stage==='Loading Basic Pitch') queueMicrotask(()=>detector.cancel())
    },false)
  }catch(error){
    if(error.name!=='AbortError') throw error
    cancelled=true
  }
  if(!cancelled) throw Error('Analysis ignored cancellation')
}

// Give the real sampler enough room for twelve layers and request fifteen
// in playing order. Future chords must not evict the next three attacks.
window.cacheOrder=async()=>{
  const player=new Piano()
  try{
    const pitches=Array.from({length:15},(_,i)=>39+3*i)
    const keys=pitches.map(p=>p+'-8')
    player.budget=192*1048576
    player.resetPhrase()
    for(const p of pitches) player.prefetch(p,.52)
    for(let i=0;i<400 && !keys.every(k=>player.cache.has(k));i++) await new Promise(r=>setTimeout(r,50))
    if(keys.some(k=>!player.cache.has(k))) throw Error('Could not prime the layer order study')
    player.budget=keys.slice(0,12).reduce((total,k)=>total+player.cache.get(k).bytes,0)
    player.trim()
    const withinBudget=()=>[...player.cache.values()].reduce((n,e)=>n+e.bytes,0)<=player.budget
    const result={opening:keys.slice(0,3).filter(k=>player.cache.has(k)).length,withinBudget:withinBudget()}
    // A new phrase returns to two old keys just outside its warm window.
    // No new audio can finish decoding during this synchronous eviction.
    player.resetPhrase()
    const reprise=[8,0,1].map(i=>({pitchMidi:pitches[i],amplitude:.52}))
    player.prefetch(pitches[8],.52,reprise,1)
    player.budget=keys.slice(0,4).reduce((n,k)=>n+player.cache.get(k).bytes,0)
    player.trim()
    if(!withinBudget() || ![8,0,1].every(i=>player.cache.has(keys[i])))
      throw Error('Returning phrase was evicted before idle C5 samples')
    return result
  }finally{player.dispose()}
}

// Observe the first visible key in the real canvas and the first hammer
// downstream of the limiter. Both stamps are expressed in AudioContext
// seconds. This excludes the physical panel and speaker response.
window.contact=async speed=>{
  const ctx=getContext()
  await piano.unlock()
  await ctx.addAudioWorkletModule(captureURL)
  const note={pitchMidi:64,startTimeSeconds:.145,durationSeconds:.24,amplitude:.8}
  const single={...song,notes:[note],duration:1.4,pedals:[]}
  t.load(single)
  t.connect(piano)
  t.setSpeed(speed)
  // The preceding slow trial may finish with this same key held. Wait
  // for the worker to paint the new, paused score and release it before
  // timing a new attack. A stuck highlight remains a test failure.
  const reset=performance.now()
  view.draw(t,reset)
  do{
    await new Promise(requestAnimationFrame)
    if(performance.now()-reset>3000)throw Error('Key did not clear before '+speed)
  }while(view.activeKeys.has(note.pitchMidi))
  const release=await piano.prepareCapture(new AbortController().signal,[note],0,1)
  const duration=.92,start=piano.clock()
  const node=ctx.createAudioWorkletNode('lumina-capture',{outputChannelCount:[1],processorOptions:{start,duration}})
  const detach=piano.monitor(node)
  let timer,drawn
  try{
    const buffer=new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('Contact capture timeout')),6000)
      node.port.onmessage=e=>resolve(e.data)
      node.onprocessorerror=()=>reject(Error('Contact capture failed'))
    })
    const before=piano.fallbacks
    const epoch=piano.clock()
    t.play()
    const target=epoch+.012+note.startTimeSeconds/speed
    do{
      const now=await new Promise(requestAnimationFrame)
      t.tick(now)
      view.draw(t,now)
      if(drawn===undefined && view.activeKeys.has(note.pitchMidi)) drawn=piano.presentationClock()
    }while(piano.clock()-start<duration)
    const pcm=await buffer
    let peak=0
    for(const v of pcm) peak=Math.max(peak,Math.abs(v))
    const first=Math.max(0,Math.round((target-start-.055)*ctx.sampleRate))
    const attack=pcm.findIndex((v,i)=>i>=first && Math.abs(v)>peak*.025)
    if(attack<0 || peak<.001 || drawn===undefined)throw Error('Missing rendered contact at '+speed)
    const at=start+attack/ctx.sampleRate
    return {speed,attackMs:+((at-target)*1000).toFixed(2),contactMs:+((drawn-at)*1000).toFixed(2),
      peak,fallbacks:piano.fallbacks-before}
  }finally{
    clearTimeout(timer)
    t.pause()
    detach()
    node.port.close()
    release()
  }
}

// A known residual probes the full worker, including the actual packaged
// model. The melody and pitch labels exist before the signal is generated.
window.vocalStudy=async()=>{
  const pitches=[54,57,59,60,61,67,65,69,72,76,77,74,64,58,62,71,68,63,61,57]
  const hz=p=>440*2**((p-69)/12)
  const x=Float32Array.from({length:Math.round(pitches.length*.42*22050)},(_,j)=>{
    const time=j/22050,i=Math.floor(time/.42),s=time-.42*i
    if(s>=.38)return 0
    const a=2*Math.PI*hz(pitches[i])*s
    return .18*Math.min(1,s/.018,(.38-s)/.024)*(
      Math.sin(a)+.73*Math.sin(2*a)+.24*Math.sin(3*a)+.54*Math.sin(2*Math.PI*hz(pitches[i]-5)*time))
  })
  const measure=async model=>{
    const worker=new Worker(new URL('../src/lead.worker.ts',import.meta.url),{type:'module'})
    try{
      const notes=await new Promise((resolve,reject)=>{
        worker.onmessage=e=>resolve(e.data)
        worker.onerror=()=>reject(Error('Vocal worker failed'))
        worker.postMessage({x,model})
      })
      return pitches.filter((p,i)=>notes.some(n=>n.pitchMidi===p &&
        n.startTimeSeconds<=i*.42+.19 && n.startTimeSeconds+n.durationSeconds>i*.42+.19)).length
    }finally{worker.terminate()}
  }
  return {total:pitches.length,tracker:await measure(),checked:await measure(new URL('voice-tiny.bin',document.baseURI).href)}
}

// Exercise the real audio scheduler over an entire analyzed score, without
// the frame probe or a large array of per-refresh measurements.
window.playThrough=async()=>{
  await piano.unlock()
  t.connect(piano)
  t.load(arrangement(song,'Original','Both',true,{...defaults,natural:true}))
  const start=piano.clock(),began=performance.now()
  const missing=piano.missingSamples
  let last=0,backwards=0,peak=0
  const checkpoints=[]
  t.play()
  try{
    while(t.playing){
      await new Promise(r=>setTimeout(r,100))
      const now=performance.now()
      t.tick(now)
      if(t.time<last)backwards++
      last=t.time
      peak=Math.max(peak,performance.memory?.usedJSHeapSize??0)
      if(last>=30*(checkpoints.length+1))checkpoints.push({
        position:last,elapsed:piano.clock()-start,heapMiB:(performance.memory?.usedJSHeapSize??0)/1048576,
        cachedMiB:piano.cachedBytes/1048576,voices:piano.scheduled.size
      })
      if(now-began>(song.duration*1.2+15)*1000)throw Error('Playback stalled')
    }
    return {last,elapsed:piano.clock()-start,wallSeconds:(performance.now()-began)/1000,
      pending:piano.pending.size,queued:piano.queued.size+piano.upcoming.size,
      peakHeapMiB:peak/1048576,backwards,
      missing:piano.missingSamples-missing,checkpoints}
  } finally {t.pause()}
}

// Let cancellation fades and actual source ended callbacks drain before
// measuring retention. Do not force garbage collection.
window.drained=async()=>{
  const start=performance.now()
  while(piano.scheduled.size && performance.now()-start<5000)
    await new Promise(r=>setTimeout(r,50))
  return {scheduled:piano.scheduled.size,active:piano.voices.size,cachedMiB:piano.cachedBytes/1048576}
}
