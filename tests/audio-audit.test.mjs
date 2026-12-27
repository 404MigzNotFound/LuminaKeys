import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AudioTranscriber } from '../src/audioTranscriber.ts'
import { downsampleVoice, residual, addLead } from '../src/lead.ts'
import { separate } from '../src/stems.ts'
import { joinWindow, refine, stabilizeChords, stereoEvidence, sampleRate as rate } from '../src/transcription.ts'
import { arrange, beatOf, keyOf, withLead } from '../src/arrange.ts'
import { endOf, songFromNotes } from '../src/music.ts'
import { targetsFor } from '../src/practice.ts'
import { Transport } from '../src/transport.ts'

const note=(pitchMidi,startTimeSeconds,durationSeconds=.25,amplitude=.65)=>
  ({pitchMidi,startTimeSeconds,durationSeconds,amplitude})
const lead=(...args)=>({...note(...args),lead:true,confidence:.91,hand:'Right'})
const detection=(...args)=>({...note(...args),peak:.84,onset:.8})
const score=notes=>songFromNotes('Studio fixture','',notes,5,60/105,'Audio')
const wave=(hz,t)=>Math.sin(2*Math.PI*hz*t)
const channel=(x,sampleRate=rate)=>({numberOfChannels:1,length:x.length,getChannelData:()=>x,sampleRate})

test('the tracker rejects mismatched timebases and suppresses cymbal aliases',()=>{
  const signal=hz=>Float32Array.from({length:rate},(_,i)=>wave(hz,i/rate))
  const db=signal(277.18)
  assert.throws(()=>residual(channel(db,48000),channel(db)),/22050/)
  assert.ok(residual(channel(db),channel(db)).every(x=>x===0))
  const rms=x=>Math.sqrt(x.slice(50,-50).reduce((s,v)=>s+v*v,0)/x.length)
  const level=rms(downsampleVoice(db))
  assert.ok(level>.65)
  assert.ok(rms(downsampleVoice(signal(rate/4-277.18)))<level*.001)
})

test('a partial final block keeps stereo length and mask overshoot cannot boost the bed',async()=>{
  const x=Float32Array.from({length:70123},(_,i)=>.25*wave(311,i/44100))
  const wav=await separate(x,x,async input=>new Float32Array(input.length).fill(1.2),()=>{},128)
  const view=new DataView(wav)
  assert.equal(view.getUint32(24,true),44100)
  assert.equal(view.byteLength,44+x.length*4)
  for(const i of [42,65535,65536,x.length-1])
    assert.ok(Math.abs(x[i]-view.getInt16(44+i*4,true)/32767)<.00005)
  await assert.rejects(separate(x,x,async input=>input.fill(NaN),()=>{},128),/mask/)
})

test('a fresh upload rejects the previous request, even if its worker replies late',async ctx=>{
  const workers=[]
  const replace=(key,value)=>{
    const original=globalThis[key]
    globalThis[key]=value
    ctx.after(()=>{ if(original===undefined) delete globalThis[key]; else globalThis[key]=original })
  }
  replace('document',{baseURI:'https://example.org/'})
  replace('Worker',class {
    constructor(){ workers.push(this) }
    postMessage(){}
    terminate(){ this.closed=true }
  })
  const t=new AudioTranscriber()
  t.decode=async ()=>({...channel(new Float32Array(rate)),duration:1})
  const upload=()=>t.transcribe(new File(['abc'],'test.wav'),()=>{},false)
  const prior=assert.rejects(upload(),{name:'AbortError'})
  await new Promise(resolve=>setImmediate(resolve))
  const next=upload()
  await prior
  assert.ok(workers[0].closed)
  workers[0].onerror()
  workers[1].onmessage({data:{notes:[note(61,.1)],beat:.57}})
  assert.equal((await next).notes[0].pitchMidi,61)
  assert.ok(workers[1].closed)
  const failed=assert.rejects(upload(),/Basic Pitch/)
  await new Promise(resolve=>setImmediate(resolve))
  workers.at(-1).onmessageerror()
  await failed
  assert.ok(workers.at(-1).closed)
})

