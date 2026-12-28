import {build,preview} from 'vite'
import {chromium} from 'playwright'
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {measure,evaluate,verifyMidi,summary} from './reference.mjs'
import {exercise,transfer} from './transfer.mjs'
import {score,render,corpus,studies,phrase,spacing,recital,recitalScore,sessions,sessionScore} from './corpus.mjs'

// Concurrent studies must not replace each other's worker or model
// files while Chromium is still importing successive recordings.
await mkdir('test-results',{recursive:true})
const outDir=await mkdtemp('test-results/lab-')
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
  const sets=process.env.SET==='all'?['development','held','transfer','validation','independent','reserve','spacing']:
    process.env.SET==='historical'?['development','held','transfer']:
    process.env.SET?[process.env.SET]:['development','held']
  const combined=[]
  for(const set of sets){
    assert.ok(['development','held','transfer','validation','independent','reserve','spacing','recital','sessions'].includes(set))
    const blind=set==='transfer'
    const holdout=['held','transfer','independent','reserve','spacing','recital','sessions'].includes(set)
    const extra=set==='sessions'?sessions:set==='recital'?recital:studies[set]
    const results=[]
    for(const spec of extra??(blind?transfer:corpus(holdout))){
      const [style,,,rate,kind,codec]=spec
      const ref=set==='sessions'?sessionScore(spec):set==='recital'?recitalScore(spec):set==='spacing'?spacing(spec):extra?phrase(spec):blind?exercise(spec):score(spec,holdout)
      await verifyMidi(ref)
      body=render(ref,spec)
      const song=await page.evaluate(args=>window.runScore(args),{name:style+(codec?'.mp3':'.wav'),mixed:kind==='choir',trace:!!process.env.TRACE_GENERATED})
      const {ms,heapMiB}=song
      if(process.env.TRACE_GENERATED){
        const dir='test-results/events-'+set
        await mkdir(dir,{recursive:true})
        await writeFile(dir+'/'+style+'.json',JSON.stringify({ref,song}))
      }
      const genre={guitar:'Guitar',c5:'Piano',synth:'Electronic',choir:'Vocals',strings:'Strings'}[kind]
      const report={style,genre,set,holdout,rate,ms,heapMiB,chordCount:ref.chords.length,
        strict:{...measure(ref,song,song.line,song.chords,.05),natural:evaluate(ref.notes,song.natural,.05)},
        ...measure(ref,song,song.line,song.chords),
        natural:evaluate(ref.notes,song.natural),
        vocal:song.residualLine?evaluate(ref.notes.filter(n=>n.role==='voice'),song.residualLine):undefined}
      if(report.vocal || blind) {
        report.modes=Object.fromEntries(Object.entries(song.modes).map(([mode,notes])=>{
          const {hits,extra,missing,f1,durationMs}=evaluate(ref.notes,notes)
          return [mode,{hits,extra,missing,f1,durationMs}]
        }))
      }
      console.log(JSON.stringify(report))
      assert.ok(song.notes.every(n=>Number.isFinite(n.startTimeSeconds+n.durationSeconds+n.amplitude) &&
        n.startTimeSeconds>=0 && n.durationSeconds>0))
      assert.ok(song.natural.length>0 && report.full.hits>0)
      if(extra){
        assert.ok(report.strict.full.hits<=report.full.hits && report.full.f1>=.5,style+' coverage')
        results.push(report)
        continue
      }
      // Keep floors common to both partitions. Do not turn individual
      // study scores into targets for the transcription engine.
      if(blind){
        // New material gets separate acceptance checks. The original
        // development and held partitions keep all their existing gates.
        assert.ok(report.full.f1>=.5 && report.melody.recall>=.65,style+' coverage')
        assert.ok(report.full.medianMs<45 && report.full.p95Ms<90,style+' timing')
        results.push(report)
        continue
      }
      assert.ok(report.full.f1>=.5 && report.melody.recall>=.75,style+' note coverage')
      assert.ok(report.full.medianMs<30 && report.full.p95Ms<80,style+' timing')
      if(report.vocal) assert.ok(report.vocal.f1>=.8,style+' isolated lead')
      results.push(report)
    }
    // The paired job runs the historical engine second using this same
    // harness and model bank. Keep detection and reduction scores separate.
    if(blind && process.env.CANDIDATE_RESULTS){
      const candidate=JSON.parse(await readFile(process.env.CANDIDATE_RESULTS,'utf8'))
      assert.deepEqual(candidate.map(r=>r.style),results.map(r=>r.style),'paired material')
      const sum=(rows,fn)=>rows.reduce((a,r)=>a+fn(r),0)
      for(const part of ['full','melody','bass','natural']){
        const f1=r=>r[part].f1
        assert.ok(sum(candidate,f1)>=sum(results,f1)-1e-8,part+' mean F1 regression')
      }
      const count=r=>r.full.hits
      const duration=r=>count(r)*r.full.durationMs
      const mean=rows=>sum(rows,duration)/sum(rows,count)
      assert.ok(sum(candidate,count)>=sum(results,count),'aggregate transfer recall')
      assert.ok(mean(candidate)<=mean(results),'matched transfer duration error')
      console.log('Paired transfer checks passed. Weighted duration MAE, ms',mean(results),mean(candidate))
    }
    combined.push(...results)
    await writeFile('test-results/'+set+'.json',JSON.stringify(results,null,2))
  }
  const aggregate=summary(combined)
  console.log('Summary',JSON.stringify(aggregate.all))
  await writeFile('test-results/'+(process.env.SET??'lab')+'-summary.json',JSON.stringify(aggregate,null,2))
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server.close()
  await rm(outDir,{recursive:true,force:true})
}
