import test from 'node:test'
import assert from 'node:assert/strict'
import { limitedMemory } from '../src/device.ts'
import { Transport } from '../src/transport.ts'
import { arrange, lessons } from '../src/arrange.ts'
import { songFromNotes, endOf } from '../src/music.ts'
import { encodeMidi, readMidi } from '../src/midi.ts'
import { geometry } from '../src/roll.ts'
import { detectChord } from '../src/listener.ts'
import { refine, sampleRate as rate } from '../src/transcription.ts'

const note=(pitchMidi,startTimeSeconds=0,durationSeconds=.3)=>({pitchMidi,startTimeSeconds,durationSeconds,amplitude:.7})
const score=(...ns)=>songFromNotes('Studio check','',ns,2,.5,'MIDI')
function tap(t,p,ms) {
  t.press('key',p,.75,ms)
  t.release('key')
}

test('scheduled attacks and releases survive delayed draws and are cancelled on pause',()=>{
  const t=new Transport(), calls=[]
  t.connect({ clock:()=>10, volume(){}, silence(){calls.push(['cancel'])},
    attack:(m,v,manual,when)=>calls.push(['on',m,when]), release:(m,manual,when)=>calls.push(['up',m,when]) })
  t.load(score(note(60,.02,.08),note(62,.04),note(64,.09)))
  calls.length=0
  try {
    t.play(1000)
    assert.deepEqual(calls.map(c=>c.slice(0,2)),[['on',60],['on',62],['on',64],['up',60]])
    assert.ok(Math.abs(calls[3][2]-calls[0][2]-.08)<1e-6)
    t.tick(1120)
    assert.equal(calls.length,4)
    t.pause()
    assert.equal(calls.at(-1)[0],'cancel')
    t.setWait(true)
    t.seek(0)
    calls.length=0
    t.play(1500)
    t.tick(1800)
    assert.equal(calls.length,0)
  } finally {t.dispose()}
})

test('compact practice merges octave aliases, full range keeps them independent',()=>{
  const t=new Transport()
  t.load(score(note(24),note(36)))
  t.setWait(true)
  t.play(1000)
  tap(t,36,1100)
  t.tick(1500)
  assert.deepEqual([t.coach.correct,t.coach.errors],[1,0])
  t.pause()
  t.setFullRange(true)
  t.seek(0)
  t.play(2000)
  assert.deepEqual([...t.pending],[24,36])
  tap(t,24,2200)
  tap(t,36,2250)
  assert.equal(t.coach.correct,2)
  t.dispose()
})

test('pre-hits and the gate agree, reattacks remain separate',()=>{
  for (const lead of [100,150]) {
    const t=new Transport()
    t.load(score(note(60,1),note(60,1.05)))
    t.setWait(true)
    t.play(1000)
    tap(t,60,2000-lead)
    t.tick(2000)
    assert.equal(t.pending.size,lead===100?0:1)
    if (t.pending.size) tap(t,60,2010)
    t.tick(2100)
    tap(t,60,2110)
    assert.deepEqual([t.coach.correct,t.coach.errors,t.coach.perfect],[2,0,0])
    t.dispose()
  }
})

test('late or assisted hits never accelerate the passage',()=>{
  for(const wait of [true,false]){
    const t=new Transport()
    t.load(score(note(60,.4),note(62,.8),note(64,1.2)))
    t.setWait(wait)
    t.setCoach(true)
    t.autoSpeed=true
    t.loop=true
    t.play(1000)
    for (let i=0;i<3;i++){
      const base=1000+i*(wait?2600:2000)
      for(let j=0;j<3;j++){
        const now=base+(j+1)*(wait?600:400)+(wait?0:200)
        t.tick(now)
        tap(t,60+j*2,now)
      }
      t.tick(base+(wait?2600:2000))
    }
    assert.equal(t.speed,1)
    t.dispose()
  }
})

