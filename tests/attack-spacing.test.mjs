import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewAttacks} from '../src/attacks.ts'
import {compactReference} from '../src/analysis.ts'
import {Transport} from '../src/transport.ts'
import {Scheduler} from '../src/scheduler.ts'

const key=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.58)=>({
  pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude:.56
})
const rate=22050
const record=fn=>Float32Array.from({length:rate*2},(_,i)=>fn(i/rate))
const sine=(f,t)=>Math.sin(2*Math.PI*f*t)

test('a fifth partial follows its parent even when another voice masks the fundamental',()=>{
  const f=440*2**((62-69+.16)/12)
  const bed=record(t=>t>.18 && t<.78?
    .24*sine(f,t)+.053*sine(f*3,t)+.042*sine(5*f,t)+.054*sine(f+4,t):0)
  const keys=[key(62,.18,.60,.88),key(90,.19,.49)]
  const check=(x,mix=x)=>reviewAttacks(keys,x,compactReference(mix)).map(n=>n.pitchMidi)
  assert.deepEqual(check(bed),[62])
  for(const extra of [
    t=>t>.18 && t<.79?.044*sine(f*2**(28/12),t):0,
    t=>t>.32 && t<.64?.04*sine(f*5,t):0,
    t=>t>.18 && t<.98?.023*sine(f*5,t):0,
    t=>t>.18 && t<.78?.018*sine(10*f,t):0
  ]){
    const independent=bed.map((v,i)=>v+extra(i/rate))
    assert.deepEqual(check(independent),[62,90])
    assert.deepEqual(check(bed,independent),[62,90])
  }
})

test('leaving a loop between frames does not rewind and replay the previous attacks',()=>{
  const t=new Transport(),log=[]
  let now=0
  t.connect({clock:()=>now,volume(){},attack:(...a)=>log.push(a),release(){}})
  t.load({notes:[key(60,.03,.05),key(64,.11,.2),key(70,.3,.2)],duration:1})
  try{
    t.setSection([0,.29])
    t.play()
    now=.14
    t.setLoop(false)
    t.tick(performance.now())
    assert.ok(Math.abs(t.time-.128)<1e-6)
    assert.equal(log.filter(a=>!a[6] && a[0]===60).length,1)
  }finally{t.dispose()}
})

test('an unchanged speed or auto setting leaves queued and sounding keys alone',()=>{
  const t=new Transport(),log=[]
  let now=0
  t.connect({clock:()=>now,volume(){},attack:(...a)=>log.push(a),release(){}})
  t.load({notes:[key(60,0,1)],duration:2})
  try{
    t.play()
    now=.1
    t.setSpeed(1)
    t.setAuto(true)
    assert.equal(log.length,1)
  }finally{t.dispose()}
})

test('a beating bass with two continuous overtones needs a new strike to split',()=>{
  const keys=()=>[key(34,.2,.22,.78),key(34,.43,.69,.86)]
  const f=440*2**((34-69)/12)
  const bed=record(t=>t<.2?0:.28*sine(f,t)+.15*sine(2*f,t)+.07*sine(3*f,t)
    +.12*Math.exp(-((t-.43)**2)/.003)*sine(f+4,t-.03))
  const split=record(t=>t>.39 && t<.43?0:bed[Math.round(t*rate)])
  const repeat=record(t=>bed[Math.round(t*rate)]+(t<.43?0:.31*sine(f,t+.006)+.16*sine(f*2,t+.006)))
  assert.equal(reviewAttacks(keys(),bed,compactReference(bed)).length,1)
  for(const x of [split,repeat]){
    assert.equal(reviewAttacks(keys(),x,x).length,2)
    assert.equal(reviewAttacks(keys(),bed,compactReference(x)).length,2)
  }
})

