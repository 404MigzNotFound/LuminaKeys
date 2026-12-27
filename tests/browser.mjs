import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Small stereo PCM fixture. It exercises decoding, resampling, graph loading and
// polyphonic inference without downloading or redistributing a recording.
function fixture() {
  const samples = 44100 * 4
  const buf = Buffer.alloc(44 + samples * 4)
  buf.write('RIFF')
  buf.writeUInt32LE(buf.length - 8, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(2, 22)
  buf.writeUInt32LE(44100, 24)
  buf.writeUInt32LE(44100 * 4, 28)
  buf.writeUInt16LE(4, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples * 4, 40)
  for (let i = 0; i < samples; ++i) {
    const t = i / 44100 % 1
    const f = [261.63, 329.63, 392, 440][Math.floor(i / 44100)]
    const signal = (hz) => Math.sin(2 * Math.PI * t * hz) + .32 * Math.sin(4 * Math.PI * t * hz)
    const amplitude = Math.exp(-t * 2) * Math.min(1, t * 150) * 15000
    buf.writeInt16LE(Math.round(amplitude * signal(f)), 44 + i * 4)
    buf.writeInt16LE(Math.round(amplitude * signal(f * 1.5)), 46 + i * 4)
  }
  return buf
}

const { STUDIO_URL, EXPECTED_ENTRY } = process.env
const server = STUDIO_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4181, strictPort: true } })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(9000)
  // Count actual long stereo PCM voices, independently of UI loading labels.
  await page.addInitScript(() => {
    window.c5Strikes = 0
    window.recordingPlays = 0
    const playMedia = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      if (this.src.startsWith('blob:')) window.recordingPlays++
      return playMedia.apply(this,args)
    }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.duration > 5 && this.buffer.numberOfChannels === 2) window.c5Strikes++
      return play.apply(this, args)
    }
  })
  const errors = []
  page.on('pageerror', error => { errors.push(error.message); console.error(error) })
  page.on('console', m => { if (m.type() === 'error') console.log(m.text()) })
  page.on('requestfailed', r => console.log('Request failed', r.url(), r.failure()?.errorText))
  page.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()) })
  const target = STUDIO_URL || 'http://127.0.0.1:4181/'
  console.log('Testing', target)
  // Wait for the CDN to serve this exact entry point, not a cached previous build.
  if (EXPECTED_ENTRY) {
    const probe = new URL(target)
    probe.searchParams.set('build', EXPECTED_ENTRY.slice(0, 12))
    for (let tries = 0; ; tries++) {
      const r = await page.request.get(probe.href, { timeout: 15000 })
      const hash = createHash('sha256').update(await r.body()).digest('hex')
      if (r.ok() && hash === EXPECTED_ENTRY) break
      if (tries >= 23) throw new Error('The tested build is not yet served at ' + target)
      await delay(5000)
    }
  }
  const response = await page.goto(target, { timeout: 45000 })
  assert.equal(response?.status(), 200)
  if (EXPECTED_ENTRY) {
    assert.equal(createHash('sha256').update(await response.body()).digest('hex'), EXPECTED_ENTRY)
    console.log('Public HTML matches the tested build.')
  }
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Play').waitFor()
  for (const [width, height] of [[1440, 900], [390, 844], [320, 640], [844, 390], [1024, 768], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(120)
    const metrics = await page.evaluate(() => {
      const c = document.querySelector('canvas')
      return [document.body.scrollWidth, document.body.scrollHeight, c.height, c.width]
    })
    assert.ok(metrics[0] <= width && metrics[1] <= height && metrics[2] > 100 && metrics[3] >= width * .8, JSON.stringify({ width, height, metrics }))
    if (process.env.STUDIO_PREVIEW) await page.screenshot({ path: 'test-results/studio-' + width + '.png' })
  }
  await button('Audio mixer').click()
  await page.getByText('Acoustic samples').waitFor({ timeout: 20000 })
  await button('Soft Piano').click()
  await button('Grand Piano').click()
  await button('Close').click()
  await button('Play').click()
  await page.waitForFunction(() => window.c5Strikes > 0)
  console.log('Stereo C5 voice played.')
  await page.waitForTimeout(360)
  await button('Pause').click()
  const slider = page.getByRole('slider', { name: 'Song position' })
  assert.ok(Number(await slider.inputValue()) > .18)
  await button('Restart').click()
  assert.equal(Number(await slider.inputValue()), 0)
  const speed = page.getByRole('slider', { name: 'Practice speed' })
  await speed.press('Home')
  assert.equal(Number(await speed.inputValue()), .25)
  await speed.press('End')
  assert.equal(Number(await speed.inputValue()), 1.25)
  await button('Reset speed').click()
  assert.equal(Number(await speed.inputValue()), 1)
  await slider.press('ArrowRight')
  assert.equal(Number(await slider.inputValue()), 1)
  await button('Restart').click()
  for (const name of ['Repeat song', 'Auto-play']) {
    const control = button(name)
    const before = await control.getAttribute('aria-pressed')
    await control.click()
    assert.notEqual(await control.getAttribute('aria-pressed'), before)
    await control.click()
  }
  await button('Wait mode').click()
  await button('Play').click()
  await page.getByText('Play A2 + A3 + E4').waitFor({ timeout: 4000 })
  await page.keyboard.press('n')
  await page.keyboard.press('e')
  await page.keyboard.press('[')
  await page.keyboard.press('n')
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Song position"]').value) > .04, undefined, { timeout: 4000 })
  await button('Pause').click()
  await button('Wait mode').click()
  console.log('Computer keyboard and wait mode passed.')
  await button('Labels').click()
  assert.equal(await button('Labels').getAttribute('aria-pressed'), 'false')
  await button('Audio mixer').click()
  assert.equal(await page.getByRole('slider', { name: 'Original track' }).count(),0)
  await page.getByRole('slider', { name:'Piano',exact:true }).press('ArrowRight')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Choose a song/ }).click()
  await page.locator('.song-choice').filter({hasText:'Ode to Joy'}).click()
  await page.getByRole('heading', { name: 'Ode to Joy' }).waitFor()
  console.log('Mixer and selection passed.')
  await page.evaluate(() => {
    window.midiInput = { id: 'test', name: 'Studio fixture', state: 'connected' }
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([['test', window.midiInput]]) })
  })
  await button('Keyboard controls').click()
  await button('Connect MIDI keyboard').click()
  await page.getByText('Studio fixture').waitFor()
  await button('Close').click()
  await button('Wait mode').click()
  await button('Play').click()
  await page.getByText('Play C3 + E4').waitFor()
  await page.evaluate(() => {
    for (const status of [144, 128]) window.midiInput.onmidimessage({ data: [status, 48, 100] })
  })
  await page.getByText('Play E4', { exact: true }).waitFor()
  const box = await page.locator('canvas').boundingBox()
  await page.mouse.click(box.x + box.width * 16.5 / 36, box.y + box.height - 10)
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Song position"]').value) > .04)
  await button('Pause').click()
  await button('Wait mode').click()
  console.log('MIDI and canvas input passed.')
  const file = page.locator('input[type=file]')
  await file.setInputFiles({ name: 'empty.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(0) })
  await page.getByRole('alert').waitFor()
  await button('Dismiss').click()
  console.log('Starting local transcription.')
  const transfer = await page.evaluateHandle(bytes => {
    const files = new DataTransfer()
    files.items.add(new File([new Uint8Array(bytes)], 'polyphony.wav', { type: 'audio/wav' }))
    return files
  }, [...fixture()])
  await page.locator('main').dispatchEvent('drop', { dataTransfer: transfer })
  await transfer.dispose()
  await page.locator('h2:has-text("polyphony"), [role="alert"]').first().waitFor({ timeout: 120000 })
  const error = await page.getByRole('alert').allTextContents()
  assert.deepEqual(error, [])
  const { readFile } = await import('node:fs/promises')
  const midiPackage = await import('@tonejs/midi')
  const Midi = midiPackage.Midi ?? midiPackage.default.Midi
  const exportNotes = async () => {
    await button('Practice').click()
    const downloaded = page.waitForEvent('download')
    await button('Export MIDI').click()
    const data = await readFile(await (await downloaded).path())
    await button('Close').click()
    return new Midi(data).tracks.flatMap(track=>track.notes).sort((a,b)=>a.time-b.time)
  }
  assert.equal(await button('Melody').getAttribute('aria-pressed'),'true')
  const simple = await exportNotes()
  const describe = notes => notes.map(n=>[n.midi, +n.time.toFixed(3), +n.duration.toFixed(3)])
  console.log('Melody',JSON.stringify(describe(simple)))
  const before = await page.evaluate(() => window.c5Strikes)
  await button('Play').click()
  await page.waitForTimeout(450)
  await button('Pause').click()
  assert.ok(Number(await slider.inputValue()) > .05)
  assert.ok(await page.evaluate(() => window.c5Strikes) > before)
  const pausedTime = Number(await slider.inputValue())
  await button('Full score').click()
  assert.equal(Number(await slider.inputValue()),pausedTime)
  const full = await exportNotes()
  console.log('Detected stereo pairs', JSON.stringify(describe(full)))
  assert.ok(simple.length > 0 && simple.length < full.length)
  for (const [i,n] of simple.entries()) {
    assert.ok(!i || simple[i-1].time + simple[i-1].duration <= n.time + .003)
    assert.ok(full.some(f=>f.midi===n.midi && Math.abs(f.time-n.time)<.004))
  }
  const expected = [[60,67],[64,71],[67,74],[69,76]]
  const hits = expected.reduce((count,chord,i)=>count+chord.filter(m=>full.some(n=>n.midi===m && Math.abs(n.time-i)<.09)).length,0)
  console.log('Pitch and onset matches',hits,'/ 8')
  assert.equal(hits,8)
  assert.equal(full.length,8)
  assert.deepEqual(simple.map(n=>n.midi),expected.map(chord=>chord[1]))
  await button('Play').click()
  await page.waitForTimeout(360)
  await button('Pause').click()
  assert.equal(await page.evaluate(() => window.recordingPlays),0)
  console.log('Piano-only playback, transcription timing and melody selection passed.')
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const c = new AudioContext()
      await c.resume()
      const out = c.createMediaStreamDestination()
      const level = c.createGain()
      level.gain.value = .18
      level.connect(out)
      for (const f of [440, 523.25]) {
        const oscillator = c.createOscillator()
        oscillator.frequency.value = f
        oscillator.connect(level)
        oscillator.start()
      }
      window.micFixture = { stream: out.stream, ctx: c }
      return out.stream
    }
  })
  await page.locator('.mic-button').click()
  try {
    await page.locator('.live-pitches').filter({ hasText: /A4.*C5/ }).waitFor({ timeout: 8000 })
  } catch (err) {
    console.log(await page.evaluate(() => ({
      text: document.body.innerText,
      state: window.micFixture?.ctx.state,
      stream: window.micFixture?.stream.active,
      track: window.micFixture?.stream.getTracks()[0].readyState,
      hidden: document.hidden,
    })))
    throw err
  }
  await button('Stop').click()
  await page.getByRole('heading', { name: 'Mic session' }).waitFor()
  assert.equal(await page.evaluate(() => window.micFixture.stream.active), false)
  assert.deepEqual(errors, [])
  console.log('Layout, controls, microphone chord detection and cleanup passed.')
  await button('Practice').click()
  await button('Edit notes').click()
  await page.getByLabel('Score title').fill('Practice copy')
  await button('Add note').click()
  await button('Save as new song').click()
  await page.getByRole('heading', { name:'Practice copy' }).waitFor()
  await button('Practice').click()
  const fileEvent = page.waitForEvent('download')
  await button('Export MIDI').click()
  const download = await fileEvent
  assert.ok(download.suggestedFilename().endsWith('.mid'))
  await button('Close').click()
  const midiPath = await download.path()
  const midiBytes = await readFile(midiPath)
  assert.equal(midiBytes.toString('ascii',0,4),'MThd')
  await file.setInputFiles({ name:'Roundtrip.mid', mimeType:'audio/midi', buffer:midiBytes })
  await page.getByRole('heading',{name:'Roundtrip'}).waitFor()
  console.log('Score editor and MIDI round trip passed.')

  await button('Library').click()
  await button('Favorite Roundtrip').click()
  await button('Playlists').click()
  await page.getByLabel('Playlist name').fill('Rehearsal')
  await button('Create').click()
  await button('Include Roundtrip').click()
  await button('Done').click()
  await button('Play playlist').click()
  await button('Pause').click()
  await page.keyboard.down('Space')
  await page.getByText('Pedal',{ exact:true }).waitFor()
  await page.keyboard.up('Space')
  await button('Visuals').click()
  await page.getByRole('switch',{name:/Reactive lighting/}).click()
  await button('Reset colors and effects').click()
  await button('Close').click()

  await page.keyboard.press(']')
  await button('Progress').click()
  await page.getByRole('button', {name:/First five notes/}).click()
  await button('Play').click()
  for (const [note,key] of [['C4','q'],['D4','w'],['E4','e'],['F4','r'],['G4','t'],['F4','r'],['E4','e'],['D4','w'],['C4','q']]) {
    await page.getByText('Play ' + note,{exact:true}).waitFor()
    await page.keyboard.press(key)
  }
  await page.getByText(/100% accuracy/).waitFor({timeout:16000})
  await button('Progress').click()
  await page.getByText('100% mastery').waitFor()
  await button('Close').click()
  console.log('Playlists, pedal, lessons, scoring, and mastery passed.')

  await button('Library').click()
  await button('Save offline').click()
  await page.getByRole('button',{ name: /Saved offline|Could not save/ }).waitFor({timeout:90000})
  await button('Saved offline').waitFor()
  const stored = await page.evaluate(async () => {
    const { scope } = await navigator.serviceWorker.ready
    const bank = await caches.open('lumina:' + scope + ':c5-v1')
    return { voices: (await bank.keys()).filter(r => r.url.endsWith('.mp3')).length,
      scripts: await Promise.all([...document.querySelectorAll('script[src],link[rel="stylesheet"]')]
        .map(async el => !!(await caches.match(el.src || el.href, {ignoreVary:true})))) }
  })
  assert.equal(stored.voices,125)
  assert.ok(stored.scripts.length >= 2 && stored.scripts.every(Boolean))
  console.log('Complete C5 bank and app assets cached.')
  await page.context().setOffline(true)
  const offline = await page.reload()
  assert.ok(offline?.fromServiceWorker())
  await button('Library').click()
  await button('Favorites').click()
  await page.locator('.song-choice').filter({hasText:'Roundtrip'}).click()
  await page.getByRole('heading',{name:'Roundtrip'}).waitFor()
  await button('Audio mixer').click()
  await page.getByText('Acoustic samples').waitFor()
  await button('Close').click()
  await button('Play').click()
  await page.waitForFunction(() => window.c5Strikes > 0)
  await file.setInputFiles({ name: 'Offline study.wav', mimeType:'audio/wav', buffer:fixture() })
  await page.getByRole('heading',{ name:'Offline study' }).waitFor({timeout:120000})
  await page.context().setOffline(false)
  assert.equal(await page.evaluate(() => window.recordingPlays),0)
  assert.deepEqual(errors, [])
  console.log('Offline reload, stored MIDI, favorites, sample playback and transcription passed.')

} finally {
  await browser.close()
  server?.httpServer.close()
}
