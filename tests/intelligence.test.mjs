import test from 'node:test'
import assert from 'node:assert/strict'
import {verify} from '../src/analysis.ts'
import {endOf} from '../src/music.ts'
import {pianoLine} from '../src/pianoLine.ts'
import {engine,versionLabel} from '../src/versions.ts'
import {arrangement,defaults} from '../src/arrange.ts'
import {Scheduler} from '../src/scheduler.ts'
import {Transport} from '../src/transport.ts'
import {exercise,transfer} from './transfer.mjs'
import {verifyMidi} from './reference.mjs'
import * as timing from '../src/timing.ts'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const rate=22050
const key=(pitchMidi,startTimeSeconds,durationSeconds,confidence=.76)=>({
  pitchMidi,startTimeSeconds,durationSeconds,confidence,amplitude:.63
})
function mix(notes,detune=0){
  const x=new Float32Array(2*rate)
  for(const n of notes){
    const w=2*Math.PI*440*2**((n.pitchMidi+detune-69)/12)
    for(let i=0;i<n.durationSeconds*rate;i++){
      const t=i/rate
      x[Math.round(n.startTimeSeconds*rate)+i]+=n.amplitude*Math.sin(w*t)*
        Math.min(t/.008,1,(n.durationSeconds-t)/.014)*Math.exp(-.64*t)
    }
  }
  return x
}
const check=(notes,x)=>verify([],notes,x,[]).result

test('local key releases can be early or late under a sustained independent voice',()=>{
  for(const p of [39,56,72]) for(const error of [-.126,.084]){
    const target=key(p,.17,.65)
    const x=mix([target,key(65,.1,1.72)])
    const out=check([key(p,.17,.65+error)],x)
    assert.equal(out.length,1)
    assert.ok(Math.abs(endOf(out[0])-endOf(target))<.026,p+' release '+endOf(out[0]))
  }
})
test('tails stop before the rest, and a quiet repeated attack starts a new note',()=>{
  const a=key(48,.1,.42),b={...key(48,.66,.21),amplitude:.14}
  const out=check([a,b],mix([a,b,key(69,0,1.4)]))
  assert.equal(out.length,2)
  assert.ok(endOf(out[0])<.54 && out[1].startTimeSeconds>.64)
  assert.ok(endOf(out[1])<.89)
})
test('a detuned inner voice survives a detector split across a moving bass',()=>{
  const continuous=[key(56,.2,1.25),key(40,.2,.5),key(43,.7,.7)]
  const split=[key(56,.2,.48),key(56,.81,.62,.78)]
  const out=check(split,mix(continuous,.24))
  assert.equal(out.length,1)
  assert.ok(endOf(out[0])>1.41)
  assert.equal(check(split,mix(split,.24)).length,2)
})
test('continuous pitch wobble and separately attacked chromatic neighbors diverge',()=>{
  const phrase=Array.from({length:5},(_,i)=>({...key(69+i%2,.12+i*.15,.15,.91),
    center:69.47+(i%2)*.09,spread:.18,strength:.6,onsetDip:.91,lead:true}))
  const attacks=phrase.map(n=>({...n,onsetDip:.05,center:n.pitchMidi}))
  assert.equal(pianoLine([],phrase,'Natural').length,1)
  for(const mode of ['Natural','Faithful','Simplified'])assert.equal(pianoLine([],attacks,mode).length,5)
  assert.equal(pianoLine([],phrase.map(n=>({...n,center:n.pitchMidi})),'Natural').length,5)
})
test('repeated short vocal attacks do not disappear in Simplified',()=>{
  const edges=[key(65,.1,.44),key(66,.54,.11,.86),key(65,.65,.34)]
    .map(n=>({...n,center:n.pitchMidi,spread:.05,onsetDip:.015,lead:true,strength:.65}))
  assert.equal(pianoLine([],edges,'Simplified').length,3)
})
test('versioned recordings expose their old engine and preserve the surrounding version on a section edit',()=>{
  for(const mixed of [false,true]){
    const analysisVersion=mixed?17:18
    assert.ok(engine(mixed)>18)
    const s={analysisVersion,backing:mixed?new Blob():undefined}
    assert.match(versionLabel(s),new RegExp('v'+analysisVersion))
    assert.match(versionLabel({...s,section:[.1,.2]}),/refresh available/)
  }
})
test('seek warms pedal-held keys and scheduling preserves their offset, channel and lead',()=>{
  const notes=[{...key(64,.1,.28),lead:true,channel:1},key(49,.1,.14)]
  const song={notes,pedals:[{time:.12,channel:1,value:.72},{time:1,channel:1,value:0}],duration:2,beat:.5}
  const events=[]
  const scheduler=new Scheduler()
  try {
    scheduler.start({clock:()=>1,attack:(...args)=>events.push(args),release:()=>{}},song,.6,.5,2)
    assert.deepEqual(events.map(e=>[e[0],e[5],e[6],e[7]]),[[64,1,1,true]])
  }finally{scheduler.cancel()}
})
test('Natural respects the onset of each rolled note when shaping legato',()=>{
  const notes=[key(70,0,.48),key(40,.465,.31),key(72,.506,.3)]
  notes[0].lead=notes[2].lead=true
  const song={kind:'Audio',notes,beat:.5,duration:1}
  const out=arrangement(song,'Original','Both',true,{...defaults,natural:true})
  assert.ok(endOf(out.notes[0])>=.506)
  assert.equal(notes[0].durationSeconds,.48)
})

