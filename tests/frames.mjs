// Measure the built studio's real draw loop during a dense MIDI performance.
// Instrument the rAF callback inside the roll worker, separately from the UI.
// Do not count interpolated time as a rendered frame.
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {preview} from 'vite'
import {encodeMidi} from '../src/midi.ts'
import {study} from './reference.mjs'
import assert from 'node:assert/strict'

const complete=process.env.COMPLETE==='1'
const failures=[]
const seconds=Number(process.env.PROBE_SECONDS??10)
const song=study('runs',0,144,Math.ceil((seconds+5)*.6))
for(let i=0;i<song.beats.length;i++){
  const k=[48,53,55,50][(i>>2)%4]
  for(const p of [k+12,k+16,k+19])song.notes.push({pitchMidi:p,startTimeSeconds:song.beats[i],durationSeconds:.32,amplitude:.49})
}
song.notes.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
const recording=process.env.PROBE_AUDIO
const input=recording ? {
  name:'Frame study.mp3',mimeType:'audio/mpeg',buffer:await readFile(recording)
} : {
  name:'Frame study.mid',mimeType:'audio/midi',
  buffer:process.env.PROBE_MIDI ? await readFile(process.env.PROBE_MIDI) : Buffer.from(encodeMidi(song))
}
// Serve the production bundle with a measurement hook at the call to
// Scene.paint. Keep network caching and audio requests unmodified.
const worker=(await readdir('dist/assets')).find(f=>/^roll.worker-.*\.js$/.test(f))
assert.ok(worker,'Run npm run build before the frame probe')
const source=await readFile('dist/assets/'+worker,'utf8')
const draw=/(\.paint\([^,]+,[^,]+,)([\w$]+),/
assert.ok(draw.test(source),'Cannot find the production draw call')
const probe=`
  self.observed=[]
  const requestDraw=self.requestAnimationFrame.bind(self)
  self.requestAnimationFrame=fn=>requestDraw(time=>{
    const start=performance.now()
    self.cursor=undefined
    fn(time)
    if(Number.isFinite(self.cursor))self.observed.push([time,performance.now()-start,self.cursor])
  })
`+source.replace(draw,'$1(self.cursor=$2),')
const server=await preview({preview:{host:'127.0.0.1',port:4291},plugins:[{
  name:'observe-roll',
  configurePreviewServer(server){
    server.middlewares.use((req,res,next)=>{
      if(!req.url?.endsWith('/assets/'+worker))return next()
      res.setHeader('Content-Type','text/javascript')
      res.end(probe)
    })
  }
}]})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader']})
function stats(times,worker=false){
  const moving=worker?times.filter((row,i)=>!i || row[2]!==times[i-1][2]):times
  const unique=moving.length
  assert.ok(unique>1,'Playback never advanced')
  const dt=moving.slice(1).map(([t],i)=>t-moving[i][0]).sort((a,b)=>a-b)
  const step=worker && times.slice(1).map(([t,,at],i)=>Math.abs((at-times[i][2])*1000-(t-times[i][0]))).sort((a,b)=>a-b)
  const cost=times.map(([,t])=>t).sort((a,b)=>a-b)
  const q=(v,f)=>+v[Math.ceil(v.length*f)-1].toFixed(2)
  return {fps:+((unique-1)*1000/(times.at(-1)[0]-times[0][0])).toFixed(2),
    duplicatePositions:times.length-unique,p95:q(dt,.95),p99:q(dt,.99),worst:q(dt,1),late:dt.filter(t=>t>25).length,
    ...(worker ? {p95Draw:q(cost,.95),maxDraw:q(cost,1),p95Jitter:q(step,.95),
      maxJitter:q(step,1),jumps:step.filter(t=>t>8).length} :
      {p95DispatchLag:q(cost,.95),maxDispatchLag:q(cost,1)})}
}
// A window callback is an opportunity to update the UI. Worker paints
// are measured separately. Neither metric claims physical scanout.
function anomalies(rows,worker){
  const slow=[],motion=[]
  let last=rows[0][0]
  for(let i=1;i<rows.length;i++){
    const [t,,cursor]=rows[i],prev=rows[i-1]
    const interval=t-prev[0],at=t-rows[0][0]
    if(!worker || cursor!==prev[2]){
      if(t-last>25)slow.push({at,interval:t-last})
      last=t
    }
    const error=worker?(cursor-prev[2])*1000-interval:0
    if(Math.abs(error)>8)motion.push({at,error})
  }
  return {slow,motion}
}

async function fullPass(page,roll,profile,button,mobile,pass){
  const duration=await page.getByRole('slider',{name:'Song position'}).evaluate(el=>+el.max)
  assert.ok(duration>0)
  await roll.evaluate(()=>self.observed.length=0)
  const metrics=async()=>Object.fromEntries((await profile.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
  const before=await metrics()
  await page.evaluate(()=>{
    window.taps.length=0
    window.lateReports=[]
    window.long=[]
    window.times=[]
    const poll=time=>{
      window.times.push([time,performance.now()-time])
      window.frame=requestAnimationFrame(poll)
    }
    window.observer=new PerformanceObserver(list=>{
      for(const e of list.getEntries())window.long.push([e.startTime,e.duration])
    })
    window.observer.observe({type:'longtask'})
    document.querySelector('button.play').addEventListener('click',()=>{
      window.frame=requestAnimationFrame(poll)
    },{once:true,capture:true})
  })
  await button('Play').click()
  await button('Pause').waitFor()
  await button('Play').waitFor({timeout:(duration*1.25+15)*1000})
  const after=await metrics()
  const {times,long,taps,lateReports}=await page.evaluate(()=>{
    cancelAnimationFrame(window.frame)
    window.observer.disconnect()
    return {times:window.times,long:window.long,taps:window.taps,lateReports:window.lateReports}
  })
  await roll.evaluate(duration=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Missing final paint')),5000)
    function check(){
      if(self.observed.at(-1)?.[2]>=duration-.001){
        clearTimeout(timeout)
        resolve()
      }else setTimeout(check,20)
    }
    check()
  }),duration)
  const paints=await roll.evaluate(()=>self.observed)
  // Exclude idle preparation and the stationary end screen. Keep any
  // freezes inside playback in the interval and motion distributions.
  const first=paints.findIndex(row=>row[2]>0 && row[2]<duration)
  const end=paints.findIndex((row,i)=>i>first && row[2]>=duration-.001)
  assert.ok(first>=0 && end>first && paints[first][2]<1 && taps.length,'Incomplete playback')
  const frames=paints.slice(first,end+1)
  const ui=times
  const draws=stats(frames,true)
  const callbacks=stats(ui)
  const info={mobile,pass,cache:pass===1?'fresh profile':'replay',duration,throttle:6,
    sources:taps.length,lateStarts:taps.filter(v=>v<=0).length,longTasks:long.length,
    layoutCount:after.LayoutCount-before.LayoutCount,heapDelta:after.JSHeapUsedSize-before.JSHeapUsedSize,
    roll:draws,ui:callbacks}
  console.log(JSON.stringify(info))
  await mkdir('test-results',{recursive:true})
  await writeFile('test-results/frames-'+(mobile?'phone':'desktop')+'-'+pass+'.json',
    JSON.stringify({info,long,lateReports,windowStart:times[0][0],worker:anomalies(frames,true),window:anomalies(ui,false)}))
  const target=m=>m.fps>=59.9 && m.p95<=17 && m.p99<=18 && !m.late
  if(!target(draws) || !target(callbacks) || draws.jumps || long.length || info.lateStarts ||
      paints[end][2]-paints[first][2]<duration*.95 || draws.p95Jitter>=4)failures.push(info)
}

try{
  for(const mobile of [false,true]){
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},
      deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.addInitScript(()=>{
      window.taps=[]
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(when,...args){
        if(this.buffer?.duration>3){
          const clock=this.context.currentTime
          const lead=when-clock
          window.taps.push(lead)
          if(lead<=0 && window.lateReports)window.lateReports.push({
            source:window.taps.length,at:performance.now(),when,clock,offset:args[0]??0
          })
        }
        return start.call(this,when,...args)
      }
    })
    const profile=await page.context().newCDPSession(page)
    if(!recording)await profile.send('Emulation.setCPUThrottlingRate',{rate:6})
    await page.goto(server.resolvedUrls.local[0])
    const button=name=>page.getByRole('button',{name,exact:true})
    await button('Play my first note').waitFor()
    await page.locator('input[type=file]').first().setInputFiles(input)
    await page.getByRole('heading',{name:'Frame study'}).waitFor({timeout:recording?300000:30000})
    if(recording){
      await page.getByText('Natural Piano · Balanced',{exact:true}).waitFor()
      await profile.send('Emulation.setCPUThrottlingRate',{rate:6})
    }
    const roll=page.workers().find(w=>w.url().includes('roll.worker-'))
    assert.ok(roll,'no roll worker')
    if(complete){
      await profile.send('Performance.enable')
      for(let pass=1;pass<=3;pass++)await fullPass(page,roll,profile,button,mobile,pass)
      assert.deepEqual(errors,[])
      await page.close()
      continue
    }
    await roll.evaluate(()=>self.observed.length=0)
    await page.evaluate(()=>window.taps.length=0)
    await button('Play').click()
    await page.waitForTimeout(1000)
    const startup=await roll.evaluate(()=>self.observed.splice(0))
    const warmup=await page.evaluate(()=>window.taps.splice(0))
    const data=await page.evaluate(sec=>new Promise(resolve=>{
      const frames=[]
      function take(t){
        frames.push([t,performance.now()-t])
        if(t-frames[0][0]<sec*1000) requestAnimationFrame(take)
        else resolve({frames,attacks:window.taps.length,late:window.taps.filter(d=>d<=0).length})
      }
      requestAnimationFrame(take)
    }),seconds)
    const frames=await roll.evaluate(()=>self.observed)
    assert.ok(frames.length>1 && data.attacks>10,'Playback failed')
    const metrics=stats(frames,true)
    const initial={frames:startup.length,sources:warmup.length,lateStarts:warmup.filter(n=>n<=0).length}
    console.log(JSON.stringify({mobile,seconds,throttle:6,initial,sources:data.attacks,lateStarts:data.late,
      roll:metrics,ui:stats(data.frames)}))
    assert.ok(frames.at(-1)[2]-frames[0][2]>seconds*.95,'The roll stalled or ended early')
    assert.equal(data.late,0,'Late sample starts during playback')
    assert.equal(metrics.jumps,0,'Roll motion changed by more than half a frame')
    assert.ok(metrics.fps>=59 && metrics.p95<18 && metrics.p95Jitter<4,'Check roll cadence and timing')
    assert.deepEqual(errors,[])
    await page.close()
  }
  assert.equal(failures.length,0,'Full playback missed the pacing or timing targets')
}finally{await browser.close();await server.close()}
