import {naturalPiano} from '../src/natural.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewAttacks} from '../src/attacks.ts'
import {compactReference} from '../src/analysis.ts'
import {reconcile} from '../src/vocalCheck.ts'
import {rollMotion,RollClock} from '../src/timing.ts'
import {Transport} from '../src/transport.ts'
import {hammerStart} from '../src/trim.ts'

const rate=22050
const record=fn=>Float32Array.from({length:rate*2},(_,i)=>fn(i/rate))
const tone=(p,t,h=1)=>Math.sin(2*Math.PI*440*2**((p-69)/12)*h*t)
const key=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.64)=>({
  pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude:.46
})

test('a fast repeat of the audio timestamp holds the previous clock anchor only briefly',()=>{
  assert.equal(rollMotion(0,7,1,false,true),'hold')
  assert.equal(rollMotion(0,45,1,false,true),'reset')
  assert.equal(rollMotion(0,7,1,false,false),'reset')
  assert.equal(rollMotion(0,7,1,true,true),'reset')
  assert.equal(rollMotion(.031,35,1,false,true),'advance')
  assert.equal(rollMotion(-.01,16,1,false,true),'reset')
  const t=new Transport()
  const revision=t.clockRevision
  t.seek(.035)
  assert.notEqual(t.clockRevision,revision)
  t.dispose()
})

test('a late poll cannot turn a normal frame into backward motion or a double step',()=>{
  for(const speed of [.25,1,1.25]){
    const clock=new RollClock()
    const start=clock.position(1000,1000,1,speed,8,true)
    let previous=start
    for(let i=1;i<=12;i++){
      const ms=1000+i*16
      const delay=i<4?60:0
      const next=clock.position(ms,ms,1+speed*(ms-1000-delay)/1000,speed,8,true)
      assert.ok(Math.abs((next-previous)/speed-.016)<.0031)
      previous=next
    }
    assert.ok(Math.abs(previous-start-.192*speed)<.003)
    assert.equal(clock.position(1210,1208,1.1,speed,8,false),1.1)
  }
})

test('a long frame followed by two uneven audio polls keeps the piano moving',()=>{
  assert.equal(rollMotion(.012,183,1,false,true),'advance')
  assert.equal(rollMotion(.188,17,1,false,true),'advance')
  assert.equal(rollMotion(.012,183,1,true,true),'reset')
  const clock=new RollClock()
  let previous=clock.position(1000,1000,1,1,8,true,650)
  let last=1000
  for(const [now,time] of [[1183,1.012],[1200,1.2],[1217,1.217],[1234,1.234]]){
    const shown=clock.position(now,now,time,1,8,true,650)
    assert.ok(Math.abs(shown-previous-(now-last)/1000)<.0031)
    previous=shown
    last=now
  }
  assert.equal(clock.position(1251,1251,.8,1,8,false,650),.8)
})

test('short connected vowels resist octave flips, detached leaps and real register corrections survive',()=>{
  const votes=[64,76,65].flatMap(pitch=>Array(3).fill({pitch,strength:.95}))
  const line=[key(64,.1,.21),{...key(64,.31,.18),onsetDip:.9},key(65,.49,.32)]
  assert.equal(reconcile(line,votes)[1].pitchMidi,64)
  line[1].onsetDip=.02
  assert.equal(reconcile(line,votes)[1].pitchMidi,76)
  line[1]={...key(52,.31,.18),onsetDip:.9}
  assert.equal(reconcile(line,votes.map(v=>v.pitch===76?{...v,pitch:64}:v))[1].pitchMidi,64)
  assert.equal(line[1].pitchMidi,52)
})

test('a bass sweep needs stationary support, including in the original mix',()=>{
  const notes=[key(41,.18,.25),key(57,.18,.52)]
  const sweep=t=>t<.18?0:.17*tone(57,t)+.31*Math.exp(-16*(t-.18))*Math.sin(2*Math.PI*(t-.18)*(139-338*(t-.18)))
  const x=record(sweep)
  const real=record(t=>sweep(t)+(t>.18 && t<.43?.16*tone(41,t):0))
  assert.deepEqual(reviewAttacks(notes,x,x).map(n=>n.pitchMidi),[57])
  assert.equal(reviewAttacks(notes,x,compactReference(real)).length,2)
  assert.equal(reviewAttacks(notes,real,real).length,2)
})

test('a soft bass with a missing fundamental is supported by independent upper partials',()=>{
  const x=record(t=>t>.22?.16*tone(37,t,2)+.1*tone(37,t,3):0)
  assert.equal(reviewAttacks([key(37,.22,.5)],x,x).length,1)
})

test('the pitch track can recover a delayed inner note but cannot cross an actual rest',()=>{
  for(const start of [.22,.72]){
    const x=record(t=>(t>.22?.23*tone(48,t)+.18*tone(67,t):0)+(t>start?.13*tone(59,t):0))
    const notes=[key(48,.22,.98),key(67,.22,.83),key(59,.72,.55)]
    const out=reviewAttacks(notes,x,x)
    const n=out.find(n=>n.pitchMidi===59)
    assert.equal(n.startTimeSeconds,start)
    assert.equal(n.startTimeSeconds+n.durationSeconds,1.27)
  }
})

test('sample analysis reads only the attack region of each stereo channel',()=>{
  const read=[]
  const index=1224
  const buf={sampleRate:rate,length:rate*15,numberOfChannels:2,
    copyFromChannel(target,c){read.push(target.length);target.fill(0);target[index+10-c*10]=.4},
    getChannelData(){throw Error('unnecessary full waveform access')}}
  assert.equal(hammerStart(buf),index)
  assert.deepEqual(read,[Math.round(rate*.13),Math.round(rate*.13)])
})

test('an octave needs its own harmonics after the bass releases',()=>{
  for(const independent of [false,true]){
    const notes=[key(38,.2,.66),key(55,.2,1.22),key(59,.2,1.2)]
    const both=record(t=>t<.2?0:(t<.86?.24*tone(38,t):0)+
      (t<.86 || independent?.18*tone(50,t)+.04*tone(50,t,2):0)+.11*tone(55,t)+.13*tone(59,t))
    const out=reviewAttacks(notes,both,both)
    assert.equal(out.some(n=>n.pitchMidi===50),independent)
  }
})

test('a rolled low octave cannot clip its bass partner to one frame',()=>{
  for(const order of [[32,44],[44,32]]){
    const notes=[key(order[0],.3,.83),key(order[1],.378,.76)]
    const lead={...key(69,.22,.9),lead:true}
    const play=density=>naturalPiano([lead,...notes],{Bass:notes,Melody:[lead],Chords:[]},.57,density)
      .filter(n=>!n.lead)
    const instrumental=naturalPiano(notes,{Bass:notes,Melody:[],Chords:[]},.57,'Balanced')
    assert.deepEqual(instrumental.map(n=>n.durationSeconds),[.83,.76])
    const balanced=play('Balanced')
    assert.deepEqual(balanced.map(n=>n.pitchMidi),[32])
    assert.ok(balanced[0].durationSeconds>.7)
    assert.deepEqual(play('Detailed').map(n=>n.durationSeconds),[.83,.76])
    notes[0].durationSeconds=.07
    assert.equal(play('Balanced').length,2)
  }
})
