import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewAttacks} from '../src/attacks.ts'
import {compactReference,verify} from '../src/analysis.ts'
import {Transport} from '../src/transport.ts'
import {Scheduler} from '../src/scheduler.ts'
import {naturalPiano} from '../src/natural.ts'

const key=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.8)=>({
  pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude:.6
})
const sr=22050
const record=fn=>Float32Array.from({length:sr*2},(_,i)=>fn(i/sr))
const hz=p=>440*2**((p-69)/12)
const sin=(f,t)=>Math.sin(2*Math.PI*f*t)
const keys=(notes,x,original=x)=>reviewAttacks(structuredClone(notes),x,original===x?x:compactReference(original)).map(k=>k.pitchMidi)

test('a sustained higher key can mask the octave check without giving the bass another hammer',()=>{
  const f=hz(36)
  const notes=[key(60,.08,1.65),key(36,.32,1.03),key(48,.33,.55,.71)]
  const bed=record(t=>.11*sin(4*f,t)+(t>.32 && t<1.35?
    .21*sin(f,t)+.066*sin(2*f,t)+.036*sin(3*f,t):0))
  assert.deepEqual(keys(notes,bed),[60,36])
  assert.deepEqual(keys(notes,bed,bed.slice()),[60,36])
  for(const part of [t=>.027*sin(2*f,t+.003),t=>.027*sin(6*f,t),t=>.05*sin(2.036*f,t)]){
    const voice=record(t=>bed[Math.round(t*sr)]+(t>.4 && t<.87?part(t):0))
    assert.deepEqual(keys(notes,voice),[60,36,48])
    assert.deepEqual(keys(notes,bed,voice),[60,36,48])
  }
})

test('a practice loop heard without input never changes the chosen playback rate',()=>{
  const t=new Transport()
  try{
    t.load({notes:[key(60,.1,.13),key(64,.3,.12),key(67,.52,.14)],duration:.9})
    t.setSpeed(1.1)
    t.adaptive=true
    t.setCoach(true)
    t.setLoop(true)
    t.play(1000)
    for(let i=1;i<=4;i++){
      t.tick(1000+i*950)
      assert.equal(t.speed,1.1)
    }
  }finally{t.dispose()}
})

test('entering wait mode after a delayed frame takes the audible position once',()=>{
  const t=new Transport()
  let time=0
  try{
    t.connect({clock:()=>time,volume(){},attack(){},release(){}})
    t.load({notes:[key(62,.18,.07),key(63,.54,.12)],duration:.8})
    t.play()
    time=.35
    t.setWait(true)
    assert.ok(Math.abs(t.time-.338)<1e-6)
    assert.equal(t.nextTarget.pitchMidi,63)
  }finally{t.dispose()}
})

test('overdue pedal changes and releases restore state without a burst of effects',ctx=>{
  ctx.mock.timers.enable({apis:['setInterval','setTimeout']})
  let now=0
  const s=new Scheduler(),log=[]
  try{
    s.start({clock:()=>now,attack:(p,v,m,at)=>log.push(['on',p,at]),
      release:(p,m,at,id,quiet)=>log.push(['off',p,at,quiet]),
      pedal:(source,down,value,at,quiet)=>log.push(['pedal',down,at,quiet])},
      {notes:[key(51,0,.25),key(62,.3,.09),key(67,.59,.25)],
        pedals:[{time:.22,channel:0,value:1},{time:.42,channel:0,value:0}]},0,1,1)
    now=.54
    ctx.mock.timers.tick(20)
    assert.deepEqual(log.filter(([k])=>k==='on').map(a=>a[1]),[51,67])
    assert.ok(log.filter(([k])=>k!=='on').every(a=>a[3]))
    assert.ok(Math.abs(log.at(-1)[2]-.602)<1e-6)
  }finally{s.cancel()}
})

test('Balanced preserves an independently ringing bass under a longer passing voice',()=>{
  const low={...key(37,.25,1.45),sourceLevel:.53,decayRatio:.35}
  const passing=key(44,.62,.51)
  const notes=[low,passing]
  const out=naturalPiano(notes,{Bass:notes,Chords:[],Melody:[]},.58,'Balanced')
  assert.equal(out[0].durationSeconds,low.durationSeconds)
  assert.deepEqual(out.map(n=>n.startTimeSeconds),[.25,.62])
})

