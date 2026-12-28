// Stress the complete audio path with a generated performance. Leave
// the ten-minute run selectable so release checks stay small.
import {build,preview} from 'vite'
import {writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {study,synth,verifyMidi,evaluate} from './reference.mjs'
import assert from 'node:assert/strict'

const seconds=Number(process.env.SECONDS_TO_TEST??30)
assert.ok([30,180,300,600,1800].includes(seconds))
const heap=Number(process.env.HEAP_MIB??0)
assert.ok(!heap || (Number.isInteger(heap) && heap>=64))
const outDir='test-results/endurance-'+seconds
await build({logLevel:'error',build:{outDir,rollupOptions:{input:'tests/probe.mjs',output:{entryFileNames:'probe.js'}}}})
// Serve PCM directly. A half-hour WAV expanded to a base64 CDP
// message can close Chromium before the decoder even sees the file.
let body=Buffer.from('broken RIFF data')
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:4233},plugins:[{
  name:'endurance-fixture',
  configurePreviewServer(server){
    server.middlewares.use('/fixture',(_req,res)=>{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Type','audio/wav')
      res.end(body)
    })
  }
}]})
let browser
try {
  const ref=study('ballad',-1,120,seconds/2)
  await verifyMidi(ref)
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:[...(heap?['--js-flags=--max-old-space-size='+heap]:[]),process.env.CPU?'--disable-webgl':'--enable-unsafe-swiftshader','--enable-precise-memory-info','--autoplay-policy=no-user-gesture-required']})
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  await page.addInitScript(()=>Object.defineProperty(navigator,'deviceMemory',{value:2}))
  await page.route('**/bench',route=>route.fulfill({contentType:'text/html',
    body:'<canvas></canvas><script type="module" src="./probe.js"></script>'}))
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/bench')
  const limits=await page.evaluate(()=>({deviceGiB:navigator.deviceMemory,
    heapLimitMiB:(performance.memory?.jsHeapSizeLimit??0)/1048576}))
  console.log('Memory hints and V8 limit',limits)
  const run=()=>page.evaluate(async()=>{
    const {notes,ms,heapMiB}=await window.runScore({name:'generated.wav',mixed:false})
    return {notes,ms,heapMiB}
  })
  await assert.rejects(run(),/Cannot decode/)
  body=synth({...ref,notes:[],duration:1.5},22050)
  await assert.rejects(run(),/No clear notes/)
  body=synth(ref,22050)
  await page.evaluate(()=>window.cancelAnalysis())
  const result=await run()
  assert.ok(result.notes.length>0)
  const at=result.notes.at(-1).startTimeSeconds
  assert.ok(at>seconds-2 && at<seconds+1)
  console.log(JSON.stringify({seconds,attacks:result.notes.length,last:at,ms:result.ms,heapMiB:result.heapMiB}))
  // A repeated key and a lost key can cancel in a total note count.
  // Match each MIDI attack, including around the 30-second seams.
  for(const tolerance of [.05,.09]){
    const {hits,falsePositive,falseNegative,f1,durationMs,driftMsPerMinute}=evaluate(ref.notes,result.notes,tolerance)
    console.log('Endurance matches',JSON.stringify({tolerance,hits,falsePositive,falseNegative,f1,durationMs,driftMsPerMinute}))
  }
  if(process.env.PLAY_THROUGH){
    const passes=process.env.REPLAY==='1'?2:1
    for(let pass=1;pass<=passes;pass++){
      const playback=await page.evaluate(()=>window.playThrough())
      playback.drained=await page.evaluate(()=>window.drained())
      const label=pass===1?'':'-replay'

      await writeFile('test-results/playback-'+seconds+label+'.json',JSON.stringify(playback,null,2))
      console.log('Playback',pass,JSON.stringify({...playback,checkpoints:playback.checkpoints.length}))
      assert.ok(playback.last>=seconds && playback.elapsed>=seconds-.1)
      assert.equal(playback.backwards,0)
      assert.equal(playback.missing,0)
      assert.equal(playback.drained.scheduled,0)
      assert.equal(playback.drained.active,0)
    }
  }
}finally{await browser?.close();await server.close()}
