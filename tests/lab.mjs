import {build,preview} from 'vite'
import {chromium} from 'playwright'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {measure,evaluate,verifyMidi} from './reference.mjs'
import {score,render,corpus} from './corpus.mjs'

const outDir='test-results/lab'
await build({logLevel:'error',build:{outDir,rollupOptions:{input:'tests/probe.mjs',output:{entryFileNames:'probe.js'}}}})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:4212}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
let browser
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:[process.env.CPU?'--disable-webgl':'--enable-unsafe-swiftshader','--enable-precise-memory-info','--autoplay-policy=no-user-gesture-required']})
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  let body
  await page.route('**/fixture',route=>route.fulfill({body}))
  await page.route('**/bench',route=>route.fulfill({contentType:'text/html',
    body:'<canvas></canvas><script type="module" src="./probe.js"></script>'}))
  await page.goto(origin+'/bench')
  const sets=process.env.SET==='held'?[true]:process.env.SET==='development'?[false]:[false,true]
  for(const holdout of sets){
    const results=[]
    for(const spec of corpus(holdout)){
      const [style,,,rate,kind,codec]=spec
      const ref=score(spec,holdout)
      await verifyMidi(ref)
      body=render(ref,spec)
      const song=await page.evaluate(args=>window.runScore(args),{name:style+(codec?'.mp3':'.wav'),mixed:kind==='choir'})
      const {ms,heapMiB}=song
      const report={style,holdout,rate,ms,heapMiB,...measure(ref,song,song.line,song.chords),
        natural:evaluate(ref.notes,song.natural),
        vocal:song.residualLine?evaluate(ref.notes.filter(n=>n.role==='voice'),song.residualLine):undefined}
      console.log(JSON.stringify(report))
      assert.ok(song.notes.every(n=>Number.isFinite(n.startTimeSeconds+n.durationSeconds+n.amplitude) &&
        n.startTimeSeconds>=0 && n.durationSeconds>0))
      assert.ok(song.natural.length>0 && report.full.hits>0)
      // Keep floors common to both partitions. Do not turn individual
      // study scores into targets for the transcription engine.
      assert.ok(report.full.f1>=.5 && report.melody.recall>=.75,style+' note coverage')
      assert.ok(report.full.medianMs<30 && report.full.p95Ms<80,style+' timing')
      if(report.vocal) assert.ok(report.vocal.f1>=.8,style+' isolated lead')
      results.push(report)
    }
    await writeFile('test-results/'+(holdout?'held':'development')+'.json',JSON.stringify(results,null,2))
  }
  assert.deepEqual(errors,[])
}finally{await browser?.close();await server.close()}
