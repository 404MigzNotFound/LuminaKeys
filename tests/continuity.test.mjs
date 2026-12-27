import test from 'node:test'
import assert from 'node:assert/strict'
import {extractLead,scoreParts} from '../src/lead.ts'
import {stabilizeChords,sampleRate} from '../src/transcription.ts'
import {naturalPiano} from '../src/natural.ts'
import {endOf} from '../src/music.ts'
import {chordsOf} from '../src/harmony.ts'
import {Transport} from '../src/transport.ts'
import {engine,revision} from '../src/versions.ts'

const note=(pitchMidi,startTimeSeconds,durationSeconds)=>({
  pitchMidi,startTimeSeconds,durationSeconds,amplitude:.61,confidence:.84
})
const wave=(p,t)=>Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
function repeated(period,depth=1) {
  const rate=sampleRate/4
  return Float32Array.from({length:Math.round(rate*period*8)},(_,i)=>{
    const t=i/rate,phase=t%period,pitch=t<period*4?62:65
    const gate=Math.min(1,Math.max(0,Math.min(phase,period-phase)-.008)*220)
    return .2*(1-depth+depth*gate)*(wave(pitch,t)+.44*wave(pitch+12,t))
  })
}
test('eight rapid same-key vowels survive tracking and all three interpretations',()=>{
  for(const period of [.105,.12,.135,.16]) {
    const tones=extractLead(repeated(period))
    for(const mode of ['Natural','Faithful','Simplified']) {
      const line=scoreParts([],tones,mode).vocalLine
      assert.deepEqual(line.map(n=>n.pitchMidi),[62,62,62,62,65,65,65,65],period+' '+mode)
      line.forEach((n,i)=>assert.ok(Math.abs(n.startTimeSeconds-i*period-.008)<.025))
    }
  }
  assert.ok(extractLead(repeated(.105,.5)).length<=2)
})

test('a low bass key can outlast a short estimate but cannot cross a rest or a new stroke',()=>{
  for(const pitch of [30,35,40,46]) {
    const x=Float32Array.from({length:sampleRate},(_,i)=>{
      const t=i/sampleRate
      return .1*wave(71,t)+((t<.53||t>.7)?.22*wave(pitch,t):0)
    })
    const source=[note(pitch,0,.105),note(pitch,.7,.18)]
    const out=stabilizeChords(source,x)
    assert.equal(out.length,2)
    assert.ok(endOf(out[0])>.45 && endOf(out[0])<.56,String(pitch))
    assert.equal(source[0].durationSeconds,.105)
  }
})

test('an unrelated short passing note cannot cut off a held chord label',()=>{
  const keys=[48,52,55].map(p=>note(p,0,1.2))
  const chord=chordsOf([...keys,note(61,.01,.06)],.5)[0]
  assert.equal(chord.root,0)
  assert.equal(chord.end,1.2)
})
test('a rolled bass handoff uses the bass attack, independent of the chord anchor',()=>{
  const a=note(36,0,1.1),b=note(38,.554,.42),top=note(69,.5,.5)
  const notes=naturalPiano([a,top,b],{Melody:[top],Bass:[a,b],Chords:[]},.55,'Balanced')
  assert.ok(Math.abs(endOf(notes[0])-(.554-.016))<1e-6)
  assert.equal(a.durationSeconds,1.1)
})
test('seeking into a held note warms its actual layer before resuming',()=>{
  const t=new Transport(),warm=[]
  t.load({notes:[note(46,.1,4),note(66,.2,.4)],beat:.5,duration:6})
  t.connect({volume(){},prefetch:(pitch,v)=>warm.push([pitch,v])})
  warm.length=0
  t.seek(3)
  assert.deepEqual(warm,[[46,.61]])
  t.dispose()
})
test('fresh mixed and direct scores invalidate old analysis without silently relabeling a partial edit',()=>{
  const prev={title:'Edits',notes:[note(50,0,.2)],analysisVersion:14,beat:.5,duration:3}
  assert.ok(engine(true)>14 && engine(false)>14 && engine(true)!==engine(false))
  const draft=revision(prev,{notes:[note(66,1.1,.2)],analysisVersion:engine(false)},[1,2])
  assert.equal(draft.analysisVersion,14)
  assert.equal(prev.notes.length,1)
})

import {verify} from '../src/analysis.ts'
test('a sustained moving treble tone can split late without a fresh strike',()=>{
  const x=Float32Array.from({length:sampleRate},(_,i)=>.25*wave(76,i/sampleRate))
  const keys=[note(76,.1,.37),note(76,.53,.14)]
  assert.equal(verify([],keys,x,[]).result.length,1)
  x.fill(0,Math.floor(.46*sampleRate),Math.floor(.53*sampleRate))
  assert.equal(verify([],keys,x,[]).result.length,2)
})
test('follow the actual phase of a long inner voice through a detector threshold loss',()=>{
  const pcm=Float32Array.from({length:sampleRate*2},(_,i)=>{
    const t=i/sampleRate
    return .15*wave(43,t)+(t<1.6?.2*wave(53,t)*Math.exp(-.65*t):0)
  })
  const out=stabilizeChords([note(53,0,.78)],pcm)
  assert.ok(endOf(out[0])>1.5 && endOf(out[0])<1.64)
})

