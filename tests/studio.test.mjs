import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Transport } from '../src/transport.ts'
import { demos, endOf, keyboardPitch, nameOf, pianoPitch, songFromNotes } from '../src/music.ts'
import { geometry } from '../src/roll.ts'
import { detectChord } from '../src/listener.ts'

const score = (rows, length = 2) => songFromNotes('Fixture', 'Test',
  rows.map(([pitchMidi, startTimeSeconds, durationSeconds]) =>
    ({ pitchMidi, startTimeSeconds, durationSeconds, amplitude: .6 })), length, .5)

function instrument() {
  const t = new Transport(), events = []
  t.connect({
    attack: (p, v, manual) => events.push([manual ? 'manual' : 'auto', p, v]),
    release: (p, manual) => events.push([manual ? 'up' : 'end', p]),
    volume: () => {},
  })
  return { t, events }
}

test('demos are ordered and bounded, keyboard geometry covers C2 to C7', () => {
  for (const demo of demos) {
    assert.ok(demo.notes.length >= 28)
    demo.notes.forEach((n, i) => {
      assert.ok(n.startTimeSeconds >= (demo.notes[i-1]?.startTimeSeconds ?? 0))
      assert.ok(n.durationSeconds > 0 && endOf(n) <= demo.duration)
      assert.ok(n.pitchMidi >= 36 && n.pitchMidi <= 96)
    })
  }
  const keys = geometry(1224)
  assert.equal(keys.length, 61)
  assert.equal(keys.filter(k => !k.black).length, 36)
  assert.equal(keys.at(-1).x + keys.at(-1).w, 1224)
  assert.equal(nameOf(keys[0].midi), 'C2')
  assert.equal(nameOf(keys.at(-1).midi), 'C7')
  assert.equal(nameOf(63), 'D#4')
  assert.equal(pianoPitch(21), 45)
  assert.equal(pianoPitch(108), 96)
  for (let m = 36; m <= 96; m++) {
    const available = [3, 4, 5, 6, 7].some(o =>
      [...'zsxdcvgbhnjmq2w3er5t6y7u'].some(k => keyboardPitch(k, o) === m))
    assert.ok(available, nameOf(m))
  }
})

test('wait requires the full chord and a fresh attack on the next beat', () => {
  const { t, events } = instrument()
  t.load(score([[60, .2, .2], [64, .23, .2], [60, .6, .5]]))
  t.setWait(true)
  t.play(0)
  t.tick(5000)
  assert.equal(t.time, .2)
  assert.deepEqual([...t.pending], [60, 64])
  t.press('wrong', 61, .4, 6000)
  t.press('first', 60, .4, 6100)
  t.tick(8000)
  assert.equal(t.time, .2)
  t.press('second', 64, .5, 8100)
  t.tick(8600)
  assert.equal(t.time, .6)
  assert.deepEqual([...t.pending], [60])
  assert.ok(!events.some(([type]) => type === 'auto'))
  t.release('first')
  t.press('first', 60, .7, 8800)
  t.tick(9000)
  assert.equal(t.time, .8)
  t.clearHands()
  assert.equal(t.held.size, 0)
})

test('seek and pause clear voices, resume restores sustains and honors speed', () => {
  const { t, events } = instrument()
  t.load(score([[60, 0, 1], [63, 1, .5]]))
  t.setSpeed(.25)
  t.play(100)
  t.tick(1100)
  assert.equal(t.time, .25)
  t.pause()
  t.tick(2100)
  assert.equal(t.time, .25)
  t.play(3100)
  t.seek(1, 3400)
  assert.deepEqual(events.map(e => e[0]), ['auto', 'end', 'auto', 'end', 'auto'])
  t.setAuto(false)
  t.tick(8000)
  assert.equal(t.playing, false)
  assert.equal(t.time, 2)
  assert.deepEqual(events.at(-1), ['end', 63])
  t.setSpeed(2)
  assert.equal(t.speed, 1.25)
  t.loop = true
  t.play(9000)
  t.tick(11000)
  assert.equal(t.time, 0)
  assert.equal(t.playing, true)
})

test('multi-touch releases a pitch only after the final source lifts', () => {
  const { t, events } = instrument()
  t.press('midi:1', 60)
  t.press('pointer:1', 60)
  t.release('pointer:1')
  assert.equal(events.length, 1)
  t.clearHands('midi:')
  assert.deepEqual(events.at(-1), ['up', 60])
})

