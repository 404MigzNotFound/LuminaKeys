import test from 'node:test'
import assert from 'node:assert/strict'
import {backingVoices} from '../src/backing.ts'
import {compactReference} from '../src/analysis.ts'
import {reviewAttacks} from '../src/attacks.ts'
import {arrangement,defaults} from '../src/arrange.ts'
import {endOf} from '../src/music.ts'
import {rollMotion} from '../src/timing.ts'
import {Scheduler} from '../src/scheduler.ts'

const key=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.68)=>
  ({pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude:.58})
const record=fn=>Float32Array.from({length:44100},(_,i)=>fn(i/22050))
const wave=(p,t,h=1)=>Math.sin(2*Math.PI*440*2**((p-69)/12)*t*h)

test('a secondary moving fundamental requires a matching moving overtone and separate envelope',()=>{
  const lead=key(74,.2,.63,.94)
  const take=(partial,drift=.02)=>{
    let angle=0
    return compactReference(record(t=>{
      const time=t-.226
      angle+=2*Math.PI*440*2**((67-69)/12)*(1+drift*Math.sin(32*time))/22050
      const env=Math.max(0,Math.min(1,time/.017,(.43-time)/.02))
      return (t>.2 && t<.83?.32*wave(74,t):0)+.12*env*(Math.sin(angle)+partial*Math.sin(2*angle))
    }))
  }
  const mix=take(.78)
  const recovered=backingVoices([], [lead],mix)
  assert.deepEqual(recovered.map(n=>n.pitchMidi),[67])
  assert.ok(Math.abs(recovered[0].startTimeSeconds-.226)<.025)
  assert.ok(Math.abs(endOf(recovered[0])-.656)<.04)
  assert.deepEqual(backingVoices(recovered,[lead],mix),[])
  const late=new Int16Array(mix.length+5*11025)
  late.set(mix,5*11025)
  const later=[{...lead,startTimeSeconds:5.2}]
  assert.equal(backingVoices([],later,late).length,1)
  assert.deepEqual(backingVoices([key(67,.1,6)],later,late),[])
  assert.deepEqual(backingVoices([], [lead],take(0)),[])
  assert.deepEqual(backingVoices([], [lead],take(.8,0)),[])
})

test('a sustained bass splits only across an audible gap and phase reset in both signals',()=>{
  const mix=(gap,phase)=>record(t=>.09*wave(72,t)+
    (t<.75-gap?.35*wave(36,t):t>=.75?.35*wave(36,t+phase):0))
  const source=[key(36,.1,1.3),key(64,.75,.33)]
  const run=(x,y=x)=>reviewAttacks(structuredClone(source),x,compactReference(y)).filter(n=>n.pitchMidi===36)
  const repeated=mix(.09,.006)
  assert.deepEqual(run(repeated).map(n=>n.startTimeSeconds),[.1,.75])
  assert.equal(run(repeated,mix(0,0)).length,1)
  assert.equal(run(mix(.09,0)).length,1)
  assert.equal(run(mix(0,.006)).length,1)
})

test('a detector split in a release merges while two detached short attacks survive',()=>{
  const run=separate=>{
    const x=record(t=>t>.2 && t<(separate?.28:.337) || separate && t>.304 && t<.38?.3*wave(69,t):0)
    return reviewAttacks([key(69,.2,.1),key(69,.3,.08)],x,x)
  }
  assert.equal(run(false).length,1)
  assert.equal(run(true).length,2)
})

test('a phantom low key needs a rival bass and two independently detected partials',()=>{
  const play=(real,omit=false)=>{
    const x=record(t=>t<.3?0:.26*wave(36,t)+.18*wave(52,t)+.15*wave(59,t)+(real?.045*wave(40,t):0))
    const notes=[key(36,.3,.52),key(40,.3,.53),key(52,.3,1),...omit?[]:[key(59,.3,1)]]
    return reviewAttacks(notes,x,x).map(n=>n.pitchMidi)
  }
  assert.ok(!play(false).includes(40))
  assert.ok(play(true).includes(40))
  assert.ok(play(false,true).includes(40))
})

test('a phase-locked harmonic disappears but a doubled octave with an independent release survives',()=>{
  const run=long=>{
    const x=record(t=>t<.2?0:(t<.85?.34*wave(40,t):0)+(t<(long?1.2:.85)?.08*wave(52,t):0))
    return reviewAttacks([key(40,.2,.65),key(52,.2,long?1:.65)],x,x)
  }
  assert.equal(run(false).length,1)
  assert.equal(run(true).length,2)
})

test('Natural reassigns an inner key across a held bass without changing the score or a manual hand',()=>{
  const song={kind:'Audio',duration:2,beat:.5,notes:[key(40,.1,1.2),key(55,.31,.6),{...key(65,.31,.65),lead:true,hand:'Right'}]}
  const render=()=>arrangement(song,'Original','Both',true,{...defaults,natural:true}).notes
  assert.deepEqual(render().map(n=>n.pitchMidi),[40,55,65])
  assert.equal(render()[1].hand,'Right')
  assert.equal(song.notes[1].hand,undefined)
  song.notes[1].hand='Left'
  assert.equal(render()[1].hand,'Left')
})

test('a repeated running piano clock can coast briefly, media and stopped clocks cannot',()=>{
  assert.equal(rollMotion(0,120,1,false,true,true),'hold')
  assert.equal(rollMotion(0,120,1,true,true,true),'reset')
  assert.equal(rollMotion(0,120,1,false,true,false),'reset')
  assert.equal(rollMotion(0,185,1,false,true,true),'reset')
})

