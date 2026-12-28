import assert from 'node:assert/strict'
import test from 'node:test'
import {verify} from '../src/analysis.ts'
import {naturalPiano} from '../src/natural.ts'
import {chordsOf,chordName} from '../src/harmony.ts'
import {pianoLine} from '../src/pianoLine.ts'
import {endOf} from '../src/music.ts'
import {Scheduler} from '../src/scheduler.ts'
import {engine} from '../src/versions.ts'
import {reconcile,checkRegister} from '../src/vocalCheck.ts'
import {damperTail} from '../src/timing.ts'
import {addLead} from '../src/lead.ts'

const rate=22050
const note=(pitchMidi,startTimeSeconds,durationSeconds,amplitude=.56,confidence=.78)=>({
  pitchMidi,startTimeSeconds,durationSeconds,amplitude,confidence
})
function audio(notes) {
  const x=new Float32Array(3*rate)
  for(const n of notes) {
    const w=2*Math.PI*440*2**((n.pitchMidi-69)/12)
    for(let j=0;j<n.durationSeconds*rate;j++) {
      const t=j/rate
      x[Math.round(n.startTimeSeconds*rate)+j]+=n.amplitude*(Math.sin(w*t)+.19*Math.sin(2*w*t))*
        Math.min(1,t/.007,(n.durationSeconds-t)/.01)*Math.exp(-.65*t)
    }
  }
  return x
}
test('V3 distinguishes previously saved V2 analyses in both modes',()=>{
  assert.ok(engine(true)>20 && engine(false)>20 && engine(true)!==engine(false))
})
test('detector doublets in a single bass or chord attack require a second acoustic attack',()=>{
  for(const pitch of [35,45,56,63]) {
    const split=[note(pitch,.18,.093),note(pitch,.273,.66)]
    const joined=[note(pitch,.18,.753),note(76,.22,.63,.36)]
    const a=verify([],split,audio(joined),[]).result
    assert.equal(a.length,1,'split '+pitch)
    assert.ok(endOf(a[0])>.89)
    assert.equal(verify([],split,audio(split),[]).result.length,2,'detached '+pitch)
    const next={...split[1],startTimeSeconds:.31}
    assert.equal(verify([],[split[0],next],audio([split[0],next]),[]).result.length,2)
  }
})
test('a sustained chord under an independently restruck bass octave has a single attack',()=>{
  const split=[note(52,.18,.68),note(52,1.015,.81)]
  const bass=[note(40,.16,.71,.87),note(40,1,.8,.72),note(55,.17,1.8,.52)]
  const held=verify([],split,audio([note(52,.18,1.65,.32),...bass]),[]).result
  assert.equal(held.length,1)
  assert.equal(verify([],split,audio([...split,...bass]),[]).result.length,2)
})
test('an upper octave with no measured component is rejected without losing an independent quiet octave',()=>{
  const weak=note(88,.14,.24,.23,.39)
  const lower=note(64,.14,.74,.73)
  assert.deepEqual(verify([],[lower,weak],audio([lower]),[]).result.map(n=>n.pitchMidi),[64])
  assert.equal(verify([],[lower,weak],audio([lower,{...weak,amplitude:.061}]),[]).result.length,2)
})
test('chord identity survives a briefly doubled passing melody while the inversion stays audible',()=>{
  const group=[note(40,.1,1),note(48,.1,.93),note(55,.1,.97),note(74,.11,.17,.95)]
  assert.equal(chordName(chordsOf(group,.6)[0]),'C/E')
  assert.equal(chordName(chordsOf([...group.slice(0,3),note(62,.1,.89)],.6)[0]),'Cadd9/E')
})
test('an articulated short chromatic syllable survives when the next vowel is connected',()=>{
  const line=[note(62,.1,.27),note(63,.37,.085),note(65,.455,.35)].map((n,i)=>({...n,
    strength:.72,spread:.09,onsetDip:i===2?.82:.02,center:n.pitchMidi,confidence:.94}))
  for(const mode of ['Natural','Simplified','Faithful'])
    assert.deepEqual(pianoLine([],line,mode).map(n=>n.pitchMidi),[62,63,65])
})
test('Natural balances a loud interior against the observed melody and keeps the bass under pickups',()=>{
  const lead={...note(72,.12,.58,.6),lead:true}
  const root=note(36,.12,.86),motion=note(42,.48,.11,.28,.38)
  const inner=note(55,.12,.64,.94)
  const line=naturalPiano([root,inner,lead,motion],{Melody:[lead],Bass:[root,motion],Chords:[inner]},.5,'Balanced')
  assert.ok(line.find(n=>n.pitchMidi===55).amplitude<line.find(n=>n.lead).amplitude)
  assert.ok(endOf(line[0])>.94)
  assert.equal(inner.amplitude,.94)
})
test('the scheduler holds the longer reserve after a short series of expensive frames',t=>{
  t.mock.timers.enable({apis:['setInterval']})
  const player=new Scheduler(),hits=[]
  let now=2
  try{
    player.start({clock:()=>now,scheduleAhead:{min:.3,max:.76},release(){},attack:(p,v,m,w)=>hits.push([p,w])},
      {notes:[note(53,1.18,.1)],duration:2},0,1,2)
    now+=.32;t.mock.timers.tick(20)
    for(let j=0;j<10;j++){now+=.04;t.mock.timers.tick(20)}
    assert.equal(hits.length,1)
    assert.ok(hits[0][1]>now)
  }finally{player.cancel()}
})

