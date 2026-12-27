import test from 'node:test'
import assert from 'node:assert/strict'
import { outputDelay, advanceAttack, inputAge, calibration } from '../src/timing.ts'

test('presentation timestamps interpolate only recent output, with latency fallback',()=>{
  const ctx={currentTime:3,baseLatency:.005,outputLatency:.01,getOutputTimestamp:()=>({contextTime:2.9,performanceTime:120})}
  assert.ok(Math.abs(outputDelay(ctx,140)-.08)<1e-6)
  assert.equal(outputDelay(ctx,700),.015)
  assert.equal(outputDelay({currentTime:0}),0)
  assert.equal(inputAge(10,40),.03)
  assert.equal(inputAge(20,1500),0)
  assert.equal(calibration(-430),-200)
  assert.equal(calibration(123),123)
})
test('repitched hammer lead and graph delay compensate scheduled attacks only',()=>{
  assert.ok(Math.abs(advanceAttack(1,.1,.006,.002,.5)-.99)<1e-6)
  assert.equal(advanceAttack(1,1,.006,.002,.5),1)
})

import { Scheduler } from '../src/scheduler.ts'
test('scheduling uses render time while position follows audible time',()=>{
  let time=1
  const strikes=[]
  const s=new Scheduler()
  try {
    for(let i=5;i<=25;i++){
      const speed=i/20
      time=1
      s.start({clock:()=>time,presentationClock:()=>time-.05,attack:(...args)=>strikes.push(args[3])},
        {notes:[{pitchMidi:60,startTimeSeconds:.02,durationSeconds:1,amplitude:.6}]},0,speed,2)
      assert.ok(Math.abs(strikes.at(-1)-(1.012+.02/speed))<1e-6)
      time=1.162
      assert.ok(Math.abs(s.position-.1*speed)<1e-6)
    }
  } finally { s.cancel() }
})

import { engine, versionLabel, revision, sharedRows, hydrate } from '../src/versions.ts'
test('only stale versions of the selected analysis path prompt a refresh',()=>{
  const mixed={backing:new Blob(['bed']),analysisVersion:engine(true)}
  const direct={analysisVersion:engine(false)}
  assert.match(versionLabel(mixed),/Current analysis/)
  assert.match(versionLabel(direct),/Current analysis/)
  assert.match(versionLabel({...direct,analysisVersion:engine(false)-1}),/refresh available/)
  assert.match(versionLabel({...mixed,analysisVersion:engine(true)-1}),/refresh available/)
  assert.match(versionLabel({...mixed,kind:'Edit'}),/Manual edit/)
  assert.match(versionLabel({...mixed,section:[2,4]}),/Section updated/)
})
const note=(pitchMidi,startTimeSeconds,durationSeconds=.3,amplitude=.7)=>({pitchMidi,startTimeSeconds,durationSeconds,amplitude})
test('saved revisions share one source and survive removal of any owner',()=>{
  const a={id:'1',source:{name:'original'},title:'Piano',notes:[note(55,0)]}
  const b={...revision(a,{notes:[note(60,1)]}),id:'2'}
  const rows=[a,...sharedRows([a],b,false)]
  assert.equal(rows[1].source,undefined)
  assert.equal(hydrate(rows)[1].source,a.source)
  assert.equal(sharedRows(rows,a,true)[0].source,a.source)
  assert.equal(a.notes[0].pitchMidi,55)
  assert.equal(b.notes[0].pitchMidi,60)
})
test('section refresh preserves cross-boundary holds, edits and absolute times',()=>{
  const prev={title:'Etude',notes:[note(50,1,2),note(51,2),note(72,4)],beat:.6,duration:6}
  const next=revision(prev,{notes:[note(50,1),note(72,1.4,4),note(60,3)]},[2,4],1)
  assert.deepEqual(next.notes.map(n=>[n.pitchMidi,n.startTimeSeconds]),[[50,1],[72,2.4],[72,4]])
  assert.equal(next.notes[1].durationSeconds,1.6)
  assert.equal(prev.notes[1].pitchMidi,51)
})