test('late chord predictions share a measured entrance, a deliberately rolled key stays late',()=>{
  const pcm=Float32Array.from({length:sampleRate},(_,i)=>{
    const t=i/sampleRate
    return (t<.2?0:.24*wave(40,t)+.16*wave(55,t))+(t<.268?0:.21*wave(67,t))
  })
  const result=verify([], [note(40,.206,.6),note(55,.255,.5),note(67,.27,.4)],pcm,[]).result
  assert.ok(Math.abs(result.find(n=>n.pitchMidi===55).startTimeSeconds-.2)<.012)
  assert.ok(Math.abs(result.find(n=>n.pitchMidi===67).startTimeSeconds-.268)<.012)
})
test('a weak bass retrigger on a step needs actual support at the earlier pitch',()=>{
  const pcm=Float32Array.from({length:sampleRate},(_,i)=>{
    const t=i/sampleRate
    return .23*wave(t<.48?41:43,t)
  })
  const keys=[note(41,0,.48),{...note(41,.48,.21),confidence:.34},note(43,.48,.4)]
  assert.deepEqual(verify([],keys,pcm,[]).result.map(n=>n.pitchMidi),[41,43])
  for(let i=.48*sampleRate;i<sampleRate;i++) pcm[i]+=.125*wave(41,i/sampleRate)
  assert.equal(verify([],keys,pcm,[]).result.length,3)
})

import {evaluate} from './reference.mjs'
test('one-to-one scoring counts duplicate rows, offsets and opposite velocity contours',()=>{
  const keys=[note(60,0,.2),note(61,.25,.2),note(60,.5,.2)]
  keys.forEach((n,i)=>n.amplitude=.25+.2*i)
  const actual=keys.map(n=>({...n,amplitude:1-n.amplitude,durationSeconds:.23}))
  const score=evaluate(keys,[...actual,actual[2]])
  assert.equal(score.extra,1)
  assert.equal(score.offsetMs,30)
  assert.ok(score.velocityMAE>.2 && score.dynamics<-.99)
})

test('a quiet continuous chord partial under a loud upper voice needs several consistent frames',()=>{
  const hz=440*2**((55-69)/12)
  const chord=note(55,0,.65)
  for(const release of [.65,1.47]){
    const x=Float32Array.from({length:2*sampleRate},(_,i)=>{
      const t=i/sampleRate
      return .38*wave(77,t)+(t<release?.042*Math.exp(-.7*t)*Math.sin(2*Math.PI*hz*t):0)
    })
    assert.ok(Math.abs(endOf(stabilizeChords([chord],x)[0])-release)<.07)
  }
})

test('a coherent tuning offset follows the ensemble and a single accidental stays distinct',()=>{
  const melody=[62,66,67,69,70,69,65,64]
  const rate=sampleRate/4
  for(const shift of [-.36,.33]){
    const x=Float32Array.from({length:rate*4},(_,i)=>{
      const t=i/rate,j=Math.floor(t*2)
      const bend=(j===3?Math.sign(shift)*.26:0)
      return t%.5>.42?0:.24*wave(melody[j]+shift+bend,t)
    })
    assert.deepEqual(extractLead(x).map(n=>n.pitchMidi),melody)
  }
})

test('a weak ringing chord is one gesture across a long dropout under another instrument',()=>{
  const held=[note(53,.1,.7),{...note(53,1.23,.16),confidence:.4}]
  const pcm=Float32Array.from({length:2*sampleRate},(_,i)=>{
    const t=i/sampleRate
    return (t<.1?0:.38*wave(75,t)+.047*wave(53,t)*Math.exp(-.65*t))
  })
  assert.equal(verify([],held,pcm,[]).result.length,1)
  pcm.fill(0,sampleRate*.89,sampleRate*1.16)
  assert.equal(verify([],held,pcm,[]).result.length,2)
})

test('a chord emerging from silence preserves the rest and its deliberately late top key',()=>{
  const pcm=Float32Array.from({length:sampleRate},(_,i)=>{
    const t=i/sampleRate
    return (t<.21?0:.4*wave(36,t)+.1*wave(51,t)+.11*wave(55,t))+(t<.27?0:.28*wave(74,t))
  })
  const keys=[note(36,.212,.7),note(55,.241,.55),note(51,.257,.55),note(74,.272,.6)]
  const result=verify([],keys,pcm,[{time:.21,strength:12,noise:false}]).result
  assert.ok(result.every(n=>Math.abs(n.startTimeSeconds-(n.pitchMidi===74?.27:.21))<.014))
})

test('a dense, weak inner entrance aligns to its measured onset, including microphone fade-in',()=>{
  const pcm=Float32Array.from({length:sampleRate},(_,i)=>{
    const t=i/sampleRate
    return Math.max(0,Math.min(1,(t-.16)*110))*(.22*wave(34,t)+.12*wave(46,t)+.11*wave(50,t)+
      .11*wave(53,t)+.26*wave(70,t))
  })
  const keys=[34,46,50,53,70].map((p,i)=>note(p,[.167,.17,.198,.198,.167][i],.6)).sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const result=verify([],keys,pcm,[{time:.16,strength:14,noise:false}]).result
  assert.ok(result.every(n=>Math.abs(n.startTimeSeconds-.16)<.016))
})

import {compactReference} from '../src/analysis.ts'
test('the original verification channel retains an inverted recording and true rests',()=>{
  const x=Float32Array.from({length:sampleRate},(_,i)=>i<7500?.17*wave(69,i/sampleRate):0)
  const y=x.map(v=>-v)
  const ref=compactReference(x,y)
  assert.ok(ref.some(v=>v>4200))
  assert.ok(!ref.slice(3750).some(Boolean))
})
