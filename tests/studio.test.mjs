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