test('MIDI round trip retains automation, source channel, meter and tempo',async()=>{
  const song=score({...note(21),channel:2},{...note(108,1.6),channel:2})
  song.meter={ppq:480,tempos:[{ticks:0,bpm:120},{ticks:1440,bpm:90}],
    signatures:[{ticks:0,timeSignature:[3,4]}]}
  song.pedals=[{time:.1,value:1,channel:2},{time:1,value:0,channel:2}]
  const copy=await readMidi(new File([encodeMidi(song)],'check.mid'))
  assert.deepEqual(copy.pedals,song.pedals)
  assert.deepEqual(copy.grid.filter(m=>m.measure).map(m=>m.time),[0,1.5])
  assert.deepEqual(copy.meter.tempos.map(m=>+m.bpm.toFixed(3)),[120,90])
  const t=new Transport(), played=[]
  t.connect({attack:p=>played.push(p),release(){},volume(){}})
  t.load(copy)
  t.play(1000)
  t.tick(2620)
  assert.deepEqual(played,[21,108])
  t.dispose()
})

test('fingers, lessons, one-line reduction, and edited audio stay playable',()=>{
  const chord=arrange(score(...[60,61,66,72].map(p=>note(p))),'Original','Both')
  const hints=chord.notes.filter(n=>n.finger).map(n=>n.hand+n.finger)
  assert.equal(hints.length,new Set(hints).size)
  const triads=arrange(lessons[4],'Original','Both')
  assert.ok(triads.notes.every((n,i)=>n.hand==='Right' && n.finger===[1,3,5][i%3]))
  const song=score(note(60,0,1),note(62,.4))
  const simple=arrange(song,'Beginner','Both')
  assert.ok(endOf(simple.notes[0])<simple.notes[1].startTimeSeconds)
  assert.equal(song.notes[0].durationSeconds,1)
  const audio={...song,kind:'Audio'}
  assert.deepEqual(arrange({...audio,kind:'Edit',originKind:'Audio'},'Beginner','Both').notes,
    arrange(audio,'Beginner','Both').notes)
})

test('phone focus gives eight white keys and detectable upper octave',()=>{
  const keys=geometry(362,8,13)
  assert.equal(keys.filter(k=>!k.black && k.x>=0 && k.x<362).length,8)
  assert.equal(keys.find(k=>k.midi===60).w,45.25)
  const db=new Float32Array(4096).fill(-110)
  db[22]=-31
  db[44]=-19
  assert.deepEqual([...detectChord(db,48000).keys()],[48,60])
})

test('percussive impulses do not pull quiet notes early and distinct bursts survive cleanup',()=>{
  const candidate=start=>({...note(69,start,.14),onset:.91,peak:.94})
  const signal=new Float32Array(rate)
  signal[Math.floor(.25*rate)]=1
  for(let i=Math.ceil(.28*rate);i<.52*rate;i++) signal[i]=.03*Math.sin(2*Math.PI*440*i/rate)
  assert.ok(Math.abs(refine([candidate(.28)],signal)[0].startTimeSeconds-.28)<.012)
  const bursts=Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate-.2
    if(t<0 || (t>=.045 && t<.06) || t>.21) return 0
    const u=t>=.06?t-.06:t
    return .8*Math.sin(2*Math.PI*440*u)*Math.exp(-23*u)
  })
  assert.equal(refine([candidate(.2),candidate(.26)],bursts).length,2)
})

test('seeking restores sustained playback at its sample offset and honors channel and loop boundaries',()=>{
  const t=new Transport(), events=[]
  const music=score({...note(60),channel:1},{...note(62),channel:2},note(65,.55))
  music.pedals=[{channel:1,time:.15,value:.8},{channel:1,time:.54,value:0}]
  t.connect({
    clock:()=>10, volume(){},
    attack:(p,v,manual,when,id,channel,offset)=>events.push(['on',p,channel,offset]),
    release:(p,manual,when,id,quiet)=>events.push(['off',p,quiet]),
    pedal:(source,down,depth,when,quiet)=>events.push(['pedal',source,depth,quiet])
  })
  t.load(music)
  t.setSection([.5,.55])
  t.setSpeed(.5)
  try {
    t.play(1000)
    assert.deepEqual(events,[
      ['pedal','file:1',.8,true],['on',60,1,1],['off',60,true],['pedal','file:1',0,undefined]
    ])
    t.setLoop(false)
    assert.equal(events.at(-1)[1],65)
  } finally {t.dispose()}
})