test('spectral detector rejects noise floor and weaker harmonic peaks', () => {
  const spectrum = new Float32Array(4096).fill(-90)
  assert.equal(detectChord(spectrum, 48000).size, 0)
  for (const [hz, level] of [[440, -18], [523.25, -22], [880, -26], [760, -69]]) {
    spectrum[Math.round(hz * 8192 / 48000)] = level
  }
  assert.deepEqual([...detectChord(spectrum, 48000).keys()], [69, 72])
})

import { arrange, beatOf, clean, keyOf, lessons } from '../src/arrange.ts'
import { Coach } from '../src/practice.ts'

test('transcription suppresses short artifacts, merges tails, estimates tempo and key', () => {
  const input = score([[60,0,.01],[60,.2,.4],[60,.23,.64],[64,.7,.3],[67,1.2,.35],[60,1.7,.3]])
  const result = clean(input.notes)
  assert.equal(result.length,4)
  assert.ok(Math.abs(result[0].durationSeconds - .67) < 1e-7)
  assert.equal(beatOf(result), .5)
  assert.equal(keyOf(result),'C major')
  assert.equal(input.notes[1].durationSeconds, .4)
})

test('arrangements preserve the full score, split chords and suggest fingers', () => {
  const piece = score([[48,0,.4],[52,0,.3],[63,0,.4],[67,0,.4],[74,.6,.3]])
  piece.kind = 'Audio'
  const middle = arrange(piece,'Intermediate','Both')
  assert.deepEqual(middle.notes.map(n=>n.pitchMidi),[48,67,74])
  assert.deepEqual(arrange(piece,'Beginner','Right').notes.map(n=>n.pitchMidi),[67,74])
  assert.equal(arrange(piece,'Original','Left').notes.length,2)
  assert.equal(piece.notes.length,5)
  for(const song of lessons) for(const n of arrange(song,'Original','Both').notes) {
    assert.ok(n.finger >= 1 && n.finger <= 5)
  }
})

test('a hit consumes one note, a wrong key or unattended note is a miss', () => {
  const coach = new Coach()
  const { notes } = score([[60,.3,.25],[61,.6,.2],[62,1,.5],[63,1.4,.5],[64,1.8,.12]])
  for (const [pitch,time,label] of [[60,.17,'Early'],[61,.6,'Perfect'],[62,1.09,'Good'],[63,1.6,'Late'],[63,1.61,'Miss']]) {
    coach.strike(notes,pitch,time,1,100,false)
    assert.equal(coach.grade,label)
  }
  coach.advance(notes,2,1,200,true)
  assert.deepEqual([coach.correct,coach.errors,coach.accuracy],[4,2,67])
})

test('A/B loops, score completion, automatic progression and two pedal sources', () => {
  const t = new Transport()
  t.load(score([[60,.2,.15],[62,.4,.15],[64,.6,.15],[65,1.2,.1]]))
  t.pedal('space',true)
  t.pedal('midi:cc64',true)
  t.press('kbd:a',55)
  t.release('kbd:a')
  assert.ok(t.trails.has(55))
  t.pedal('space',false)
  assert.equal(t.sustain,true)
  t.clearHands('midi:')
  assert.equal(t.sustain,false)
  assert.equal(t.trails.size,0)
  t.setCoach(true)
  t.setSection([.2,1])
  t.autoSpeed = true
  let summary
  t.onTake = (_,s) => { summary = s }
  t.play(1000)
  for (const [m,now] of [[60,1000],[62,1200],[64,1400]]) {
    t.tick(now)
    t.press('key',m,.7,now)
    t.release('key')
  }
  t.tick(1900)
  assert.equal(t.time,.2)
  assert.equal(t.speed,1)
  // A second clean pass earns the increase, even on a short A/B loop.
  for (const [m,now] of [[60,1900],[62,2100],[64,2300]]) {
    t.tick(now)
    t.press('key',m,.7,now)
    t.release('key')
  }
  t.tick(2800)
  assert.equal(t.speed,1.05)
  assert.equal(summary.accuracy,100)
  assert.equal(summary.completed,false)
})

test('microphone coach advances wait mode without echoing detected notes', () => {
  const {t,events}=instrument()
  t.load(score([[57,0,.5],[60,0,.5],[65,1,.2]]))
  t.setWait(true)
  t.setEar(true)
  t.play(100)
  t.press('ear:57',57,.7,400)
  t.press('ear:60',60,.7,450)
  t.tick(650)
  assert.equal(t.time,.2)
  assert.equal(t.coach.correct,2)
  assert.equal(events.length,0)
  t.setEar(false)
  assert.equal(t.held.size,0)
})

