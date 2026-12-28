// Compare local generated-study traces from two checkouts. A pooled
// recall improvement cannot offset a lost reference attack on another song.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {evaluate} from './reference.mjs'
import {corpus,studies,recital,sessions} from './corpus.mjs'
import {transfer} from './transfer.mjs'

const [baseline,candidate='test-results']=process.argv.slice(2)
assert.ok(baseline,'Pass the baseline test-results directory, then the candidate directory')
const groups=process.env.SET==='sessions'?{sessions}:process.env.SET==='recital'?{recital}:{development:corpus(false),held:corpus(true),transfer,...studies}
const time=n=>n.startTimeSeconds
const byTime=(a,b)=>time(a)-time(b)
const parts={
  full:[()=>true,s=>s.notes],
  natural:[()=>true,s=>s.natural],
  melody:[n=>n.role==='voice',s=>s.line],
  bass:[n=>n.role==='bass',s=>s.notes.filter(n=>n.pitchMidi<48)],
  soloMelody:[n=>n.role==='voice',s=>s.parts.Melody],
  soloBass:[n=>n.role==='bass',s=>s.parts.Bass]
}

function trace(ref,notes,tolerance){
  const expected=ref.slice().sort(byTime)
  const free=new Set(notes.slice().sort(byTime)),matched=new Map()
  for(const n of expected){
    const m=Array.from(free).find(m=>m.pitchMidi===n.pitchMidi && Math.abs(time(m)-time(n))<=tolerance)
    if(m){matched.set(n,m);free.delete(m)}
  }
  const result=evaluate(ref,notes,tolerance)
  assert.equal(matched.size,result.hits)
  // Compare intervals within the same reference voice. A missing
  // landmark breaks a chain. Chord members are never a pulse.
  const last=new Map()
  let worstMs=0,worstRate=0
  for(const n of expected){
    const prev=last.get(n.role)
    last.set(n.role,n)
    if(!prev || !matched.has(n) || !matched.has(prev))continue
    const dt=time(n)-time(prev)
    if(dt<.1)continue
    const distance=time(matched.get(n))-time(matched.get(prev))
    worstMs=Math.max(worstMs,Math.abs(distance-dt)*1000)
    worstRate=Math.max(worstRate,Math.abs(distance/dt-1))
  }
  const lead=[...matched].filter(([n])=>n.role==='voice')
  const errors=lead.map(([n,m])=>time(m)-time(n))
  const leadTiming={switches:0,worstMs:0,worstSpeedPercent:0,
    driftMs:errors.length>1?1000*(errors.at(-1)-errors[0]):null}
  for(let i=1;i<lead.length;i++){
    const [a,b]=lead[i-1],[c,d]=lead[i]
    const refGap=time(c)-time(a),gap=time(d)-time(b)
    if(refGap<.1)continue
    const ratio=refGap/gap
    if(ratio<.55 || ratio>1.8)leadTiming.switches++
    leadTiming.worstMs=Math.max(leadTiming.worstMs,1000*Math.abs(gap-refGap))
    leadTiming.worstSpeedPercent=Math.max(leadTiming.worstSpeedPercent,100*Math.abs(ratio-1))
  }
  return {matched,result,worstMs,worstRate,leadTiming}
}

const regressions=[]
for(const [set,specs] of Object.entries(groups)){
  for(const [style] of specs){
    const read=async dir=>JSON.parse(await readFile(join(dir,'events-'+set,style+'.json'),'utf8'))
    const [before,after]=await Promise.all([read(baseline),read(candidate)])
    assert.deepEqual(before.ref,after.ref,style+' reference changed')
    const {ref}=after
    const report={style,versions:[before.song.analysisVersion,after.song.analysisVersion]}
    for(const tolerance of [.05,.09]){
      for(const [part,[accept,select]] of Object.entries(parts)){
        const notes=ref.notes.filter(accept)
        const [old,next]=[before,after].map(r=>trace(notes,select(r.song),tolerance))
        const lost=notes.filter(n=>old.matched.has(n) && !next.matched.has(n))
        const counts=({result:r})=>[r.hits,r.falsePositive,r.falseNegative]
        const silence=select(after.song).filter(n=>ref.rests?.some(([a,b])=>time(n)>a+.09 && time(n)<b-.09))
        const key=part+Math.round(tolerance*1000)
        report[key]={before:counts(old),after:counts(next),lost,silence:silence.length,
          extrasPerMinute:next.result.falsePositive*60/ref.duration,
          worstSpacingMs:next.worstMs,worstIntervalFraction:next.worstRate,lead:next.leadTiming}
        if(lost.length || next.result.falsePositive>old.result.falsePositive)regressions.push([style,key,lost])
      }
    }
    console.log(JSON.stringify(report))
  }
}
assert.deepEqual(regressions,[],'Review individual changed matches before release')
