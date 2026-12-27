// Separate test entry, never imported by the studio or included in dist.
import { AudioTranscriber } from '../src/audioTranscriber.ts'
import { arrange, voices } from '../src/arrange.ts'
import { Piano } from '../src/piano.ts'
import { Transport } from '../src/transport.ts'
import { Roll } from '../src/roll.ts'
import { trimLeadIn } from '../src/trim.ts'
import { compare } from '../src/comparison.ts'

const detector=new AudioTranscriber()
const piano=new Piano()
const t=new Transport()
const view=new Roll(document.querySelector('canvas'))
view.resize()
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
    rows.push({key,attack:ms(first),retained:ms(first-trim),load:Math.round(performance.now()-start)})
  }
  return rows
}
let song
window.runScore=async ({name,mixed})=>{
  const file=new File([await (await fetch('/fixture')).blob()],name)
  let heap=0
  const poll=()=>{heap=Math.max(heap,performance.memory?.usedJSHeapSize??0)}
  const start=performance.now()
  const id=setInterval(poll,40)
  try {
    song=await detector.transcribe(file,poll,mixed)
    poll()
    return {ms:Math.round(performance.now()-start),heapMiB:heap?+(heap/1048576).toFixed(1):null,
      audit:song.audit,notes:song.notes,beat:song.beat,grid:song.grid,chords:song.chords,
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
  return {speed,frames:errors.length,graphMs:piano.graphDelay*1000,maxPresentationMs:+Math.max(...presented).toFixed(2),maxClockMs:+Math.max(...errors).toFixed(2)}
}
window.capture=async part=>{
  const full=arrange(song,'Original','Both')
  const parts=voices(full.notes,song.beat)
  const notes=part==='full'?full.notes:parts[part[0].toUpperCase()+part.slice(1)]
  for(const n of notes) piano.prefetch(n.pitchMidi,n.amplitude)
  for(let i=0;i<100 && (!piano.ready || piano.coverage<100);i++) await new Promise(r=>setTimeout(r,50))
  return compare(piano,{...full,notes},0,song.duration,new AbortController().signal)
}
