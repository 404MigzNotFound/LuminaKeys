import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanup } from '../src/cleanup.ts'
import { tuningOffset, retune } from '../src/tuning.ts'
import { Scheduler } from '../src/scheduler.ts'
import { arrangement } from '../src/arrange.ts'
import { songFromNotes } from '../src/music.ts'
import { Transport } from '../src/transport.ts'

const note=(pitchMidi,startTimeSeconds,durationSeconds=.4,confidence=.9,amplitude=.6)=>
  ({pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude})
const scale=[60,62,64,65,67,69,71,72].map((p,i)=>note(p,i,.8))
const added=(...extra)=>cleanup([...scale,...extra].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds))
  .notes.filter(n=>extra.some(e=>e.pitchMidi===n.pitchMidi && Math.abs(e.startTimeSeconds-n.startTimeSeconds)<1e-9))

test('ghosts need weak evidence: blips and doubtful harmonics go, real notes stay',()=>{
  assert.equal(added(note(76,2.3,.06)).length,0)
  assert.equal(added(note(76,2.3,.071)).length,1)
  // A fifth inside the louder E at 2 s.
  assert.equal(added(note(71,2.01,.15,.4,.2)).length,0)
  assert.equal(added(note(71,2.01,.15,.9,.2)).length,1)
  assert.equal(added(note(71,2.01,.4,.4,.2)).length,1)
})

test('out-of-key notes are removed only when brief and doubtful',()=>{
  assert.equal(added(note(66,2.4,.15,.3)).length,0)
  assert.equal(added(note(66,2.4,.15,.8)).length,1)
  assert.equal(added(note(66,2.4,.5,.3)).length,1)
  assert.equal(added({...note(66,2.4,.15,.3),lead:true}).length,1)
})

test('weak fragments rejoin a held key while real repeats stay separate',()=>{
  const key=(out)=>out.notes.filter(n=>n.pitchMidi===67)
  const join=key(cleanup([note(67,0,.5),note(67,.53,.5,.4)]))
  assert.equal(join.length,1)
  assert.ok(Math.abs(join[0].durationSeconds-1.03)<1e-9)
  assert.equal(key(cleanup([note(67,0,.5),note(67,.53,.5,.9)])).length,2)
  assert.equal(key(cleanup([note(67,0,.5),note(67,.6,.5,.4)])).length,2)
})

test('a detuned recording is measured and retuned; concert pitch is left alone',()=>{
  const rate=22050
  const chord=cents=>Float32Array.from({length:rate*4},(_,i)=>
    [220,277.18,329.63,440].reduce((s,hz)=>s+.2*Math.sin(2*Math.PI*hz*2**(cents/1200)*i/rate),0))
  assert.equal(tuningOffset(chord(0),rate),0)
  assert.equal(tuningOffset(chord(12),rate),0)
  for(const cents of [35,-35]){
    const offset=tuningOffset(chord(cents),rate)
    assert.ok(Math.abs(offset*100-cents)<4,String(offset))
    assert.equal(tuningOffset(retune(chord(cents),offset),rate),0)
  }
})

function instrument(){
  const calls=[], audio={time:0,calls,clock(){return this.time},
    attack:(...a)=>calls.push(['attack',...a]),release:(...a)=>calls.push(['release',...a]),
    silence:()=>{},volume:()=>{}}
  return audio
}

test('repeated keys and dense chords keep separate releases on the audio clock',()=>{
  const notes=[note(60,0,.1),note(60,.1,.1),...Array.from({length:12},(_,i)=>note(40+i,.12,1))]
  const audio=instrument(), scheduler=new Scheduler()
  const song=songFromNotes('x','',notes,2,.5,'Audio')
  try{
    scheduler.start(audio,song,0,1,2)
    for(let t=.02;t<2;t+=.02){audio.time=t;scheduler.fill()}
    const attacks=audio.calls.filter(c=>c[0]==='attack')
    assert.equal(attacks.length,notes.length)
    attacks.forEach(a=>{
      const up=audio.calls.find(c=>c[0]==='release' && c[4]===a[5])
      assert.ok(Math.abs(up[3]-a[4]-song.notes[a[5]].durationSeconds)<1e-9)
    })
  }finally{scheduler.cancel()}
})

test('a speed change keeps position, decay age and proportional durations',()=>{
  const audio=instrument(), transport=new Transport()
  transport.load(songFromNotes('x','',[note(60,0,4),note(64,2,1)],5,.5,'Audio'))
  transport.connect(audio)
  try{
    transport.play(0)
    audio.time=1.012
    transport.tick(1012)
    const at=transport.time
    audio.calls.length=0
    transport.setSpeed(.5)
    const held=audio.calls.find(c=>c[0]==='attack' && c[5]===0)
    assert.ok(Math.abs(held[7]-at)<1e-6,'the string has rung for '+at+' s, not '+held[7])
    assert.equal(transport.time,at)
    for(let i=0;i<300;i++){audio.time+=.02;transport.scheduler.fill()}
    const down=audio.calls.find(c=>c[0]==='attack' && c[5]===1)
    const up=audio.calls.find(c=>c[0]==='release' && c[4]===1)
    assert.ok(Math.abs(up[3]-down[4]-2)<1e-9)
  }finally{transport.pause()}
})

// A held key as a sine that dips while an upper chord lands at 1 s.
const held=(level)=>Float32Array.from({length:2*22050},(_,i)=>{
  const t=i/22050
  return level(t)*Math.sin(2*Math.PI*110*t)
})
const chord=[note(57,0,.01),note(64,1.01,.5),note(45,0,.98),note(45,1.12,.6)]
  .slice(1).sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
const basses=pcm=>cleanup(chord,pcm).notes.filter(n=>n.pitchMidi===45)

test('a held bass dipped by a chord hit is rejoined, a fresh strike is not',()=>{
  assert.equal(basses(held(t=>t>.98 && t<1.08 ? .2 : .4)).length,1)
  assert.equal(basses(held(t=>t<.98 ? .25 : t<1.08 ? .05 : .6)).length,2)
})

test('brief doubtful semitone neighbors are absorbed into the longer melody note',()=>{
  const line=(...extra)=>cleanup([note(67,0,.5),...extra]).notes
  const join=line(note(68,.51,.08,.6))
  assert.equal(join.length,1)
  assert.ok(Math.abs(join[0].durationSeconds-.59)<1e-9)
  assert.equal(line(note(68,.51,.08,.9)).length,2)
  assert.equal(line(note(68,.56,.08,.6)).length,2)
})

test('the left hand ducks under a sounding right-hand note in audio scores only',()=>{
  const notes=[{...note(48,0,1,.9,.6),hand:'Left'},{...note(72,0,1,.9,.6),hand:'Right'},{...note(48,2,1,.9,.6),hand:'Left'}]
  const levels=kind=>arrangement(songFromNotes('Duck','',notes,3,.5,kind),'Original','Both',false,{part:'All'}).notes
    .filter(n=>n.pitchMidi===48).map(n=>+n.amplitude.toFixed(3))
  assert.deepEqual(levels('Audio'),[.492,.6])
  assert.deepEqual(levels('MIDI'),[.6,.6])
})