test('odd harmonics still identify a bass when the fundamental is buried at the attack',()=>{
  const f=hz(33)
  const bass=record(t=>t<.27 || t>1.27?0:
    [0,1,.34,.24,.14,.11,.08].reduce((v,level,i)=>{
      const h=i+1
      return v+.19*level*sin(h*(f+.004*h*h),t)
    },0))
  const notes=[key(33,.27,1),key(45,.27,1,.76)]
  assert.deepEqual(keys(notes,bass),[33])
  const other=bass.map((v,i)=>v+(i/sr>.41 && i/sr<1.1?.07*sin(2*f+.85,i/sr):0))
  assert.deepEqual(keys(notes,other),[33,45])
})

test('a brief pitch sweep under a sustained octave is not a new low piano key',()=>{
  const f=hz(44)
  const ring=record(t=>t<.1 || t>1.6?0:.15*sin(2*f,t)+.04*sin(4*f,t))
  const noise=ring.map((v,i)=>{
    const t=i/sr-.6
    return v+(t>=0 && t<.145?.22*Math.exp(-26*t)*sin(f*1.42-460*t,t):0)
  })
  const notes=[key(56,.1,1.5),key(44,.6,.07,.47)]
  assert.deepEqual(keys(notes,noise),[56])
  const tap=ring.map((v,i)=>v+(i/sr>.6 && i/sr<.67?.052*sin(f,i/sr):0))
  assert.deepEqual(keys(notes,tap),[56,44])
  assert.deepEqual(keys(notes,noise,tap),[56,44])
})

test('a temporary lesson rate never leaks into the next song or overrides a manual rate',()=>{
  const t=new Transport()
  const song={notes:[key(61,.3,.21)],duration:1}
  try{
    t.setSpeed(1.2)
    t.setSpeed(.7,true)
    t.load(song)
    assert.equal(t.speed,1.2)
    t.setSpeed(.7,true)
    t.load({...song},true)
    assert.equal(t.speed,.7)
    t.setSpeed(.7)
    t.load(song)
    assert.equal(t.speed,.7)
  }finally{t.dispose()}
})

test('a brief high partial inside a held tone needs an entrance of its own',()=>{
  const f=hz(67)
  const notes=[key(67,.2,.81),key(86,.46,.15,.51)]
  const bed=record(t=>t<.2||t>1.01?0:.21*sin(f,t)+.066*sin(3*f,t))
  assert.deepEqual(keys(notes,bed),[67])
  for(const extra of [t=>.033*sin(6*f,t),t=>.08*sin(3*f+2,t),t=>.06*sin(3*f,t)]){
    const separate=bed.map((v,i)=>v+(i/sr>.46 && i/sr<.61?extra(i/sr):0))
    assert.deepEqual(keys(notes,separate),[67,86])
    assert.deepEqual(keys(notes,bed,separate),[67,86])
  }
})

test('gradual attacks keep their measured spacing through a tempo change',()=>{
  const starts=[.21,.65,1.02,1.33]
  const f=hz(70)
  const x=record(t=>starts.reduce((sum,start)=>{
    const dt=t-start
    if(dt<0 || dt>.245)return sum
    return sum+Math.min(1,dt/.08)*(.22*sin(f,dt)+.06*sin(2*f,dt))
  },0))
  const input=starts.map((t,i)=>key(70,t+(i%2?.06:.03),i%2?.185:.215))
  const notes=verify([],input,x,[]).result
  assert.equal(notes.length,starts.length)
  notes.forEach((n,i)=>{
    assert.ok(Math.abs(n.startTimeSeconds-starts[i])<.016)
    assert.ok(Math.abs(n.startTimeSeconds+n.durationSeconds-starts[i]-.245)<.008)
  })
})

test('a changing octave can mask a fifth partial, but a separately tuned high key survives',()=>{
  const f=hz(57)
  const notes=[key(69,.24,.29),key(57,.25,.48),key(85,.28,.45,.43)]
  const x=record(t=>(t>.12&&t<.53?.17*sin(2*f,t)+.047*sin(10*f,t):0)+
    (t>.25&&t<.73?.21*sin(f,t)+.028*sin(3*f,t)+.024*sin(5*f,t):0))
  assert.deepEqual(keys(notes,x),[69,57])
  const added=x.map((v,i)=>v+(i/sr>.28&&i/sr<.73?.04*sin(hz(85),i/sr):0))
  assert.deepEqual(keys(notes,added),[69,57,85])
  const extra=x.map((v,i)=>v+(i/sr>.28&&i/sr<.73?.014*sin(10*f,i/sr):0))
  assert.deepEqual(keys(notes,extra),[69,57,85])
})