test('a rolled chord at quarter speed earns credit for each wait-mode key', () => {
  const { t } = instrument()
  t.load(score([[60,0,.3],[64,.06,.3]]))
  t.setSpeed(.25)
  t.setWait(true)
  t.play(100)
  t.press('C',60,.7,110)
  t.press('E',64,.7,140)
  assert.equal(t.pending.size,0)
  assert.equal(t.coach.correct,2)
  assert.equal(t.coach.errors,0)
})

import { melody } from '../src/arrange.ts'
import { candidate, frameTime, monoForPitch, refine, stabilizeBass } from '../src/transcription.ts'

test('stereo phase cancellation, silence and window timing are handled before transcription', () => {
  const samples = Float32Array.from({length:16000},(_,i)=>Math.sin(i*.1)*.25)
  const opposing = samples.map(v=>-v)
  const mono = monoForPitch(samples,opposing)
  assert.ok(mono.some(v=>Math.abs(v)>.5))
  assert.equal(monoForPitch(new Float32Array(4096)).every(v=>!v),true)
  assert.equal(frameTime(142*15),36164*15/22050)
  const frames = Array.from({length:10},()=>new Array(88).fill(.7))
  const first = candidate({startFrame:0,durationFrames:9,amplitude:.7,pitchMidi:60},frames,frames,-.01,.08)
  assert.equal(first.startTimeSeconds,0)
  assert.equal(first.durationSeconds,.08)
})

test('overtones and weak tails are filtered without deleting strong octave doublings or reattacks', () => {
  const pcm = Float32Array.from({length:22050},(_,i)=>Math.sin(2*Math.PI*220*i/22050))
  const note = (pitchMidi,startTimeSeconds,durationSeconds,amplitude,onset) =>
    ({pitchMidi,startTimeSeconds,durationSeconds,amplitude,peak:amplitude+.03,onset})
  const found = refine([note(57,0,.32,.85,.8),note(69,0,.19,.32,.18),note(57,.34,.24,.48,.1),
    note(57,.6,.3,.7,.9),note(69,.6,.25,.65,.85)],pcm)
  assert.deepEqual(found.map(n=>n.pitchMidi),[57,57,69])
  assert.ok(found[0].durationSeconds > .55)
  assert.deepEqual(refine([note(60,.2,.28,.7,.7)],new Float32Array(22050)),[])
})

test('melody follows the moving line past bass pulses and stray high notes, without altering the source', () => {
  const n = (pitchMidi,startTimeSeconds,durationSeconds,amplitude) =>
    ({pitchMidi,startTimeSeconds,durationSeconds,amplitude})
  const notes = [60,62,64,65,67].flatMap((m,i)=>[
    n(42,i*.5,.23,.76),n(m,i*.5,.7,.69),n(92,.015+i*.5,.09,.35),n(42,i*.5+.22,.12,.54)])
  const before = structuredClone(notes)
  const lead = melody(notes,.5,'Both')
  assert.deepEqual(lead.map(n=>n.pitchMidi),[60,62,64,65,67])
  assert.ok(lead.every((n,i)=>!i || endOf(lead[i-1])<=n.startTimeSeconds))
  assert.deepEqual(notes,before)
  const audio = {...score([]),kind:'Audio',notes,beat:.5}
  assert.deepEqual(arrange(audio,'Beginner','Both').notes.map(n=>n.pitchMidi),[60,62,64,65,67])
  assert.equal(arrange(audio,'Original','Both').notes.length,notes.length)
})

test('old uploads and edits play piano notes at the original octave without opening the source file', () => {
  const { t, events } = instrument()
  for (const kind of ['Audio','Edit']) {
    const audio = {...score([[28,0,.35],[40,0,.35],[100,.4,.2]]),kind,source:new Blob(['original'])}
    t.load(audio)
    t.play(100)
    t.tick(500)
    t.pause()
    assert.deepEqual(events.splice(0).filter(row=>row[0]==='auto').map(row=>row[1]),[28,40,100])
  }
})