test('a descending drum transient cannot claim a separate key over the bass',()=>{
  for(const pitch of [42,44,46]){
    const bass=key(34,.1,.74),noise=key(pitch,.1,.19,.48)
    const x=mix([bass])
    const f=440*2**((pitch-69)/12)
    for(let i=0;i<.2*rate;i++){
      const t=i/rate
      x[Math.round(.1*rate)+i]+=.85*Math.exp(-23*t)*Math.sin(2*Math.PI*t*(f+12-235*t))
    }
    assert.deepEqual(check([bass,noise],x).map(n=>n.pitchMidi),[34])
    assert.equal(check([bass,noise],mix([bass,noise])).length,2)
    const quiet={...noise,amplitude:.054}
    assert.equal(check([quiet],mix([quiet,key(pitch+12,.1,.5)])).length,1)
  }
})
test('a held inner voice continues under a changed bass harmonic until its measured release',()=>{
  const note=key(57,.14,1.88)
  const x=mix([note,key(73,.1,1.8)])
  for(let i=0;i<rate;i++){
    const t=i/rate
    x[i]+=Math.sin(2*Math.PI*110*t)+.34*Math.sin(2*Math.PI*220*t+.8)
  }
  const out=check([key(57,.14,.8)],x)
  assert.ok(endOf(out[0])>1.93)
})
test('a seek into pedal sustain prefetches the actual Yamaha layer for its channel only',()=>{
  const warm=[],t=new Transport()
  const notes=[{...key(63,.1,.24),channel:1},key(43,.1,.25),{...key(68,.07,.06),channel:1}].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const song={notes,pedals:[{time:.18,channel:1,value:.87},{time:.96,channel:1,value:.24}],duration:3,beat:.55}
  try {
    t.load(song)
    t.connect({volume(){},prefetch:(p,v)=>warm.push([p,v])})
    warm.length=0
    t.seek(.65)
    assert.deepEqual(warm,[[63,.63]])
    warm.length=0
    t.seek(1.4)
    assert.deepEqual(warm,[])
  }finally{t.dispose()}
})

test('transfer fixtures round-trip every simultaneous channel and pitch within two milliseconds',async()=>{
  for(const spec of transfer){
    const score=exercise(spec)
    const original=structuredClone(score.notes)
    await verifyMidi(score)
    assert.deepEqual(score.notes,original)
  }
})

test('frame midpoint follows cadence only while the automatic audio clock advances',()=>{
  const f=new timing.DisplayClock()
  const t={song:{duration:8},playing:true,auto:true,speed:.5,time:1,mix:'Piano'}
  assert.equal(f.position(t,0),1)
  t.time+=.008
  assert.ok(Math.abs(f.position(t,16)-1.012)<1e-8)
  assert.equal(f.position(t,32),t.time)
  t.time+=.004
  assert.ok(Math.abs(f.position(t,40)-1.014)<1e-8)
  t.time=3
  assert.equal(f.position(t,1300),3)
  t.time=3.008;t.wait=true
  assert.equal(f.position(t,1316),t.time)
  t.time=3.016;t.wait=false;t.loop=true;t.loopRegion=[1,3.018]
  assert.ok(f.position(t,1332)<3.018)
  t.playing=false
  assert.equal(f.position(t,1348),t.time)
})

