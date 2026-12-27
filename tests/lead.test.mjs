import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addLead, extractLead, isolateVoice } from '../src/lead.ts'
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
