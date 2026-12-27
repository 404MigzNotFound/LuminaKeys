import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addLead, extractLead, isolateVoice, scoreParts } from '../src/lead.ts'
import { arrange, withLead } from '../src/arrange.ts'
import { songFromNotes, endOf } from '../src/music.ts'
import { trimLeadIn } from '../src/trim.ts'

const rate=22050
const channel=values=>({length:values.length,numberOfChannels:1,getChannelData:()=>values})
const note=(pitchMidi,startTimeSeconds,durationSeconds,amplitude=.65)=>({pitchMidi,startTimeSeconds,durationSeconds,amplitude})
const voice=(pitchMidi,startTimeSeconds,durationSeconds)=>({...note(pitchMidi,startTimeSeconds,durationSeconds,.82),hand:'Right',lead:true})

function vocalFixture() {
  const bed=Float32Array.from({length:3*rate},(_,i)=>
    .3*Math.sin(i*2*Math.PI*110/rate)+.21*Math.sin(i*2*Math.PI*261.63/rate))
  const mix=bed.slice()
  const expected=[[56,.24,.17],[58,.41,.19],[63,.6,.42],[63,1.1,.28],[65,1.38,.15],[68,1.53,.72]]
  for(const [pitch,at,len] of expected){
    let phase=0
    for(let i=Math.round(rate*at);i<Math.round(rate*(at+len));i++){
      const t=i/rate-at
      const envelope=Math.max(0,Math.min(1,120*t,150*(len-t)))
      const vibrato=.25*Math.sin(t*2*Math.PI*6)
      phase+=2*Math.PI*440*2**((pitch+vibrato-69)/12)/rate
      mix[i]+=.12*envelope*(Math.sin(phase)+1.3*Math.sin(phase*2)+.72*Math.sin(phase*3))
    }
  }
  return {bed,mix,expected}
}

test('a sung line with vibrato, repeated syllables and quick changes survives stem subtraction',()=>{
  const {bed,mix,expected}=vocalFixture()
  const lead=extractLead(isolateVoice(channel(mix),channel(bed)))
  assert.deepEqual(lead.map(n=>n.pitchMidi),expected.map(x=>x[0]))
  for(const [i,n] of lead.entries()){
    assert.ok(Math.abs(n.startTimeSeconds-expected[i][1])<.04)
    assert.ok(Math.abs(endOf(n)-expected[i][1]-expected[i][2])<.05)
  }
  assert.deepEqual(extractLead(isolateVoice(channel(bed),channel(bed))),[])
})

test('melody mode keeps short lead notes, unison attacks sound once, chord and bass survive',()=>{
  const underlying=[note(39,0,.9),note(51,0,.9),note(65,.18,.28),note(69,.18,.28)]
  const vocalLine=[voice(60,0,.14),voice(65,.17,.15),voice(63,.33,.13),voice(60,.47,.23)]
  const original=structuredClone(underlying)
  const notes=addLead(underlying,vocalLine)
  const song={...songFromNotes('Mix','',notes,1,.57,'Audio'),vocalLine,accompaniment:underlying}
  assert.deepEqual(arrange(song,'Beginner','Both').notes.map(n=>n.pitchMidi),[60,65,63,60])
  assert.equal(arrange(song,'Original','Both').notes.filter(n=>n.pitchMidi===65).length,1)
  assert.deepEqual(arrange(song,'Original','Left').notes.map(n=>n.pitchMidi),[39,51])
  assert.ok(arrange(song,'Original','Both').notes.some(n=>n.pitchMidi===69))
  assert.deepEqual(withLead(song,false).notes,original)
  assert.deepEqual(underlying,original)
})

test('decoded sample trim preserves the attack, including when only one channel starts early',()=>{
  const x=new Float32Array(44100),y=x.slice()
  y[1200]=.4
  x[1380]=.8
  const stereo={length:x.length,numberOfChannels:2,sampleRate:44100,getChannelData:c=>c?y:x}
  assert.equal(trimLeadIn(stereo),1200-88)
  x[0]=.15
  assert.equal(trimLeadIn(stereo),0)
})

test('wide vibrato and a momentary octave jump do not create a cascade of keys',()=>{
  const expected=[56,58,63,61,58,56,58,61],hz=rate/4
  let phase=0
  const pcm=Float32Array.from({length:Math.round(hz*8)},(_,i)=>{
    const t=i/hz, jump=t>3.35&&t<3.45 ? 12 : 0
    const pitch=expected[Math.floor(t)]+.7*Math.sin(12*Math.PI*t)+jump
    phase+=2*Math.PI*440*2**((pitch-69)/12)/hz
    return .25*(Math.sin(phase)+.4*Math.sin(2*phase))
  })
  const notes=extractLead(pcm)
  assert.deepEqual(notes.map(n=>n.pitchMidi),expected)
  assert.ok(notes.every((n,i)=>Math.abs(n.startTimeSeconds-i)<.05))
})

test('two simultaneous harmonics cannot invent a very low vocal fundamental',()=>{
  const rate=22050/4
  // Two singers a fourth apart can be mistaken for the absent subharmonic.
  const pcm=Float32Array.from({length:Math.floor(4*rate)},(_,i)=>{
    const t=i/rate,phase=2*Math.PI*t*87.307
    if(t>=1.5 && t<1.9) return .35*Math.sin(phase*4)+.22*Math.sin(phase*3)
    const midi=[61,63,65,63,61,63,65,63][Math.floor(2*t)]
    return .3*Math.sin(2*Math.PI*440*2**((midi-69)/12)*t)
  })
  const lead=extractLead(pcm)
  assert.ok(lead.length>=6)
  assert.ok(lead.every(n=>n.pitchMidi>=60))
  assert.ok(lead.some(n=>n.pitchMidi===65 && n.startTimeSeconds<1.89 && endOf(n)>1.65))
})

test('a real low note and quick chromatic notes with rests stay distinct',()=>{
  const rate=22050/4, pitches=[62,64,65,66,48,65,63,62]
  const pcm=Float32Array.from({length:Math.floor(2*rate)},(_,i)=>{
    const t=i/rate,midi=pitches[Math.floor(4*t)]
    if(t%.25>.18) return 0
    return .23*Math.sin(2*Math.PI*440*2**((midi-69)/12)*t)
  })
  assert.deepEqual(extractLead(pcm).map(n=>n.pitchMidi),pitches)
})

test('a bass octave leaking into the vocal stem stays playable outside the solo line',()=>{
  const backing=[note(53,2,.45),note(65,2.01,.4),note(61,3,.5)]
  const tracked=Array.from({length:32},(_,i)=>voice(60+i%6,4+i*.3,.2))
  tracked.unshift(voice(41,2.08,.22),voice(53,2.35,.19),voice(73,3.05,.14))
  const parts=scoreParts(backing,tracked)
  assert.equal(parts.vocalLine.length,32)
  assert.equal(parts.accompaniment.length,4)
  assert.equal(parts.notes.filter(n=>n.pitchMidi===41).length,1)
  assert.equal(parts.accompaniment.find(n=>n.pitchMidi===41).hand,'Left')
  assert.equal(backing.length,3)
  assert.equal(tracked[0].hand,'Right')
})