test('offline upgrades activate only after a complete shell and retain the previous lazy workers',async()=>{
  const scope='https://example.test/studio/',prefix='lumina:'+scope+':shell:'
  const files=new Map([[prefix+'expired',new Map()],[prefix+'old',new Map([[scope+'assets/old.js','old code']])],
    ['other-app',new Map()]])
  const listeners={},history=[],versions=[]
  const client={id:'studio-1',url:scope,postMessage:data=>versions.push(data.revision)}
  const clients=[client]
  let broken=true
  const caches={
    keys:async()=>[...files.keys()],
    match:async(key,{cacheName})=>files.get(cacheName)?.get(String(key)),
    delete:async k=>files.delete(k),
    open:async k=>{
      if(!files.has(k))files.set(k,new Map())
      return {
        addAll:async requests=>{
          assert.equal(requests[0].integrity,'sha256-expected')
          if(broken)throw Error('interrupted')
          files.get(k).set(requests[0].url,'new HTML')
          history.push('filled')
        },
        put:async(key,value)=>files.get(k).set(String(key),value),
        match:async key=>files.get(k).get(String(key))
      }
    }
  }
  const self={registration:{scope},addEventListener:(name,fn)=>listeners[name]=fn,
    skipWaiting:async()=>history.push('activate'),clients:{matchAll:async()=>clients,claim:async()=>history.push('claimed')}}
  runInNewContext(readFileSync('scripts/sw.js','utf8'),{self,caches,revision:'new',shell:{'index.html':'expected'},URL,Request,Response})
  const run=name=>new Promise((resolve,reject)=>listeners[name]({waitUntil:p=>p.then(resolve,reject)}))
  await assert.rejects(run('install'),/interrupted/)
  assert.deepEqual(history,[])
  assert.ok(!files.has(prefix+'new') && files.has(prefix+'old'))
  broken=false
  await run('install')
  await run('activate')
  assert.deepEqual(history,['filled','activate','claimed'])
  assert.ok(!files.has(prefix+'expired') && files.has('other-app'))
  let response
  listeners.fetch({request:new Request(scope+'assets/old.js'),respondWith:p=>response=p})
  assert.equal(await response,'old code')
  assert.deepEqual(versions,['new'])
  listeners.fetch({clientId:client.id,request:new Request(scope+'assets/old.js'),respondWith:p=>response=p})
  assert.equal(await response,'old code')
  listeners.fetch({request:{url:scope,mode:'navigate',method:'GET',headers:new Headers()},respondWith:p=>response=p})
  assert.equal(await response,'new HTML')
  await new Promise((resolve,reject)=>listeners.message({source:client,data:{type:'lumina:ready',revision:'new'},
    waitUntil:p=>p.then(resolve,reject)}))
  assert.ok(!files.has(prefix+'old') && files.has(prefix+'new') && files.has('other-app'))
})

test('sample loading follows the audio clock during a stalled canvas and stops on pause',ctx=>{
  ctx.mock.timers.enable({apis:['setInterval']})
  const t=new Transport(),warm=[]
  let now=7
  t.load({notes:[key(40,.1,.4),key(62,1.18,.2),key(67,1.76,.2),key(75,2.1,.45)],duration:3,beat:.5})
  t.connect({volume(){},clock:()=>now,attack(){},release(){},
    preloadSeconds:()=>1,prefetch:p=>warm.push(p)})
  try{
    t.setSpeed(1.25)
    t.play()
    assert.deepEqual(warm,[40,62])
    now+=.5
    ctx.mock.timers.tick(20)
    assert.deepEqual(warm,[40,62,67])
    t.pause()
    now+=.7
    ctx.mock.timers.tick(400)
    assert.deepEqual(warm,[40,62,67])
  }finally{t.dispose()}
})

test('a short loop never evicts its opening by queuing the following passage',()=>{
  const t=new Transport(),warm=[]
  t.load({notes:[key(39,.1,.3),key(60,.55,.2),key(65,.6,.25)],duration:2,beat:.5})
  t.connect({volume(){},clock:()=>7,attack(){},release(){},resetPhrase:()=>warm.length=0,
    preloadSeconds:()=>1.8,prefetch:p=>warm.push(p)})
  try{
    t.setSection([0,.55])
    t.play()
    assert.deepEqual(warm,[39])
  }finally{t.dispose()}
})