import { alignment, compactReference, settleDecay, verify } from '../src/analysis.ts'
test('offset and progressive drift need consistent independent anchors',()=>{
  const notes=Array.from({length:30},(_,i)=>note(60,i*4))
  const cues=notes.map(n=>({time:n.startTimeSeconds+.024+n.startTimeSeconds*.0003,strength:6}))
  const fit=alignment(notes,cues)
  assert.ok(Math.abs(fit.slope-.0003)<.00001)
  assert.ok(Math.abs(fit.offset-.024)<.001)
  assert.equal(alignment(notes,cues.slice(0,4)).offset,0)
  assert.equal(alignment(notes,cues.map((p,i)=>({...p,time:p.time-(i%2)*.07}))).offset,0)
})
test('a long fading chord with delayed detector fragments rings once per key',()=>{
  const x=Float32Array.from({length:22050*6},(_,i)=>{
    const t=i/22050
    return .25*Math.exp(-t*.48)*(Math.sin(2*Math.PI*110*t)+Math.sin(2*Math.PI*220*t))
  })
  const keys=[note(45,0),note(57,.01),note(45,1),note(57,1.55),note(45,2.5),note(57,4)]
  const pulses=[{time:0,strength:6,noise:false}]
  const result=settleDecay(keys,x,pulses,compactReference(x))
  assert.equal(result.length,2)
  assert.ok(result[1].durationSeconds>4)
  for(let i=22050;i<24000;i++) x[i]+=.45*Math.sin(i/22050*2*Math.PI*110)
  assert.ok(settleDecay(keys,x,pulses).some(n=>n.startTimeSeconds===1))
})
test('second pass restores a short isolated strike only with audio support',()=>{
  const x=Float32Array.from({length:22050},(_,i)=>i>=4410&&i<6174?.05*Math.sin(2*Math.PI*440*i/22050):0)
  const raw=[note(69,.2,.08,.24),note(65,.6,.08,.24)]
  const {result,audit}=verify(raw,[],x,[],compactReference(x))
  assert.deepEqual(result.map(n=>n.pitchMidi),[69])
  assert.equal(audit.counts.Rejected,1)
  assert.equal(audit.counts.Recovered,1)
})

import { pianoLine } from '../src/pianoLine.ts'
import { naturalPiano } from '../src/natural.ts'
test('simplified singing drops connected ornaments, preserves articulated neighbors',()=>{
  const input=[note(64,0,.4),note(66,.4,.15),note(64,.55,.35)].map(n=>({...n,center:n.pitchMidi,onsetDip:.7}))
  assert.equal(pianoLine([],input,'Simplified').length,1)
  assert.equal(pianoLine([],input,'Faithful').length,3)
  assert.equal(pianoLine([],input.map(n=>({...n,onsetDip:.08})),'Simplified').length,3)
})
test('density changes preserve the lead and walking bass without changing the source',()=>{
  const notes=[note(36,0),note(48,0),note(52,0),note(55,0),note(59,0),{...note(72,0),lead:true},note(38,.4)]
  const before=structuredClone(notes)
  const parts={Melody:[notes[5]],Bass:[notes[0],notes[6]],Chords:notes.slice(1,5)}
  const sizes=['Minimal','Balanced','Detailed'].map(mode=>{
    const result=naturalPiano(notes,parts,.56,mode)
    for(const p of [36,38,72]) assert.ok(result.some(n=>n.pitchMidi===p))
    return result.length
  })
  assert.deepEqual(notes,before)
  assert.ok(sizes[0]<sizes[1] && sizes[1]<sizes[2])
})