test('disconnect clears half-pedal inputs independently of held switches',()=>{
  const t=new Transport(), changes=[]
  t.connect({volume(){},attack(){},release(){},pedal:(source,down,depth)=>changes.push([source,depth])})
  t.pedal('midi:device',false,.4)
  assert.equal(t.sustain,false)
  t.pedal('space',true)
  t.clearHands('midi:')
  assert.deepEqual(changes.at(-1),['midi:device',0])
  assert.equal(t.sustain,true)
  t.dispose()
})

test('two complete timed takes can advance without a loop and a seek cancels the streak',()=>{
  for (const seek of [false,true]) {
    const t=new Transport()
    t.load(score(note(60,.4),note(62,.8),note(64,1.2)))
    t.setCoach(true)
    t.autoSpeed=true
    for (const base of [1000,4000]) {
      t.play(base)
      for(let i=1;i<=3;i++) tap(t,58+i*2,base+400*i)
      t.tick(base+2000)
      if (seek) t.seek(0)
    }
    assert.equal(t.speed,seek?1:1.05)
    t.dispose()
  }
})

test('Mic Wait ignores an attack side lobe but still hears a clearly wrong key',()=>{
  const db=new Float32Array(4096).fill(-110)
  db[38]=-37
  db[45]=-23
  const expected=new Set([60])
  assert.deepEqual([...detectChord(db,48000,-61,expected).keys()],[60])
  db[45]=-110
  assert.deepEqual([...detectChord(db,48000,-61,expected).keys()],[57])
})
test('constrained device profile respects reported RAM and falls back to touch and core count',()=>{
  assert.ok(limitedMemory({deviceMemory:2,hardwareConcurrency:8,maxTouchPoints:5}))
  assert.ok(limitedMemory({hardwareConcurrency:4,maxTouchPoints:5}))
  assert.equal(limitedMemory({hardwareConcurrency:4,maxTouchPoints:0}),false)
  assert.equal(limitedMemory({deviceMemory:8,hardwareConcurrency:4,maxTouchPoints:5}),false)
})

test('phone preload warms the first chord in order, extends on play and resets on seek',()=>{
  const t=new Transport(), warmed=[]
  t.load(score(note(48),note(60),note(64,.6),note(67,1.4)))
  t.connect({volume(){},attack(){},release(){},
    preloadSeconds:playing=>playing ? .9 : .4,
    prefetch:p=>warmed.push(p),resetPhrase:()=>warmed.length=0})
  assert.deepEqual(warmed,[48,60])
  t.play(1000)
  assert.deepEqual(warmed,[48,60,64])
  t.pause()
  t.seek(1.25)
  assert.deepEqual(warmed,[67])
  t.dispose()
})
test('mobile scheduling covers a long draw without crossing a loop or starting a Wait target',()=>{
  const t=new Transport(), hits=[]
  t.connect({clock:()=>10,scheduleAhead:{min:.36,max:.7},volume(){},release(){},
    attack:(pitch,velocity,manual,when)=>hits.push([pitch,+when.toFixed(3)])})
  t.load(score(note(60,.22,.05),note(62,.27,.05),note(64,.32,.05)))
  t.setSection([0,.32])
  try {
    t.play(1000)
    assert.deepEqual(hits,[[60,10.232],[62,10.282]])
    t.tick(1300)
    assert.equal(hits.length,2)
    t.setWait(true)
    t.seek(0,1400)
    t.tick(1700)
    assert.deepEqual([...t.pending],[60,62])
    assert.equal(hits.length,2)
  } finally { t.dispose() }
})
test('phone scheduler adapts to stalls within budget and clears the longer horizon on restart',ctx=>{
  ctx.mock.timers.enable({apis:['setInterval']})
  const t=new Transport(), hits=[]
  let now=10
  t.connect({clock:()=>now,scheduleAhead:{min:.36,max:.7},volume(){},release(){},
    attack:p=>hits.push(p)})
  t.load(score(note(60,.2),note(62,.82),note(64,1.12)))
  try {
    t.play(1000)
    assert.deepEqual(hits,[60])
    now=10.4
    ctx.mock.timers.tick(20)
    assert.deepEqual(hits,[60,62])
    t.seek(0,1400)
    assert.deepEqual(hits,[60,62,60])
  } finally {t.dispose()}
})
