import { useEffect, useRef, useState } from 'react'
import { getContext } from 'tone'
import type { Piano } from './piano.ts'
import type { Transport } from './transport.ts'
import { calibration, inputAge } from './timing.ts'

export function Calibration({piano,t}:{piano:Piano,t:Transport}) {
  const [ms,setMs]=useState(t.calibrationMs)
  const [count,setCount]=useState(-1)
  const run=useRef<AbortController | null>(null)
  const taps=useRef(new Map<number,number>())
  const epoch=useRef(0)
  useEffect(()=>()=>run.current?.abort(),[])
  function adjust(value:number) {
    t.calibrationMs=calibration(value)
    setMs(t.calibrationMs)
  }
  function stop() {
    run.current?.abort()
    setCount(-1)
  }
  async function start() {
    t.pause()
    stop()
    const controller=run.current=new AbortController()
    await piano.unlock()
    if(controller.signal.aborted) return
    taps.current.clear()
    setCount(0)
    const ctx=getContext()
    epoch.current=piano.clock()+.45
    const gain=ctx.createGain()
    gain.connect(ctx.rawContext.destination)
    const osc=ctx.createOscillator()
    osc.frequency.value=880
    osc.connect(gain)
    gain.gain.value=0
    for(let i=0;i<10;i++){
      const when=epoch.current+i*.6
      gain.gain.setValueAtTime(0,when)
      gain.gain.linearRampToValueAtTime(.1,when+.002)
      gain.gain.exponentialRampToValueAtTime(.0001,when+.06)
    }
    osc.start(epoch.current)
    osc.stop(epoch.current+5.5)
    const timer=setTimeout(stop,7000)
    controller.signal.onabort=()=>{clearTimeout(timer);osc.disconnect();gain.disconnect()}
  }
  function tap(timestamp:number) {
    const delta=piano.presentationClock()-inputAge(timestamp)-epoch.current
    const i=Math.round(delta/.6)
    if(i<0 || i>=10 || taps.current.has(i)) return
    taps.current.set(i,Math.round((delta-i*.6)*1000))
    const sorted=[...taps.current.values()].sort((a,b)=>a-b)
    setCount(sorted.length)
    if(sorted.length>=5) adjust(sorted[Math.floor(sorted.length/2)])
  }
  return <div className="panel-unit">
    <h3 className="row-title">Input timing <small>{ms} ms</small></h3>
    <input type="range" aria-label="Input timing" min={-200} max={200} value={ms} onChange={e=>adjust(+e.target.value)}/>
    <p>Positive values compensate for late taps. Only practice grading changes. Tap with at least five clicks to set the median.</p>
    <div className="panel-actions">
      {count<0 ? <button className="secondary" onClick={()=>void start()}>Calibrate</button> :
        <><button className="primary" onPointerDown={e=>tap(e.timeStamp)}
          onClick={e=>{if(e.detail===0)tap(e.timeStamp)}}>Tap · {count}</button>
        <button className="secondary" onClick={stop}>Stop clicks</button></>}
      <button className="secondary" onClick={()=>{stop();adjust(0)}}>Reset timing</button>
    </div>
  </div>
}
