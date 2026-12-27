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