test('a steady fragment of an overtone needs a separate attack or release',()=>{
  const f=440*2**((55-69)/12)
  const bed=record(t=>t<.14 || t>1.55?0:.22*sine(f,t)+.048*sine(5*f,t)+
    (t<.76?.13*sine(15*f,t):0))
  const notes=[key(55,.14,1.4,.9),key(83,.62,.42,.42)]
  assert.deepEqual(reviewAttacks(notes,bed,bed).map(n=>n.pitchMidi),[55])
  const other=record(t=>bed[Math.round(t*rate)]+(t>.61 && t<1.04?.025*sine(5*f,t+.00035):0))
  assert.equal(reviewAttacks(notes,other,other).length,2)
  assert.equal(reviewAttacks(notes,bed,compactReference(other)).length,2)
})

test('an ensemble onset split into detector fragments can still locate a delayed bass',()=>{
  const f=440*2**((38-69)/12)
  const x=record(t=>t<.49?0:.28*sine(f,t)+.18*sine(440,t))
  const early=key(38,.31,.65,.85)
  const result=reviewAttacks([early,key(69,.49,.09,.78),key(69,.58,.33,.65)],x,x)
  assert.equal(result.filter(n=>n.pitchMidi===69).length,1)
  assert.equal(result.find(n=>n.pitchMidi===38).startTimeSeconds,.49)
})

test('every speed preserves expressive attacks through chords, rests and the 30 s boundary',ctx=>{
  ctx.mock.timers.enable({apis:['setTimeout','setInterval']})
  const times=[0,.5,1,1.25,1.5,1.625,1.75,1.875,2,2.33,2.5,2.66,2.83,3,
    4.02,4.48,4.88,5.24,5.57,5.93,6.37,6.98,29.93,30.01,30.12,30.51]
  const notes=times.flatMap((t,i)=>[key(63+i%5,t,.065),
    ...(i%4===0?[key(39,t,.55),key(55,t,.45)]:[])])
  for(let i=5;i<=25;i++){
    let now=0
    const speed=i/20,log=[]
    const piano={clock:()=>now,attack:(...event)=>log.push(event),release(){},
      scheduleAhead:{min:.76,max:1.14}}
    const scheduler=new Scheduler()
    try{
      scheduler.start(piano,{notes,beat:i%2?.25:1},0,speed,31)
      while(now<31/speed){
        now+=.02
        ctx.mock.timers.tick(20)
      }
      assert.equal(log.length,notes.length)
      for(const [j,entry] of log.entries()){
        assert.equal(entry[4],j)
        assert.equal(entry[6],0)
        assert.ok(Math.abs((entry[3]-log[0][3])*speed-notes[j].startTimeSeconds)<1e-10)
      }
    }finally{scheduler.cancel()}
  }
})

test('a missed poll skips ended notes, resumes held samples in place and keeps future spacing',ctx=>{
  ctx.mock.timers.enable({apis:['setTimeout','setInterval']})
  const s=new Scheduler(),log=[]
  let time=0
  try{
    s.start({clock:()=>time,attack:(...entry)=>log.push(entry),release(){},
      scheduleAhead:{min:.76,max:1.14}},
    {notes:[key(50,.84,.1),key(52,.97,.4),key(61,1.01,.7),key(68,1.21,.2)]},0,1,2)
    time=1.13
    ctx.mock.timers.tick(20)
    assert.deepEqual(log.map(entry=>entry[0]),[52,61,68])
    assert.deepEqual(log.map(entry=>Math.round(entry[6]*1000)),[148,108,0])
    assert.ok(Math.abs(log[2][3]-1.222)<1e-6)
  }finally{s.cancel()}
})

test('a sustained low octave keeps ringing under a delayed upper key with a shared release',async()=>{
  const {naturalPiano}=await import('../src/natural.ts')
  const bass=[key(33,.25,1.6),key(45,.47,1.38)]
  const play=()=>naturalPiano(bass,{Bass:bass,Melody:[],Chords:[]},.56,'Balanced')
  assert.deepEqual(play().map(n=>n.durationSeconds),[1.6,1.38])
  bass[1].pitchMidi=40
  assert.ok(play()[0].durationSeconds<.22)
})