test('fading partials after a missing transient do not become new piano attacks',()=>{
  const pcm=Float32Array.from({length:22050*5},(_,i)=>{
    const t=i/22050
    return Math.exp(-t*.85)*(.27*Math.sin(t*2*Math.PI*110)+.17*Math.sin(t*2*Math.PI*220))
  })
  const keys=[note(45,0),note(57,1.25),note(45,1.6),note(57,2),note(45,2.72),note(57,3.25),note(45,4.4)]
  const result=settleDecay(keys,pcm,[],compactReference(pcm))
  assert.equal(result.length,2)
  assert.ok(result.every(n=>n.startTimeSeconds===0))
})
test('balanced piano keeps upper details outside the voice and removes short bright doubles under it',()=>{
  const melody={...note(60,0),lead:true}
  const notes=[melody,note(79,.14,.16),note(79,2,.16)]
  const parts={Melody:[melody],Bass:[],Chords:notes.slice(1)}
  assert.deepEqual(naturalPiano(notes,parts,.6,'Balanced').map(n=>n.startTimeSeconds),[0,2])
  assert.equal(naturalPiano(notes,parts,.6,'Detailed').length,3)
})

import { vocalAttack } from '../src/lead.ts'
test('vocal frames locate an actual vowel onset and leave continuous notes alone',()=>{
  const rate=22050/4
  const x=Float32Array.from({length:5500},(_,i)=>i<.23*rate?0:.25*Math.sin(2*Math.PI*270*i/rate))
  assert.ok(Math.abs(vocalAttack(x,.201,.47)-.23)<.007)
  assert.equal(vocalAttack(x,.35,.66),.35)
})
test('a concurrent low stroke cannot restart an already ringing inner key',()=>{
  const keys=[note(57,0,.7),{...note(57,1,.65),confidence:.52}]
  const x=Float32Array.from({length:44100},(_,i)=>{
    const t=i/22050
    return .16*Math.sin(t*440*Math.PI)+(t<1?0:.24*Math.sin(t*146*Math.PI))
  })
  const pulses=[{time:1,strength:7}]
  assert.equal(verify([],keys,x,pulses).result.length,1)
  x.fill(0,17500,20800)
  assert.equal(verify([],keys,x,pulses).result.length,2)
})

test('follow a moving fundamental through a dropout but keep an articulated repeat',()=>{
  const keys=[note(72,.2,.10),note(72,.36,.33)]
  const pcm=Float32Array.from({length:22050},(_,i)=>{
    const t=i/22050
    return .23*Math.sin(2*Math.PI*523.25*t+.78*Math.sin(2*Math.PI*5*t))
  })
  const notes=verify([],keys,pcm,[]).result
  assert.equal(notes.length,1)
  assert.equal(notes[0].startTimeSeconds,.2)
  assert.ok(notes[0].durationSeconds>.48)
  pcm.fill(0,6900,7950)
  assert.equal(verify([],keys,pcm,[]).result.length,2)
})

test('a phantom bass pickup cannot displace a supported entrance or a quiet real pickup',()=>{
  const keys=[{...note(40,.28,.19),confidence:.4},{...note(40,.5,.4),confidence:.88}]
  const signal=quiet=>Float32Array.from({length:22050},(_,i)=>{
    const t=i/22050
    return .1*Math.sin(2*Math.PI*330*t)+(t>.5?.3:t>.28&&t<.47?quiet:0)*Math.sin(2*Math.PI*82.407*t)
  })
  assert.deepEqual(verify([],keys,signal(0),[]).result.map(n=>n.startTimeSeconds),[.5])
  assert.equal(verify([],keys,signal(.025),[]).result.length,2)
})

test('a bass octave can reinforce a held key without playing it again',()=>{
  const keys=[note(57,.1,.75),note(45,.96,.55),{...note(57,.96,.53),confidence:.69}]
  const pcm=Float32Array.from({length:44100},(_,i)=>{
    const t=i/22050
    return (.14+(t>=.96?.032:0))*Math.sin(440*Math.PI*t)+.008*Math.sin(880*Math.PI*t)
      +(t>=.96?.24*Math.sin(220*Math.PI*t):0)
  })
  const pulses=[{time:.96,strength:6}]
  assert.deepEqual(verify([],keys,pcm,pulses).result.map(n=>n.pitchMidi),[57,45])
  pcm.fill(0,19200,21000)
  assert.equal(verify([],keys,pcm,pulses).result.length,3)
})