test('unison matching is one-to-one and does not erase a real semitone or a repeated attack',()=>{
  const bed=[note(37,0),note(59,0,.4),{...note(57,.01,.09,.26),confidence:.39},
    note(58,.09,.2),note(58,.15,.2),note(61,.5,.06)]
  const copy=structuredClone(bed)
  const notes=addLead(bed,[lead(58,0,.21),lead(61,.6,.21)])
  assert.deepEqual(notes.map(n=>n.pitchMidi),[37,58,59,58,61,61])
  assert.equal(notes[1].durationSeconds,.15)
  assert.equal(notes[1].lead,true)
  assert.deepEqual(bed,copy)
  assert.deepEqual(withLead({...score(notes),accompaniment:bed},false).notes,copy)
})

test('a held chord survives a false split but real triplet attacks stay distinct',()=>{
  const pitches=[49,53,56]
  const fragments=[.1,.2,.3].flatMap(at=>pitches.map(m=>detection(m,at,.1)))
  const audio=reattack=>Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate
    const gain=reattack ? Math.exp(-19*(i%2205)/rate) : Math.exp(-t)
    return gain*pitches.reduce((s,p)=>s+.17*wave(440*2**((p-69)/12),t),0)
  })
  const held=refine(fragments,audio(false),true)
  assert.deepEqual(held.map(n=>n.pitchMidi),pitches)
  assert.ok(held.every(n=>Math.abs(endOf(n)-.4)<1e-4))
  assert.equal(keyOf(held),'D♭ major')
  assert.equal(keyOf([49,52,56].map(p=>note(p,0))),'C♯ minor')
  assert.equal(refine(fragments,audio(true),true).length,9)
  for(const pattern of [[0,2/3],[0,1/3,2/3]]) {
    const swing=Array.from({length:38},(_,i)=>pattern.map(f=>note(61,(i+f)*60/105))).flat()
    assert.equal(Math.round(60/beatOf(swing)),105)
  }
})

test('a strong broadband transient still needs pitched support',()=>{
  let seed=1
  const brush=Float32Array.from({length:rate},(_,i)=>{
    seed=seed*16807%2147483647
    return (.5-seed/2147483647)*Math.exp(-Math.max(0,i-4410)/500)
  })
  const key=detection(74,.2,.086)
  assert.deepEqual(refine([key],brush,true),[])
  for(let i=4410;i<6300;i++) brush[i]+=.18*wave(587.33,i/rate)
  assert.equal(refine([key],brush,true).length,1)
})

test('window seam continuation extends a sustain but a fresh onset is independent',()=>{
  const prior=detection(65,29.7,.32)
  assert.equal(joinWindow(prior,{...detection(65,30.018,.4),onset:.28},30,28),true)
  assert.ok(Math.abs(endOf(prior)-30.418)<.0001)
  assert.equal(joinWindow(prior,detection(65,30.025),30,28),false)
})

test('compact lanes preserve the next strike of either folded source',()=>{
  for(const repeat of [25,37]) {
    const events=[note(25,0),note(37,.01),note(repeat,.056)]
    const compact=targetsFor(events)
    assert.equal(compact.length,2)
    assert.equal(endOf(compact[0]),.056)
    assert.equal(targetsFor(events,true).length,3)
  }
})

test('bass and lead reductions keep a walking bass and one uninterrupted crossing melody',()=>{
  const bass=[36,37,39,41,42,43].map((p,i)=>note(p,i*.57,.6))
  const line=[61,60,58,60,61,63].map((p,i)=>lead(p,i*.57,.48))
  const bed=[...bass,...bass.flatMap(n=>[note(53,n.startTimeSeconds+.11),note(68,n.startTimeSeconds+.22)])]
    .sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
  const song={...score(addLead(bed,line)),accompaniment:bed,vocalLine:line}
  const before=structuredClone(song)
  const pitches=ns=>ns.map(n=>n.pitchMidi)
  assert.equal(arrange(song,'Original','Both').notes.length,bed.length+line.length)
  assert.deepEqual(pitches(arrange(song,'Beginner','Both').notes),pitches(line))
  const middle=arrange(song,'Intermediate','Both').notes
  for(const [side,reference] of [['Left',bass],['Right',line]]) {
    const notes=middle.filter(n=>n.hand===side)
    assert.deepEqual(pitches(notes),pitches(reference))
    assert.ok(notes.every((n,i)=>n.durationSeconds>0 && (!i || endOf(notes[i-1])<=n.startTimeSeconds)))
  }
  assert.deepEqual(song,before)
})