test('a stable overtone is discarded, an independently ending octave is preserved', () => {
  const voice = (sustain) => Float32Array.from({length:22050},(_,i)=>{
    const phase = i*2*Math.PI*220/22050
    return Math.sin(phase)+(sustain || i<3528 ? .32*Math.sin(phase*2) : 0)
  })
  const candidates = [57,69].map((pitchMidi,i)=>({
    pitchMidi,startTimeSeconds:0,durationSeconds:i ? .16 : .97,amplitude:.54,peak:.7,onset:.55
  }))
  assert.deepEqual(refine(candidates,voice(true)).map(n=>n.pitchMidi),[57])
  assert.deepEqual(refine(candidates,voice(false)).map(n=>n.pitchMidi),[57,69])
})

import { separate, rate } from '../src/stems.ts'

test('stereo overlap-add preserves bass, treble, timing and the last partial block', async () => {
  const n=rate*2+91
  const left=Float32Array.from({length:n},(_,i)=>.32*Math.cos(2*Math.PI*i*55/rate))
  const right=Float32Array.from({length:n},(_,i)=>.1*Math.cos(2*Math.PI*i*15100/rate))
  const updates=[]
  const wav = await separate(left,right, async (input,frames)=>{
    assert.equal(input.length,2*frames*1024)
    return input.fill(1)
  },value=>updates.push(value),128)
  assert.ok(updates.length>1 && updates.at(-1)===1)
  assert.equal(wav.byteLength,44+n*4)
  const view=new DataView(wav)
  for (let i=0;i<n;i++) {
    assert.ok(Math.abs(view.getInt16(44+i*4,true)/32767-left[i])<.00005)
    assert.ok(Math.abs(view.getInt16(46+i*4,true)/32767-right[i])<.00005)
  }
  const silent=await separate(left,right,async input=>input.fill(0),()=>{})
  assert.ok(new Uint8Array(silent,44).every(x=>x===0))
})

test('missing backing never routes an earlier upload to a media element', () => {
  const {t,events}=instrument()
  const song={...score([[40,0,.6],[60,0,.6],[64,0,.6],[67,0,.6]]),kind:'Audio',source:new Blob(['song'])}
  t.load(arrange(song,'Original','Both'))
  t.setMix('Instruments')
  assert.equal(t.mix,'Piano')
  t.play(0)
  assert.deepEqual(events.filter(e=>e[0]==='auto').map(e=>e[1]),[40,60,64,67])
})

test('a sustained bass survives chord transients without four false hammer strikes',()=>{
  const rate=22050, pitch=30, hz=440*2**((pitch-69)/12)
  const pcm=Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate
    if (t>=.64 && t<.71) return 0
    return .4*Math.sin(2*Math.PI*hz*t)*Math.exp(-t)+
      (t>=.24 ? .3*Math.cos(2*Math.PI*523.25*t):0)
  })
  const notes=score([[pitch,.1,.12],[pitch,.24,.096],[72,.24,.38],[pitch,.34,.16],
    [pitch,.5,.14],[pitch,.71,.11]]).notes
  const original=structuredClone(notes)
  const fixed=stabilizeBass(notes,pcm)
  assert.deepEqual(fixed.map(n=>n.pitchMidi),[pitch,72,pitch])
  assert.ok(Math.abs(endOf(fixed[0])-.64)<1e-6)
  assert.deepEqual(notes,original)
})

test('independent fast bass strikes and real octave doublings remain in the score',()=>{
  const rate=22050, hz=55
  const pcm=Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate
    return (t<.25 ? .16:.48)*Math.sin(2*Math.PI*hz*t+(t>=.4?Math.PI:0))
  })
  const notes=score([[33,.1,.15],[33,.25,.15],[45,.25,.55],[33,.4,.18]]).notes
  assert.deepEqual(stabilizeBass(notes,pcm),notes)
})

test('legacy backing review is local, repeatable and skips manual edits',async()=>{
  const { AudioTranscriber }=await import('../src/audioTranscriber.ts')
  const converter=new AudioTranscriber()
  const song={...score([[33,.1,.15],[33,.25,.12]]),kind:'Audio',
    source:new Blob(['private']),backing:new Blob(['stem'])}
  let calls=0
  converter.decode=async (file,rate)=>{
    assert.equal(file,song.backing)
    calls++
    return {numberOfChannels:1,getChannelData:()=>Float32Array.from(
      {length:rate},(_,i)=>.34*Math.sin(2*Math.PI*55*i/rate))}
  }
  const cleaned=await converter.reviewSaved(song)
  assert.equal(cleaned.notes.length,1)
  assert.equal(cleaned.backing,song.backing)
  assert.equal(await converter.reviewSaved(song),cleaned)
  assert.equal(await converter.reviewSaved(cleaned),cleaned)
  const edit={...song,kind:'Edit'}
  assert.equal(await converter.reviewSaved(edit),edit)
  assert.equal(song.notes.length,2)
  assert.equal(calls,1)
})

