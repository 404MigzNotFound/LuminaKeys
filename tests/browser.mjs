import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Small stereo PCM fixture. It exercises decoding, resampling, graph loading and
// polyphonic inference without downloading or redistributing a recording.
function fixture(rate=44100) {
  const samples = rate * 4
  const buf = Buffer.alloc(44 + samples * 4)
  buf.write('RIFF')
  buf.writeUInt32LE(buf.length - 8, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(2, 22)
  buf.writeUInt32LE(rate, 24)
  buf.writeUInt32LE(rate * 4, 28)
  buf.writeUInt16LE(4, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples * 4, 40)
  for (let i = 0; i < samples; ++i) {
    const t = i / rate % 1
    const f = [261.63, 329.63, 392, 440][Math.floor(i / rate)]
    const signal = (hz) => Math.sin(2 * Math.PI * t * hz) + .32 * Math.sin(4 * Math.PI * t * hz)
    const amplitude = Math.exp(-t * 2) * Math.min(1, t * 150) * 15000
    buf.writeInt16LE(Math.round(amplitude * signal(f)), 44 + i * 4)
    buf.writeInt16LE(Math.round(amplitude * signal(f * 1.5)), 46 + i * 4)
  }
  return buf
}


// Mix a known bass part and stereo harmony under a public speech recording.
// The fixture is made only in the test process and never enters the site.
async function voiceMix() {
  const repo='ggml-org/whisper.cpp', revision='a8d002cfd879315632a579e73f0148d06959de36'
  async function pinnedSample() {
    if(process.env.SPEECH_FIXTURE)
      return (await import('node:fs/promises')).readFile(process.env.SPEECH_FIXTURE)
    // GitHub's raw CDN occasionally returns an error during deployed-site
    // verification. All routes refer to the same immutable public test file.
    const urls=[
      'https://raw.githubusercontent.com/'+repo+'/'+revision+'/samples/jfk.wav',
      'https://api.github.com/repos/'+repo+'/contents/samples/jfk.wav?ref='+revision,
      'https://cdn.jsdelivr.net/gh/'+repo+'@'+revision+'/samples/jfk.wav',
    ]
    for(const url of urls) {
      try {
        const response=await fetch(url,{headers:{Accept:'application/vnd.github.raw+json'},signal:AbortSignal.timeout(15000)})
        if(!response.ok) continue
        const wav=Buffer.from(await response.arrayBuffer())
        if(wav.toString('ascii',0,4)==='RIFF' && wav.toString('ascii',8,12)==='WAVE') return wav
      } catch { /* Try the next mirror of the pinned file. */ }
    }
    throw new Error('Unable to load pinned speech test sample')
  }
  const input = await pinnedSample()
  const data = input.indexOf('data')+8
  assert.ok(data>=44 && input.readUInt16LE(22)===1 && input.readUInt16LE(34)===16)
  const rate = input.readUInt32LE(24)
  const buffer = fixture()
  const speech = new Float32Array(4*44100), bass = new Float32Array(4*44100)
  let peak=0
  for(let i=0;i<speech.length;i++){
    const at = (i/44100+1)*rate
    const j = data+Math.floor(at)*2
    speech[i] = input.readInt16LE(j)+(input.readInt16LE(j+2)-input.readInt16LE(j))*(at%1)
    peak = Math.max(peak, Math.abs(speech[i]))
  }
  for(let i=0;i<speech.length;i++){
    const t=i/44100
    speech[i] *= .56/peak
    const base=[110,130.8128,98,110][Math.floor(t)]
    const phase = 2*Math.PI*base*(t%1)
    bass[i]=.18*(Math.sin(phase)+.28*Math.sin(phase*2))*Math.exp(-1.2*(t%1))
    for(let c=0;c<2;c++){
      const index=44+4*i+2*c
      const value=speech[i]+bass[i]+.25*buffer.readInt16LE(index)/32768
      buffer.writeInt16LE(Math.round(32767*value),index)
    }
  }
  return {buffer,speech,bass}
}

function projectedDb(wav,source) {
  let corr=0, power=0
  for(let i=0;i<source.length;i++){
    corr+=source[i]*(wav.readInt16LE(44+4*i)+wav.readInt16LE(46+4*i))/65536
    power+=source[i]*source[i]
  }
  return 20*Math.log10(Math.max(1e-8,Math.abs(corr/power)))
}

const { STUDIO_URL, EXPECTED_ENTRY } = process.env
const server = STUDIO_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4181, strictPort: true } })
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(9000)
  // Count actual long stereo PCM voices, independently of UI loading labels.
  await page.addInitScript(() => {
    window.c5Strikes = 0
    window.dispatchTimes=[]
    window.beginInput=(type,start)=>{window.input={type,start}}
    window.addEventListener('keydown',e=>{
      if(['n','e'].includes(e.key)) window.beginInput('keyboard',e.timeStamp)
    },true)
    window.addEventListener('pointerdown',e=>{
      if(e.target instanceof HTMLCanvasElement) window.beginInput('pointer',e.timeStamp)
    },true)
    window.sampleAttempts=0
    // One transient failure on a cold start must not poison the cache.
    const fetchAsset=window.fetch
    window.fetch=function(url,...args) {
      if(String(url).endsWith('/60-11.mp3') && ++window.sampleAttempts===1)
        return Promise.resolve(new Response('',{status:503}))
      return fetchAsset.call(this,url,...args)
    }
    window.recordingPlays = 0
    const objectURL = URL.createObjectURL
    URL.createObjectURL = function(blob) {
      if (blob.type==='audio/wav' && !(blob instanceof File)) window.backingBlob=blob
      if (blob instanceof File && blob.type.startsWith('audio/')) throw new Error('Raw recording routed to the player')
      return objectURL.call(this,blob)
    }
    const playMedia = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      if (this.src.startsWith('blob:')) window.recordingPlays++
      return playMedia.apply(this,args)
    }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.duration > 5 && this.buffer.numberOfChannels === 2) window.c5Strikes++
      if(window.input && this.buffer?.duration>5 && this.buffer.numberOfChannels===2) {
        const {type,start}=window.input
        window.input=null
        window.dispatchTimes.push({type,dispatchMs:+(performance.now()-start).toFixed(3),
          queuedMs:+(1000*Math.max(0,(args[0]??0)-this.context.currentTime)).toFixed(3)})
      }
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
    // A worker-backed canvas retains the default 300 × 150 bitmap
    // until its first presentation. Wait for the actual resize event.
    await page.waitForFunction(()=>{
      const c=document.querySelector('canvas')
      return c && Math.abs(c.width-c.clientWidth*devicePixelRatio)<=1 &&
        Math.abs(c.height-c.clientHeight*devicePixelRatio)<=1
    },undefined,{timeout:5000})
    const metrics = await page.evaluate(() => {
      const c = document.querySelector('canvas')
      return [document.body.scrollWidth, document.body.scrollHeight, c.height, c.width]
    })
    assert.ok(metrics[0] <= width && metrics[1] <= height && metrics[2] > 100 && metrics[3] >= width * .8, JSON.stringify({ width, height, metrics }))
    if (process.env.STUDIO_PREVIEW) await page.screenshot({ path: 'test-results/studio-' + width + '.png' })
  }
  await button('Audio mixer').click()
  await page.getByText('Acoustic samples').waitFor({ timeout: 20000 })
  await page.waitForFunction(()=>window.sampleAttempts>=2)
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
  const offsets=await slider.evaluate(input=>{
    const wave=input.closest('.wave')
    const rect=selector=>wave.querySelector(selector).getBoundingClientRect()
    const track=rect('svg'),played=rect('.played svg'),head=rect('.playhead')
    return [head.x-track.x-track.width*input.value/input.max,rect('.played').right-head.x,
      played.x-track.x,played.y-track.y]
  })
  assert.ok(offsets.every(delta=>Math.abs(delta)<1),'playhead, clip and waveform stay aligned after seeking')
  await button('Restart').click()
  // Headless Chromium can keep every tab visible. Simulate only the
  // visibility signal. Use the real transport, controls and audio clock.
  await button('Play').click()
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Song position"]').value)>.3)
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    try{document.dispatchEvent(new Event('visibilitychange'))}
    finally{delete document.hidden}
  })
  await button('Play').waitFor()
  const resumeAt=Number(await slider.inputValue())
  await page.waitForTimeout(350)
  assert.equal(Number(await slider.inputValue()),resumeAt)
  await button('Play').click()
  await page.waitForFunction(at=>Number(document.querySelector('[aria-label="Song position"]').value)>at+.2,resumeAt)
  await button('Pause').click()
  await button('Restart').click()
  for(let i=0;i<12;i++){
    await slider.press('ArrowRight')
    await slider.press('ArrowLeft')
  }
  assert.equal(Number(await slider.inputValue()),0)
  const repeat=button('Repeat song')
  const wasRepeating=await repeat.getAttribute('aria-pressed')==='true'
  if(!wasRepeating)await repeat.click()
  await slider.press('End')
  await slider.press('ArrowLeft')
  assert.ok(Math.abs(Number(await slider.getAttribute('max'))-1-Number(await slider.inputValue()))<.02)
  await button('Play').click()
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Song position"]').value)<2,undefined,{timeout:6000})
  await button('Pause').click()
  if(!wasRepeating)await repeat.click()
  await button('Restart').click()
  console.log('Simulated visibility pause, resume, rapid seeking and loop wrap passed.')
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
    window.beginInput('simulated MIDI',performance.now())
    for (const status of [144, 128]) window.midiInput.onmidimessage({ data: [status, 48, 100] })
  })
  await page.getByText('Play E4', { exact: true }).waitFor()
  const box = await page.locator('canvas').boundingBox()
  await page.mouse.click(box.x + box.width * 16.5 / 36, box.y + box.height - 10)
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Song position"]').value) > .04)
  await button('Pause').click()
  await button('Wait mode').click()
  console.log('Input dispatch',JSON.stringify(await page.evaluate(()=>window.dispatchTimes)))
  console.log('MIDI and canvas input passed.')
  const file = page.locator('input[type=file]')
  await file.setInputFiles({ name: 'empty.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(0) })
  await page.getByRole('alert').waitFor()
  await button('Dismiss').click()
  console.log('Starting local transcription.')
  await button('Upload audio').click()
  assert.equal(await button('Full Mix / Vocals').getAttribute('aria-pressed'),'true')
  await button('Solo Piano').click()
  const transfer = await page.evaluateHandle(bytes => {
    const files = new DataTransfer()
    files.items.add(new File([new Uint8Array(bytes)], 'polyphony.wav', { type: 'audio/wav' }))
    return files
  }, [...fixture(48000)])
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
  assert.equal(await button('Full score').getAttribute('aria-pressed'),'false')
  await page.getByText('Natural Piano · Balanced',{exact:true}).waitFor()
  await button('Full score').click()
  assert.equal(await button('Full score').getAttribute('aria-pressed'),'true')
  await button('Melody').click()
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
  // With the separator on, assert that accompaniment, not the source file,
  // reaches the player. Verify the exported score before switching sounds.
  await button('Practice').click()
  await button('Capture piano').click()
  const clip=page.getByRole('link',{name:'Download comparison'})
  await clip.waitFor({timeout:25000})
  assert.equal(await page.getByText(/Some keys used nearby Yamaha samples/).count(),0)
  const comparison=page.getByLabel('Original then piano')
  const cycle=page.getByRole('switch',{name:/Loop comparison/})
  await cycle.click()
  await button('Hear piano').click()
  await page.waitForFunction(()=>document.querySelector('audio[aria-label="Original then piano"]').currentTime>=4.5)
  await button('Hear original').click()
  assert.ok(await comparison.evaluate(el=>el.currentTime<4))
  await comparison.evaluate(el=>el.pause())
  await cycle.click()
  const wav=Buffer.from((await clip.getAttribute('href')).split(',')[1],'base64')
  const size=(wav.length-44-16000)/2
  const rms=(start,end)=>{
    let sum=0
    for(let i=start;i<end;i+=2) sum+=wav.readInt16LE(i)**2
    return Math.sqrt(2*sum/(end-start))
  }
  assert.ok(rms(44,44+size)>400 && rms(44+size+16000,wav.length)>400)
  assert.equal(rms(44+size,44+size+16000),0)
  console.log('Original and captured piano are audible on either side of the A/B gap.')
  await button('Close').click()
  await button('Audio mixer').click()
  await page.getByText('Advanced Audio',{exact:true}).click()
  const calibration=page.getByRole('slider',{name:'Input timing'})
  await calibration.press('ArrowRight')
  assert.equal(await calibration.inputValue(),'1')
  await button('Reset timing').click()
  assert.equal(await calibration.inputValue(),'0')
  await button('Close').click()
  await button('Practice').click()
  await button('Reanalyze from Original').click()
  await button('Save as new version').waitFor({timeout:120000})
  await button('Minimal').click()
  await button('Detailed').click()
  await button('Balanced').click()
  await button('Saved').click()
  assert.equal(await button('Save as new version').isDisabled(),true)
  await button('Revised').click()
  await button('Detailed').click()
  await button('Save as new version').click()
  await page.getByText('Natural Piano · Detailed',{exact:true}).waitFor()
  await button('Practice').click()
  await button('Balanced').click()
  await page.getByRole('button',{name:/^Practice [0-9]+ notes$/}).click()
  await page.getByText('Natural Piano · Balanced',{exact:true}).waitFor()
  await button('Practice').click()
  await button('Restore previous version').click()
  assert.equal((await exportNotes()).length,8)
  console.log('Fresh analysis, version comparison and restoration passed.')
  const restored=describe(await exportNotes())
  await button('Practice').click()
  await page.getByLabel('From (s)',{exact:true}).fill('0.5')
  await page.getByLabel('To (s)',{exact:true}).fill('2.5')
  await button('Reanalyze selected section').click()
  await button('Save as new version').waitFor({timeout:120000})
  await button('Revised').click()
  await button('Keep saved score').click()
  await button('Close').click()
  assert.deepEqual(describe(await exportNotes()),restored)
  console.log('Discarding a fresh section retained the restored MIDI score.')
  const example = await voiceMix()
  await file.setInputFiles({name:'Vocal mix.wav',mimeType:'audio/wav',buffer:example.buffer})
  await page.locator('h2:has-text("Vocal mix"), [role="alert"]').first().waitFor({timeout:180000})
  assert.deepEqual(await page.getByRole('alert').allTextContents(),[])
  assert.equal(await button('Full score').getAttribute('aria-pressed'),'false')
  await page.getByText('Natural Piano · Balanced',{exact:true}).waitFor()
  await button('Full score').click()
  assert.equal(await button('Full score').getAttribute('aria-pressed'),'true')
  await button('Practice').click()
  assert.equal(await page.getByRole('switch',{name:/Sung melody on piano/}).count(),0,
    'spoken words must not create a sung melody')
  await button('Close').click()
  const backingNotes = await exportNotes()
  const practicePanel=page.getByRole('dialog')
  for(const selection of ['Advanced','Bass','Chords']) {
    await button('Practice').click()
    if(selection==='Advanced') await practicePanel.getByRole('button',{name:'All',exact:true}).click()
    await practicePanel.getByRole('button',{name:selection,exact:true}).click()
    await practicePanel.getByRole('button',{name:/^Practice [0-9]+ notes$/}).click()
    const part=await exportNotes()
    assert.ok(part.length>0)
  }
  await button('Practice').click()
  await practicePanel.getByText('Advanced Audio',{exact:true}).click()
  await practicePanel.getByRole('switch',{name:/Original detections/}).click()
  await practicePanel.getByRole('button',{name:/^Practice [0-9]+ notes$/}).click()
  assert.ok((await exportNotes()).length>0)
  await button('Full score').click()
  console.log('Accompaniment score',JSON.stringify(describe(backingNotes)))
  // Reproduce a silent Both route after manual practice.
  assert.equal(await button('Auto-play').getAttribute('aria-pressed'),'true')
  await button('Auto-play').click()
  await button('Instrumental playback').click()
  assert.equal(await button('Auto-play').getAttribute('aria-pressed'),'false')
  assert.equal(await button('Auto-play').isDisabled(),true)
  const backingLevel=page.getByRole('slider',{name:'Instrumental volume',exact:true})
  const previousLevel=await backingLevel.inputValue()
  await button('Mute instruments').click()
  assert.equal(Number(await backingLevel.inputValue()),0)
  await button('Unmute instruments').click()
  assert.equal(await backingLevel.inputValue(),previousLevel)
  const isolated = Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.backingBlob.arrayBuffer()))))
  assert.equal(isolated.length,example.buffer.length)
  const voiceDb = projectedDb(isolated,example.speech)
  const bassDb = projectedDb(isolated,example.bass)
  console.log('Separation dB',JSON.stringify({ voiceDb,bassDb }))
  assert.ok(voiceDb < -6 && bassDb > -4 && bassDb > voiceDb+6)
  const mixChords=[[45,60,67],[48,64,71],[43,67,74],[45,69,76]]
  const mixHits=mixChords.reduce((count,chord,i)=>count+chord.filter(m=>
    backingNotes.some(n=>n.midi===m && Math.abs(n.time-i)<.09)).length,0)
  console.log('Separated pitch and onset matches',mixHits,'/ 12, total events',backingNotes.length)
  assert.equal(mixHits,12)
  assert.equal(backingNotes.length,12,'no octave ghosts, early bass fragments or repeated chord tails')
  const sustainedBass = backingNotes.filter(n=>n.midi===45 && n.time<.99)
  assert.equal(sustainedBass.length,1,'one sustained bass key under speech')
  assert.ok(sustainedBass[0].duration>.8)
  const plays = await page.evaluate(()=>window.c5Strikes)
  await button('Play').click()
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Song position"]').value)>.35)
  await button('Pause').click()
  assert.equal(await page.evaluate(()=>window.recordingPlays),1)
  assert.equal(await page.evaluate(()=>window.c5Strikes),plays)
  await button('Audio mixer').click()
  await button('Both').click()
  await page.getByRole('dialog').getByRole('slider',{name:'Instrumental volume'}).press('ArrowLeft')
  await button('Close').click()
  assert.equal(await button('Auto-play').getAttribute('aria-pressed'),'true')
  await button('Restart').click()
  await button('Play').click()
  await page.waitForFunction(count=>window.c5Strikes>count,plays)
  await button('Pause').click()
  await button('Instrumental playback').click()
  assert.equal(await button('Instrumental playback').getAttribute('aria-pressed'),'false')
  assert.equal(await button('Auto-play').getAttribute('aria-pressed'),'true')
  assert.equal(await button('Auto-play').isDisabled(),false)
  await button('Mute piano').waitFor()
  console.log('Voice attenuation, bass, upper voices, mixer routing and instrumental playback passed.')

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
  const choices=page.getByLabel('Selected note').locator('option')
  const originalSize=await choices.count()
  await button('Add note').click()
  assert.equal(await choices.count(),originalSize+1)
  await button('Undo').click()
  assert.equal(await choices.count(),originalSize)
  await button('Redo').click()
  assert.equal(await choices.count(),originalSize+1)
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

  // Canvas editing: select a falling bar, shift, undo, delete, undo, then reload the saved row.
  const savedPitches=()=>page.evaluate(()=>new Promise(resolve=>{
    const open=indexedDB.open('lumina-keys-v1')
    open.onsuccess=()=>{
      const read=open.result.transaction('songs').objectStore('songs').getAll()
      read.onsuccess=()=>{open.result.close();resolve(read.result.find(s=>s.title==='Roundtrip').notes.map(n=>n.pitchMidi))}
    }
  }))
  const original=await savedPitches()
  await button('Edit Notes').click()
  const canvas=page.locator('.viewport canvas')
  const bounds=await canvas.boundingBox()
  const selected=page.locator('.note-selection')
  search: for(let y=bounds.height*.735;y>130;y-=8) for(let x=6;x<bounds.width;x+=9) {
    await canvas.click({position:{x,y}})
    if(await selected.count()) break search
  }
  assert.equal(await selected.count(),1)
  await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(300)
  assert.notDeepEqual(await savedPitches(),original)
  await button('Undo note edit').click()
  await page.waitForTimeout(300)
  assert.deepEqual(await savedPitches(),original)
  search: for(let y=bounds.height*.735;y>130;y-=8) for(let x=6;x<bounds.width;x+=9) {
    await canvas.click({position:{x,y}})
    if(await selected.count()) break search
  }
  await page.keyboard.press('Delete')
  await page.waitForTimeout(300)
  // This fixture holds an exact duplicate, drawn as one bar; both copies go together.
  assert.ok((await savedPitches()).length<original.length)
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(300)
  assert.deepEqual(await savedPitches(),original)
  await button('Edit Notes').click()
  await button('Clean').click()
  assert.equal(await button('Clean').getAttribute('aria-pressed'),'true')
  await button('Glow').click()
  console.log('Canvas note editing and visual themes passed.')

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
  await page.getByText('With help 100% · In time 0%').waitFor()
  await page.getByText('0% mastery',{exact:true}).waitFor()
  await button('Close').click()
  await button('Try in time').click()
  assert.equal(Number(await speed.inputValue()),.7)
  await button('Library').click()
  await page.locator('.song-choice').filter({hasText:'Ode to Joy'}).click()
  await page.getByRole('heading',{name:'Ode to Joy'}).waitFor()
  assert.equal(Number(await speed.inputValue()),1)
  console.log('Playlists, pedal, lessons, tempo restoration, scoring, and mastery passed.')

  await button('Library').click()
  // Reproduce a transient Pages outage, then use the real cached bank.
  await page.evaluate(()=>{
    const load=window.fetch
    window.bankAttempts=0
    window.fetch=(input,...args)=>{
      if(String(input).endsWith('/c5-v1/bank.json') && ++window.bankAttempts===1)
        return Promise.resolve(new Response(null,{status:503}))
      return load.call(window,input,...args)
    }
  })
  await button('Save offline').click()
  await page.getByRole('button',{ name: /Saved offline|Could not save/ }).waitFor({timeout:90000})
  await button('Saved offline').waitFor()
  assert.ok(await page.evaluate(()=>window.bankAttempts>=2))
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
  const weights=await page.evaluate(async()=>{
    const file=await fetch('./voice-tiny.bin')
    const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
    return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
  })
  assert.equal(weights,'059feb4c2112084255b72f80b9070a73b3aa92b8d1aad19dc1cae4bb0342e5f1')
  console.log('Offline vocal weights verified.')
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
  assert.equal(await button('Full score').getAttribute('aria-pressed'),'false')
  await page.getByText('Natural Piano · Balanced',{exact:true}).waitFor()
  await button('Full score').click()
  assert.equal(await button('Full score').getAttribute('aria-pressed'),'true')
  await button('Instrumental playback').waitFor()
  await page.context().setOffline(false)
  assert.equal(await page.evaluate(() => window.recordingPlays),0)
  assert.deepEqual(errors, [])
  console.log('Offline reload, stored MIDI, favorites, sample playback and transcription passed.')
  if (!STUDIO_URL) await (await import('./updates.mjs')).testUpdates(browser, midiBytes)

  const phone = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:3,
    userAgent:'Mozilla/5.0 (Linux; Android 11; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' })
  const workers=[]
  phone.on('worker',worker=>workers.push(worker.url()))
  phone.on('pageerror', e=>errors.push(e.message))
  phone.setDefaultTimeout(16000)
  const profile = await phone.context().newCDPSession(phone)
  await profile.send('Emulation.setCPUThrottlingRate',{rate:4})
  await profile.send('Emulation.setHardwareConcurrencyOverride',{hardwareConcurrency:4})
  await phone.addInitScript(()=>{
    Object.defineProperty(navigator,'deviceMemory',{get:()=>2})
    window.testVoices=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(when,...args) {
      if (this.buffer?.duration>5) window.testVoices.push([when,this.context.currentTime])
      return start.call(this,when,...args)
    }
  })
  await phone.goto(target,{timeout:45000})
  const mobileButton=name=>phone.getByRole('button',{name,exact:true})
  const prompt=name=>phone.getByText(name,{exact:true})
  await mobileButton('Play my first note').tap()
  await prompt('Play C4').waitFor()
  assert.equal(await mobileButton('Auto-play').isDisabled(),true)
  await mobileButton('Show all keys').waitFor()
  for (const [width,height] of [[320,480],[360,564],[320,640],[480,320],[640,288],[720,320],[390,844],[412,915]]) {
    await phone.setViewportSize({width,height})
    await phone.waitForTimeout(300)
    const layout=await phone.locator('canvas').evaluate(c=>{
      const box=c.getBoundingClientRect()
      const keys=Math.min(box.height*.38,Math.min(166,Math.max(94,box.width*.112)),Math.max(82,box.height*.26))
      const controls=[...document.querySelectorAll('.controls button')].every(button=>{
        const b=button.getBoundingClientRect()
        return b.bottom<=innerHeight+.5 && b.right<=innerWidth+.5 &&
          button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
      })
      return {width:innerWidth,height:innerHeight,controls,
        overflow:document.body.scrollWidth>innerWidth || document.body.scrollHeight>innerHeight,
        pixels:c.width*c.height,scale:c.width/c.clientWidth,
        promptClear:document.querySelector('.instruction').getBoundingClientRect().bottom<=box.bottom-keys}
    })
    assert.ok(!layout.overflow && layout.controls && layout.promptClear &&
      layout.pixels<=2010000 && layout.scale<=2.01,JSON.stringify(layout))
    if (process.env.STUDIO_PREVIEW) await phone.screenshot({path:'test-results/lesson-'+width+'.png',scale:'css'})
  }
  const touchBox=await phone.locator('canvas').boundingBox()
  const tapKey=index=>phone.touchscreen.tap(touchBox.x+(index+.5)*touchBox.width/8,touchBox.y+touchBox.height-12)
  await tapKey(2)
  await phone.getByText(/Move one white key left/).waitFor()
  await tapKey(1)
  await prompt('Play D4').waitFor()
  await mobileButton('Pause').tap()
  // Interrupt a two-finger chord as Android does when the system consumes a gesture.
  const points=[1,3].map(i=>({id:i,x:touchBox.x+(i+.5)*touchBox.width/8,y:touchBox.y+touchBox.height-14}))
  const started=await phone.evaluate(()=>window.testVoices.length)
  await profile.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points})
  await phone.waitForFunction(n=>window.testVoices.length>=n+2,started)
  await profile.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
  await tapKey(1)
  await phone.waitForFunction(n=>window.testVoices.length>=n+3,started)
  await phone.locator('canvas').evaluate(c=>{
    window.backingResets=0
    new MutationObserver(records=>window.backingResets+=records.length)
      .observe(c,{attributes:true,attributeFilter:['width','height']})
  })
  await mobileButton('Show all keys').tap()
  await mobileButton('Zoom keyboard').waitFor()
  await mobileButton('Labels').tap()
  await mobileButton('Labels').tap()
  assert.equal(await phone.evaluate(()=>window.backingResets),0)
  await mobileButton('Upload').tap()
  await mobileButton('Close').tap()
  assert.ok(!workers.some(url=>url.includes('pitch.worker')),'Opening Upload started the model on a small device')
  await mobileButton('Library').tap()
  await phone.locator('.song-choice').filter({hasText:'Moonlight Sonata'}).tap()
  await mobileButton('Audio mixer').tap()
  await prompt('Acoustic samples').waitFor()
  await mobileButton('Close').tap()
  await mobileButton('Play').tap()
  await phone.waitForFunction(()=>window.testVoices.some(([at,now])=>at-now>.03))
  await mobileButton('Pause').tap()
  await phone.close()
  assert.deepEqual(errors,[])
  console.log('Mobile first lesson, corrective feedback, touch, DPR and scheduled audio passed with CPU throttling.')

} finally {
  await browser.close()
  server?.httpServer.close()
}