test('a frozen Web Audio clock holds the roll and scoring despite a delayed draw',()=>{
  const t=new Transport()
  let now=10
  t.connect({volume(){},attack(){},release(){},clock:()=>now})
  t.load(score([note(61,.2)]))
  t.setCoach(true)
  try {
    t.play(1000)
    t.tick(2000)
    assert.equal(t.time,0)
    now+=.212
    t.tick(2020)
    assert.ok(Math.abs(t.time-.2)<1e-6)
    t.press('key',61,.7,2020)
    assert.equal(t.coach.correct,1)
  } finally { t.dispose() }
})

test('Both restores piano and ignores stale media rejection, current decode failure falls back',async ctx=>{
  const previous=globalThis.Audio
  const reject=[]
  let player
  globalThis.Audio=class {
    constructor(src){this.src=src;player=this}
    play(){return new Promise((_,fail)=>reject.push(fail))}
    pause(){}
    load(){}
    removeAttribute(){}
  }
  ctx.after(()=>{ if(previous)globalThis.Audio=previous;else delete globalThis.Audio })
  const t=new Transport()
  t.load({...score([note(61,.2)]),backing:new Blob(['stem'])})
  try {
    t.setAuto(false)
    t.setMix('Instruments')
    t.play()
    t.setMix('Both')
    assert.equal(t.auto,true)
    assert.equal(reject.length,1)
    t.seek(.3)
    reject[0](new Error('old request'))
    await Promise.resolve()
    assert.equal(t.mix,'Both')
    player.onerror()
    assert.equal(t.mix,'Piano')
    assert.equal(t.playing,true)
  } finally { t.dispose() }
})

test('an octave moving in lockstep with the bass is filtered only with matching decay',()=>{
  const pair=[note(43,0,.89),note(55,0,.89)]
  const audio=independent=>Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate
    return .3*(wave(98,t)*Math.exp(-1.3*t)+.27*wave(196,t)*Math.exp(-(independent?2.7:1.3)*t))
  })
  assert.deepEqual(stabilizeChords(pair,audio(false)),[pair[0]])
  assert.deepEqual(stabilizeChords(pair,audio(true)),pair)
})

test('a delayed upper chord fragment rejoins only across a continuous tone',()=>{
  const pair=[note(74,0,.5),note(74,.585,.32)]
  const audio=rest=>Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate
    return rest && t>=.5 && t<.585 ? 0 : .3*wave(587.33,t)*Math.exp(-2*t)
  })
  assert.equal(stabilizeChords(pair,audio(false)).length,1)
  assert.deepEqual(stabilizeChords(pair,audio(true)),pair)
})

test('review retains previously recovered lead when the original file is missing',async()=>{
  const converter=new AudioTranscriber()
  const voice=lead(61,.2)
  const song={...score([note(39,0),voice]),backing:new Blob(['bed']),bassReviewed:true,leadVersion:4}
  converter.decode=async()=>channel(new Float32Array(rate))
  const updated=await converter.reviewSaved(song)
  assert.deepEqual(updated.vocalLine,[voice])
  assert.equal(updated.notes.length,2)
})

test('stereo difference corroborates a held side tone through a separator dip',()=>{
  const pair=[note(60,0,.22),note(60,.22,.23)]
  const bed=Float32Array.from({length:rate},(_,i)=>.19*wave(261.63,i/rate))
  const mask=Float32Array.from(bed,(s,i)=>i<.22*rate ? s*.2 : s)
  const center=Float32Array.from(bed,(_,i)=>.36*wave(320,i/rate))
  const left=Float32Array.from(bed,(s,i)=>s+center[i])
  const side=stereoEvidence(left,center)
  assert.equal(stereoEvidence(left,left),undefined)
  assert.equal(stabilizeChords(pair,mask).length,2)
  assert.equal(stabilizeChords(pair,mask,false,side).length,1)
  assert.equal(stabilizeChords(pair,mask,false,mask).length,2)
})
