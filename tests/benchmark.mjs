import {build,preview} from 'vite'
import {chromium} from 'playwright'
import {writeFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {study,synth,measure,verifyMidi} from './reference.mjs'
import assert from 'node:assert/strict'

const outDir='test-results/benchmark'
await build({logLevel:'error',build:{outDir,rollupOptions:{input:'tests/probe.mjs',output:{entryFileNames:'probe.js'}}}})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:4198,strictPort:true}})
let browser
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:[process.env.CPU?'--disable-webgl':'--enable-unsafe-swiftshader','--enable-precise-memory-info','--autoplay-policy=no-user-gesture-required']})
  const page=await browser.newPage()
  page.on('pageerror',error=>console.error(error))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  let body
  await page.route('**/fixture',route=>route.fulfill({body}))
  await page.route('**/bench',route=>route.fulfill({contentType:'text/html',
    body:'<canvas style="width:800px;height:400px"></canvas><script type="module" src="./probe.js"></script>'}))
  await page.goto('http://127.0.0.1:4198/bench')
  const vocal=await page.evaluate(()=>window.vocalStudy())
  console.log('Vocal midpoint check',JSON.stringify(vocal))
  assert.ok(vocal.checked>=.9*vocal.total,'Harmonic support in overlapping vocals')
  assert.ok(vocal.checked>vocal.tracker,'Independent voice model must improve the doubled residual')
  const cached=await page.evaluate(()=>window.cacheOrder())
  console.log('C5 cache under pressure',cached)
  assert.deepEqual(cached,{opening:3,withinBudget:true})
  const bank=await page.evaluate(()=>window.auditBank())
  assert.equal(bank.length,84)
  await writeFile('test-results/c5-attacks.json',JSON.stringify(bank))
  console.log('C5 audit',JSON.stringify(Object.fromEntries(['attack','retained','load'].map(key=>{
    const v=bank.map(row=>row[key]).sort((a,b)=>a-b)
    return [key,[v[0],v[41],v[79],v[83]]]
  }))))
  const cents=bank.map(row=>Math.abs(row.cents)).sort((a,b)=>a-b)
  console.log('Bank tuning',JSON.stringify({median:cents[41],p95:cents[79],max:cents.at(-1),
    review:bank.filter(n=>Math.abs(n.cents)>=35 || n.lowerRatio>=.5)}))
  // A soundboard null can leave the apparent fundamental below the
  // noise. Trust two stronger partials only if their pitch estimates agree.
  const deviations=bank.map(({key,cents,partials})=>{
    const [[a,power2],[b,power3]]=partials
    const inferred=power2>=4 && power3>=1 && Math.abs(a-b)<8
    const value=inferred?(a+b)/2:cents
    if(inferred) console.log('Harmonic estimate',key,cents,JSON.stringify(partials),value)
    assert.ok(Math.abs(value)<35,'Check sample tuning '+key+' at '+value+' cents')
    return Math.abs(value)
  }).sort((a,b)=>a-b)
  console.log('C5 absolute cents',deviations[41],deviations[79],deviations.at(-1))
  const effects=await page.evaluate(()=>window.auditEffects())
  assert.equal(effects.length,41)
  await writeFile('test-results/c5-effects.json',JSON.stringify(effects))
  console.log('C5 effects',effects.length,'max peak',Math.max(...effects.map(row=>row.peak)))
  const stress=await page.evaluate(()=>window.chordStress())
  console.log('C5 stress',JSON.stringify(stress))
  assert.ok(stress.peak>.01 && stress.peak<1 && stress.clipped===0 && stress.fallbacks===0)
  const regressions=[]
  const cases=[['ballad',0,120,44100],['swing',2,100,48000],['runs',-2,144,32000],['ballad',0,120,44100,true]]
  if(process.env.LONG) cases.push(['ballad',0,120,22050,false,46])
  for(const [style,key,bpm,rate,mixed=false,bars=3] of cases) {
    const ref=study(style,key,bpm,bars)
    await verifyMidi(ref)
    body=synth(ref,rate,null,style==='runs'?1:2,style==='swing')
    const mp3=style==='runs'
    if(mp3) {
      const proc=spawnSync('ffmpeg',['-loglevel','error','-i','pipe:0','-b:a','48k','-f','mp3','pipe:1'],{input:body})
      assert.equal(proc.status,0,'ffmpeg is required for the 48 kbps case')
      body=proc.stdout
      // A non-seekable MP3 stream lacks gapless metadata. Report the
      // decoded onset separately without moving the reference target.
      const decoded=spawnSync('ffmpeg',['-loglevel','error','-i','pipe:0','-ar','32000','-ac','1','-f','f32le','pipe:1'],{input:body})
      assert.equal(decoded.status,0)
      const x=new Float32Array(decoded.stdout.buffer,decoded.stdout.byteOffset,decoded.stdout.length/4)
      console.log('Stream MP3 first audible sample vs MIDI, ms',1000*(x.findIndex(v=>Math.abs(v)>.002)/32000-ref.notes[0].startTimeSeconds))
    }
    const result=await page.evaluate(args=>window.runScore(args),{name:style+(mp3?'.mp3':'.wav'),mixed})
    const scores=measure(ref,result,result.line,result.chords)
    if(bars===3){
      const attacks=result.notes.map(n=>[n.pitchMidi,+n.startTimeSeconds.toFixed(3),+n.durationSeconds.toFixed(3),+n.confidence?.toFixed(2)])
      console.log('Generated attacks',style,JSON.stringify(attacks))
      console.log('Analysis',JSON.stringify(result.audit))
    } else {
      // A long study may contain a correct detection which loses to a
      // later fragment during monophonic path selection. Log just the
      // generated study, in bounded blocks, to reproduce that path.
      for(let i=0;i<result.notes.length;i+=48) {
        const block=result.notes.slice(i,i+48).map(n=>[n.pitchMidi,n.startTimeSeconds,n.durationSeconds,
          n.amplitude,n.confidence,n.reason])
        console.log('Study block',JSON.stringify(block))
      }
      console.log('Study beat',result.beat)
    }
    const natural=measure(ref,{...result,notes:result.natural},[],[]).full
    console.log(JSON.stringify({style,mixed,bars,ms:result.ms,heapMiB:result.heapMiB,...scores,natural}))
    await writeFile('test-results/'+style+(mixed?'-mix':'')+(bars>3?'-long':'')+'.json',JSON.stringify(result))
    // Keep collecting diagnostics for the other cases on a musical
    // regression. Runtime and heap numbers remain device-dependent.
    if(bars===3) {
      const check=(ok,metric)=>{if(!ok) regressions.push({style,mixed,metric})}
      if(mp3) check(scores.full.medianMs<10 && scores.full.p95Ms<30,'MP3 priming and attack timing')
      if(style==='swing') check(scores.full.extra<=1 && scores.full.p95Ms<30,'inverted stereo and swing')
      if(mixed) check(scores.full.p95Ms<30,'mixed onset timing')
      check(scores.melody.recall===1 && scores.melody.f1>=.9,'melody')
      check(scores.bass.recall===1 && scores.bass.f1>=.7,'bass')
      check(scores.full.f1>=.9 && scores.full.repeats===0,'attacks')
      check(scores.chordLabel===1 && scores.chordPitchSet===1,'chords')
      check(scores.beatMs!==null && scores.beatMs<60 && scores.bpmError<2,'pulse')
    } else {
      assert.ok(Number.isFinite(scores.full.durationMs) && scores.full.durationMs<40,'Long-study key durations')
      for(const role of ['voice','bass','harmony']){
        const part=scores.full.releases[role]
        assert.ok(part?.count>0 && part.maeMs<40,role+' duration error')
      }
      assert.equal(scores.melody.recall,1,'Long-study melody')
      assert.equal(scores.bass.recall,1,'Long-study bass')
      assert.ok(scores.full.f1>=.98 && scores.full.repeats===0,'Long-study attacks')
      assert.ok(scores.full.p95Ms<45 && Math.abs(scores.full.driftMsPerMinute)<10,'Long-study timing')
    }
    if(style==='ballad' && !mixed && bars===3) {
      for(const speed of Array.from({length:21},(_,i)=>(i+5)/20)) console.log('Roll',await page.evaluate(v=>window.sync(v),speed))
      if(process.env.AUDITION) for(const part of ['full','melody','bass','chords']) {
        const data=await page.evaluate(p=>window.capture(p),part)
        await writeFile('test-results/'+part+'.wav',Buffer.from(data.split(',')[1],'base64'))
      }
      if(process.env.QUICK) break
    }
  }
  if(process.env.LONG) {
    const contacts=[]
    for(let i=5;i<=25;i++){
      const sample=await page.evaluate(v=>window.contact(v),i/20)
      console.log('Contact',JSON.stringify(sample))
      assert.equal(sample.fallbacks,0)
      assert.ok(sample.peak<1 && Number.isFinite(sample.contactMs))
      contacts.push(sample)
    }
    // Keep the original speed sweep. Repeat representative speeds with
    // slow script execution and inspect the actual rendered C5 waveform.
    const profile=await page.context().newCDPSession(page)
    await profile.send('Emulation.setCPUThrottlingRate',{rate:6})
    try{
      const speeds=process.env.CONTACT_SWEEP ? contacts.map(c=>c.speed) : [.5,1,1.25]
      for(const speed of speeds){
        const sample=await page.evaluate(v=>window.contact(v),speed)
        console.log('6x contact',JSON.stringify(sample))
        assert.equal(sample.fallbacks,0)
        assert.ok(sample.peak<1 && Number.isFinite(sample.contactMs))
      }
    }finally{
      await profile.send('Emulation.setCPUThrottlingRate',{rate:1})
      await profile.detach()
    }
    await writeFile('test-results/contacts.json',JSON.stringify(contacts))
  }
  assert.deepEqual(regressions,[],'Musical regression '+JSON.stringify(regressions))
} finally { await browser?.close();await server.close() }