test('recurring beats outweigh stray notes between triplet groups',()=>{
  const rows=[]
  for(let i=0;i<30;i++){
    const t=i*60/105
    rows.push([48,t,.27],[60,t+.009,.22],[64,t+.286,.19])
    if(i%3===1) rows.push([35,t+.13,.09],[35,t+.2,.08])
  }
  assert.equal(Math.round(60/beatOf(score(rows,18).notes)),105)
})

test('compact lanes agree with gates across chord boundaries without modifying the full score',()=>{
  const {t}=instrument()
  const song=score([[60,0,.7],[25,.051,.8],[37,.091,.95],[37,.42,.19]])
  const before=structuredClone(song.notes)
  t.load(song)
  assert.deepEqual(t.targets.map(n=>n.pitchMidi),[60,37,37])
  assert.equal(t.targets[1].sourcePitch,25)
  assert.ok(Math.abs(endOf(t.targets[1])-.42)<1e-6)
  t.setFullRange(true)
  assert.deepEqual(t.targets.map(n=>n.pitchMidi),[60,25,37,37])
  assert.deepEqual(song.notes,before)
  t.dispose()
})

test('switching piano in and out of a running backing never restarts the stem',ctx=>{
  const original=globalThis.Audio
  let starts=0, seeks=0, media
  globalThis.Audio=class {
    constructor(src){ this.src=src; media=this }
    get currentTime(){return .35}
    set currentTime(time){seeks++}
    async play(){starts++}
    pause(){}
    load(){}
    removeAttribute(){}
  }
  ctx.after(()=>{if(original)globalThis.Audio=original;else delete globalThis.Audio})
  const {t,events}=instrument()
  t.load({...score([[37,0,.8]]),backing:new Blob(['stem'])})
  t.setMix('Instruments')
  t.play()
  t.setInstrumentVolume(0)
  assert.equal(media.volume,0)
  assert.equal(t.pianoVolume,.78)
  t.setMix('Both')
  assert.equal(events.filter(e=>e[0]==='auto').length,1)
  t.setMix('Instruments')
  assert.deepEqual([starts,seeks],[1,1])
  t.dispose()
})

test('fast decaying strikes at the bottom of the piano stay separate',()=>{
  const rate=22050
  for(const pitch of [21,24,28,33,41,47]){
    const hz=440*2**((pitch-69)/12)
    const notes=score(Array.from({length:5},(_,i)=>[pitch,(i+1)*.1,.1])).notes
    const pcm=Float32Array.from({length:rate},(_,i)=>{
      const phase=2*Math.PI*hz*i/rate
      return Math.exp(-15*(i%2205)/rate)*(.23*Math.sin(phase)+.1*Math.sin(phase*2+.4))
        +.3*Math.cos(2*Math.PI*326*i/rate)
    })
    assert.deepEqual(stabilizeBass(notes,pcm),notes)
  }
})

test('light jitter does not turn a fast regular pulse into half-time',()=>{
  for(let bpm=62;bpm<=174;bpm++){
    const notes=Array.from({length:60},(_,i)=>({startTimeSeconds:60*i/bpm+.006*Math.sin(i)}))
    assert.ok(Math.abs(Math.round(60/beatOf(notes))-bpm)<=1,'pulse at '+bpm+' BPM')
  }
})

test('only a continuous bass tone can bridge a missed frame sequence',()=>{
  const rate=22050
  const notes=score([[45,0,.371],[45,.534,.14],[45,.801,.14]]).notes
  const pcm=Float32Array.from({length:rate},(_,i)=>{
    const t=i/rate
    return .2*Math.sin(2*Math.PI*110*t)*Math.exp(-1.2*t)+.1*Math.sin(2*Math.PI*392*t)
  })
  const held=stabilizeBass(notes,pcm)
  assert.equal(held.length,1)
  assert.ok(Math.abs(endOf(held[0])-.941)<1e-6)
  pcm.fill(0,Math.round(.39*rate),Math.round(.52*rate))
  assert.equal(stabilizeBass(notes,pcm).length,2)
})