test('sliced chord dispatch preserves deadlines and cancels the old queue on seek',t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  const scheduler=new Scheduler(),heard=[]
  let at=0
  t.mock.method(performance,'now',()=>at)
  const piano={clock:()=>1,scheduleAhead:{min:.8,max:1.2},release(){},
    attack(p,v,m,time){heard.push([p,time]);at+=4}}
  const song={notes:[key(51,.3,.1),key(54,.3,.1),key(58,.3,.1)]}
  try{
    scheduler.start(piano,song,0,1,1)
    assert.equal(heard.length,1)
    scheduler.cancel()
    t.mock.timers.tick(5)
    assert.equal(heard.length,1)
    scheduler.start(piano,song,0,1,1)
    t.mock.timers.tick(10)
    assert.deepEqual(heard.slice(1),[51,54,58].map(p=>[p,1.312]))
  }finally{scheduler.cancel()}
})

test('strict matching counts each attack once and reports pooled, macro and worst scores separately',async()=>{
  const {summary,evaluate}=await import('./reference.mjs')
  const rows=[[key(60,0,.2)],[key(60,0,.2),key(64,.2,.2),key(69,.4,.2)]].map((notes,i)=>{
    const actual=i ? notes : [key(60,.065,.2),key(60,.07,.2)]
    const score=tolerance=>{
      const part=evaluate(notes,actual,tolerance)
      return {full:part,natural:part,bass:part,melody:part}
    }
    return {style:'study-'+i,genre:'Piano',chordCount:i+1,chordLabel:i,ms:2+i,strict:score(.05),...score(.09)}
  })
  const result=summary(rows)
  const {ms50,ms90}=result.all
  assert.equal(ms90.full.hits,4)
  assert.equal(ms90.full.falsePositive,1)
  assert.equal(ms50.full.hits,3)
  assert.equal(ms50.full.falsePositive,2)
  assert.equal(ms50.full.falseNegative,1)
  assert.equal(ms50.full.worst.style,'study-0')
  assert.equal(ms50.full.macro.f1,.5)
  assert.equal(ms50.full.pooled.f1,6/9)
  assert.equal(result.byGenre.Piano.chordAccuracy,2/3)
})

test('a held inner partial crossing a new bass needs continuous support in both signals',()=>{
  for(const dominant of [false,true]){
    const mix=(reset=0,gap=0)=>record(t=>{
      const stroke=dominant ? .42*wave(33,t)+.34*wave(33,t+.001,3) :
        .32*wave(33,t)+.12*wave(33,t,3)
      const bass=t>.8?stroke:0
      const at=t<.8?t:t+reset
      const held=t>.8-gap && t<.8?0:.24*wave(52,at)+.095*wave(52,at,3)
      return bass+held*Math.exp(-t*.35)
    })
    const run=(x,y=x,other=false)=>{
      const keys=[key(52,.17,.61),key(33,.8,.57),key(52,.8,.5)]
      if(other)keys.push(key(71,.52,.8))
      return reviewAttacks(keys,x,compactReference(y)).filter(n=>n.pitchMidi===52)
    }
    const held=mix()
    const joined=run(held)
    assert.equal(joined.length,1)
    assert.ok(Math.abs(endOf(joined[0])-1.3)<.001)
    assert.equal(run(held,mix(.001)).length,2)
    assert.equal(run(mix(0,.07)).length,2)
    assert.equal(run(held,held,true).length,2)
  }
})

test('after a burst of stalled polls, keep enough queued audio for the next long frame',t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  const scheduler=new Scheduler(),queued=[]
  let now=0
  const piano={clock:()=>now,scheduleAhead:{min:.8,max:1.4},release(){},
    attack(p,v,m,time){queued.push(time-now)}}
  const tick=dt=>{now+=dt;t.mock.timers.tick(20)}
  try{
    scheduler.start(piano,{notes:[key(48,4.5,.3),key(60,4.5,.3)]},0,1,6)
    tick(.15)
    tick(.15)
    for(let i=0;i<165;i++)tick(.02)
    tick(1.05)
    assert.equal(queued.length,2)
    assert.ok(queued.every(lead=>lead>.9))
  }finally{scheduler.cancel()}
})

test('a delayed comparison can renew its deadline only with newly recorded PCM',async()=>{
  const {readFile}=await import('node:fs/promises')
  const {runInNewContext}=await import('node:vm')
  const source=await readFile(new URL('../src/capture.js',import.meta.url),'utf8')
  let Capture
  const messages=[]
  const context={sampleRate:1024,AudioWorkletProcessor:class{
    port={postMessage:data=>messages.push(data)}
  },registerProcessor:(_,value)=>{Capture=value}}
  runInNewContext(source,context)
  for(const progress of [true,false]){
    messages.length=0
    const recorder=new Capture({processorOptions:{start:.25,duration:2.5,progress}})
    for(let i=0;i<22;i++){
      context.currentFrame=i*128
      const block=new Float32Array(128).fill(i)
      assert.equal(recorder.process([[block]],[[block]]),i<21)
    }
    const samples=messages.pop()
    assert.deepEqual(messages,progress?[1024,2048]:[])
    assert.equal(samples.length,2560)
    assert.equal(samples[0],2)
    assert.equal(samples.at(-1),21)
  }
})
