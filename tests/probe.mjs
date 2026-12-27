// Separate test entry, never imported by the studio or included in dist.
import { AudioTranscriber } from '../src/audioTranscriber.ts'
import { arrange } from '../src/arrange.ts'
import { Piano } from '../src/piano.ts'
import { Transport } from '../src/transport.ts'
import { Roll } from '../src/roll.ts'
import { compare } from '../src/comparison.ts'

const detector=new AudioTranscriber()
const piano=new Piano()
const t=new Transport()
const view=new Roll(document.querySelector('canvas'))
view.resize()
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
      notes:song.notes,beat:song.beat,grid:song.grid,chords:song.chords,
      line:arrange(song,'Beginner','Both').notes}
  } finally { clearInterval(id) }
}
window.sync=async speed=>{
  await piano.unlock()
  t.load(arrange(song,'Original','Both'))
  t.connect(piano)
  t.setSpeed(speed)
  const errors=[]
  const start=piano.clock()
  t.play()
  do {
    const now=await new Promise(requestAnimationFrame)
    t.tick(now)
    view.draw(t,now)
    errors.push(Math.abs(t.time-Math.max(0,piano.clock()-start-.012)*speed)*1000)
  } while(piano.clock()-start<.7)
  t.pause()
  return {speed,frames:errors.length,maxClockMs:+Math.max(...errors).toFixed(2)}
}
window.capture=async part=>{
  const full=arrange(song,'Original','Both')
  const notes=part==='melody'?arrange(song,'Beginner','Both').notes:
    part==='bass'?full.notes.filter(n=>n.pitchMidi<48):
    part==='chords'?full.notes.filter(n=>n.pitchMidi>=48 && n.pitchMidi<65):full.notes
  for(const n of notes) piano.prefetch(n.pitchMidi,n.amplitude)
  for(let i=0;i<100 && (!piano.ready || piano.coverage<100);i++) await new Promise(r=>setTimeout(r,50))
  return compare(piano,{...full,notes},0,song.duration,new AbortController().signal)
}