test('model consensus can correct an octave without inventing syllables or following weak votes',()=>{
  const line=[note(60,.1,.31),note(47,.41,.245),note(61,.655,.25)]
  const votes=[60,58.95,61].flatMap(p=>[-.05,0,.05].map(d=>({pitch:p+d,strength:.82})))
  const corrected=reconcile(line,votes)
  assert.deepEqual(corrected.map(n=>n.pitchMidi),[60,59,61])
  assert.equal(corrected[1].startTimeSeconds,.41)
  assert.deepEqual(reconcile(line,votes.map(v=>({...v,strength:.3}))),line)
  assert.deepEqual(reconcile([],votes),[])
  assert.equal(line[1].pitchMidi,47)
})
test('a masked pitch before its true entrance cannot add a hammer, while a quiet pickup survives',()=>{
  const a=note(53,.13,.088,.32,.42),b=note(53,.218,.38,.8,.84)
  const bed=note(78,.1,.9,.25)
  assert.equal(verify([],[a,b],audio([bed,b]),[]).result.length,1)
  assert.equal(verify([],[a,b],audio([bed,{...a,amplitude:.065},b]),[]).result.length,2)
})
test('a short run of blocked frames does not consume the adaptive reserve between two attacks',t=>{
  t.mock.timers.enable({apis:['setInterval']})
  const player=new Scheduler(),hits=[]
  let now=2
  try{
    player.start({clock:()=>now,scheduleAhead:{min:.3,max:.76},release(){},attack:(p,v,m,w)=>hits.push([p,w])},
      {notes:[note(53,1.42,.1)],duration:2},0,1,2)
    now+=.33;t.mock.timers.tick(20)
    for(let j=0;j<11;j++){now+=.04;t.mock.timers.tick(20)}
    assert.equal(hits.length,1)
    assert.ok(hits[0][1]>now)
  }finally{player.cancel()}
})

test('half pedal releases held bass more slowly and keeps dry staccato intact',()=>{
  assert.equal(damperTail(.25,60,0,.1),.25)
  assert.ok(damperTail(.25,44,.42,.7)>damperTail(.25,76,.42,.1))
  assert.ok(damperTail(.25,60,.4,.1)>damperTail(.25,60,.2,.1))
})
test('suppress a soft unison leak without erasing a deliberate preceding key',()=>{
  const sung=note(64,.2,.3,.7,.9),leak=note(64,.1,.093,.24,.37)
  assert.equal(addLead([leak],[sung]).length,1)
  assert.equal(addLead([{...leak,confidence:.89}],[sung]).length,2)
})

test('a moving upper line cannot outvote a quiet triad, but a held extension still counts',()=>{
  const core=[40,48,55].map(p=>note(p,0,1,.24))
  const melody=[note(70,0,.38,.9),note(72,.4,.45,.8)]
  assert.equal(chordName(chordsOf([...core,...melody],.5)[0]),'C/E')
  assert.equal(chordName(chordsOf([...core,note(70,0,.9,.86)],.5)[0]),'C7/E')
})

test('only a measured continuation with its original neighbor can share a Natural hammer',()=>{
  const first=note(39,.34,.1),tail={...note(39,.44,.37),continuationOf:.34}
  const play=(a,b,d='Balanced')=>naturalPiano([a,b],{Melody:[],Bass:[a,b],Chords:[]},.5,d)
  assert.equal(play(first,tail).length,1)
  assert.equal(play(first,tail,'Detailed').length,2)
  assert.equal(play({...first,startTimeSeconds:.33},tail).length,2)
  assert.equal(play(first,{...tail,continuationOf:undefined}).length,2)
  assert.equal(first.durationSeconds,.1)
})

test('a cluster of slow polls builds reserve before a long frame blocks a chord',t=>{
  t.mock.timers.enable({apis:['setInterval']})
  const player=new Scheduler(),hits=[]
  let now=0
  try{
    const notes=[48,52,55].map(p=>note(p,1.15,.25))
    player.start({clock:()=>now,scheduleAhead:{min:.64,max:1.02},release(){},
      attack:(_p,_v,_m,at)=>hits.push(at-now)},{notes,duration:2},0,1,2)
    for(let j=0;j<4;j++){now+=.1;t.mock.timers.tick(20)}
    now+=.82;t.mock.timers.tick(20)
    assert.equal(hits.length,3)
    assert.ok(hits.every(headroom=>headroom>.65))
  }finally{player.cancel()}
})

test('resolve a shared low period only with repeated harmonic evidence and no low fundamental',()=>{
  for(const p of [64,69,73,76]){
    const ghost=note(p-24,.1,.36,.35,.9)
    const signal=(real=false,short=false)=>Float32Array.from({length:22050},(_,i)=>{
      const t=i/22050
      const a=t*2*Math.PI*440*2**((p-69)/12)
      return (.45*Math.sin(a)+.29*Math.sin(2*a))*(short && t>.29 ? 0 : 1)+
        .22*Math.sin(.75*a)+(real?.23*Math.sin(a*.25):0)
    })
    assert.equal(checkRegister(signal(),[ghost])[0].pitchMidi,p)
    assert.equal(checkRegister(signal(true),[ghost])[0],ghost)
    assert.equal(checkRegister(signal(false,true),[ghost])[0],ghost)
  }
})

test('a ringing upper octave cannot validate a phantom pickup, but a new stroke can',()=>{
  const early=note(60,.42,.09,.27,.34),arrival=note(60,.51,.42,.73,.83)
  const upper=note(72,.16,.69,.36,.86)
  const detect=(notes)=>verify([],[{...early},{...arrival}],audio(notes),[]).result.length
  assert.equal(detect([upper,arrival]),1)
  assert.equal(detect([upper,early,arrival]),2)
  assert.equal(detect([{...upper,startTimeSeconds:.42},arrival]),2)
})
