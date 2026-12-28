// Original studies only. The two sets use different contours, rhythm,
// voicings, timbres and keys. Reference events precede all synthesis.
import {songFromNotes} from '../src/music.ts'
import {spawnSync} from 'node:child_process'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

export function corpus(holdout) {
  return holdout ? [
    ['concert',-3,91,44100,'c5'],
    ['soul',1,103,48000,'choir','tagged'],
    ['chamber',-2,124,32000,'strings'],
    ['syncopated',-1,151,44100,'synth','stream'],
  ] : [
    ['rubato',0,84,48000,'c5'],
    ['swing-jazz',2,119,44100,'guitar'],
    ['triplets',-4,138,32000,'synth','tagged'],
    ['quiet-pop',0,105,22050,'choir'],
  ]
}

export function score(spec,holdout){
  const [style,key,bpm,,instrument]=spec
  let at=holdout?.347:.23
  const beat=60/bpm,notes=[],beats=[],chords=[]
  const event=(role,p,t,len,v)=>notes.push({role,pitchMidi:p+key,startTimeSeconds:t,
    durationSeconds:len,amplitude:v,channel:['voice','bass','harmony','backing'].indexOf(role)})
  const melody=holdout?[74,71,73,72,76,77,74,72]:[70,72,75,73,72,71,69,72]
  const roots=holdout?[38,41]:[36,39]
  for(let i=0;i<8;i++){
    const bar=i>>2, root=roots[bar]
    const pace=beat*(instrument==='c5'?1+.11*Math.sin(i*1.73):bar?.94:1)
    beats.push(at)
    if(i%4===0){
      const jazz=instrument==='guitar'||instrument==='choir'
      const shape=jazz?[0,3,7,10]:bar?[0,4,7]:[0,3,7]
      chords.push({at,root:(root+key)%12,quality:jazz?'m7':bar?'':'m',
        pcs:shape.map(d=>(root+key+d)%12)})
      for(const [j,interval] of shape.entries())
        event('harmony',root+12+interval,at+j*(instrument==='guitar'?.014:.003),pace*3.46,.33+.04*j)
    }
    const walking=instrument==='guitar'||instrument==='strings'
    if(walking||i%2===0) event('bass',root+(walking?[0,3,5,2][i%4]:0),at,pace*(walking?.85:1.81),.62)
    const p=melody[i]
    const division=instrument==='synth'?3:instrument==='guitar'||i===3?2:1
    for(let j=0;j<division;j++){
      const swing=instrument==='guitar'
      const start=swing?j*2/3:j/division
      const gap=swing?(j?1/3:2/3):1/division
      event('voice',p+(j===0?0:j===1?1:-2),at+pace*start,pace*gap*.88,.57+.27*(i%4)/3)
    }
    if(instrument==='choir' && i%2===0) event('backing',p-5,at+.035,.77*pace,.31)
    if(instrument==='strings' && i===3) event('harmony',p-12,at+.061,.68*pace,.45)
    at+=pace
  }
  return {...songFromNotes(style,'Generated',notes,at+.45,beat,'Audio'),chords,beats}
}

const bank=new Map()
function hammer(p,v,rate) {
  // The bank covers C2 through C7. Repitch its nearest edge sample
  // for the remaining keys, exactly as in the studio. Preserve the score.
  const root=Math.max(36,Math.min(96,3*Math.round(p/3))),layer=v>.7?11:v>.48?8:4,key=root+'-'+layer
  if(!bank.has(key)){
    const data=spawnSync('ffmpeg',['-v','error','-i','public/c5-v1/'+key+'.mp3','-ac','1','-ar','44100',
      '-t','5','-f','f32le','-'],{maxBuffer:2e6})
    if(data.status!==0) throw Error('Missing sample '+key)
    const a=new Float32Array(data.stdout.buffer,data.stdout.byteOffset,data.stdout.length/4)
    bank.set(key,a.subarray(Math.max(0,a.findIndex(x=>Math.abs(x)>.005)-44)))
  }
  const x=bank.get(key),speed=44100/rate*2**((p-root)/12)
  return i=>{
    const pos=i*speed,k=Math.floor(pos)
    return (x[k]??0)*(1-pos+k)+(x[k+1]??0)*(pos-k)
  }
}

export function render(ref,spec) {
  const [style,,,rate,kind,codec]=spec
  const channels=kind==='guitar'?1:2
  const length=Math.ceil(ref.duration*rate)
  const left=new Float32Array(length),right=left.slice()
  let seed=17091
  const noise=()=>((seed=seed*16807%2147483647)/2147483647-.5)
  for(const n of ref.notes) {
    const vocal=kind==='choir' && ['voice','backing'].includes(n.role)
    const hz=440*2**((n.pitchMidi-69+(kind==='strings'?.18:0))/12)
    const sample=kind==='c5'?hammer(n.pitchMidi,n.amplitude,rate):null
    let phase=0
    const pan=vocal?0:n.role==='bass'?-.08:n.pitchMidi%2?.3:-.32
    for(let j=0;j<n.durationSeconds*rate;j++){
      const i=j+Math.round(n.startTimeSeconds*rate),t=j/rate
      const vibrato=vocal?.024*Math.sin(34*t)*Math.min(1,t*8):0
      phase+=2*Math.PI*hz*(1+vibrato)/rate
      const a=kind==='strings'?.069:vocal?.023:.006
      const fade=Math.min(1,t/a,(n.durationSeconds-t)/.019)
      const envelope=Math.exp(-t*(kind==='guitar'?2.2:kind==='strings'?.14:.55))
      const signal=sample?sample(j):envelope*(Math.sin(phase)+
        (vocal?.83:.32)*Math.sin(phase*2)+(kind==='synth'?.47:.16)*Math.sin(phase*3)+
        (kind==='strings'?.2:.03)*Math.sin(phase*5))
      const v=.19*n.amplitude*fade*signal
      left[i]+=v*(1-pan)
      right[i]+=v*(1+pan)
    }
  }
  if(kind==='synth'||kind==='choir') for(const at of ref.drums??ref.beats) {
    for(let j=0;j<rate*.18;j++){
      const i=Math.round(at*rate)+j,t=j/rate
      const kick=.19*Math.exp(-21*t)*Math.sin(2*Math.PI*t*(115-248*t))
      left[i]+=kick+.11*noise()*Math.exp(-60*t)
      right[i]+=kick+.11*noise()*Math.exp(-60*t)
    }
  }
  const data=Buffer.alloc(length*channels*2)
  for(let i=0;i<length;i++) for(let c=0;c<channels;c++){
    const x=c?right:left
    const room=kind==='strings'||kind==='guitar'
    const v=(style==='quiet-pop'?.067:1)*(x[i]+(room?.19*(x[i-Math.round(.063*rate)]??0)+noise()*.003:0))
    data.writeInt16LE(Math.round(32767*Math.max(-1,Math.min(1,v))),2*(i*channels+c))
  }
  const tmp=mkdtempSync(join(tmpdir(),'lumina-'))
  try{
    const out=codec==='tagged'?join(tmp,'tag.mp3'):'-'
    const format=codec?['-c:a','libmp3lame','-b:a',codec==='stream'?'64k':'160k','-f','mp3']:
      ['-c:a',kind==='c5'?'pcm_s24le':'pcm_s16le','-f','wav']
    const r=spawnSync('ffmpeg',['-v','error','-f','s16le','-ar',String(rate),'-ac',String(channels),'-i','-',...format,out],
      {input:data,maxBuffer:16e6})
    if(r.status!==0)throw Error(String(r.stderr))
    return out==='-'?r.stdout:readFileSync(out)
  }finally{rmSync(tmp,{recursive:true,force:true})}
}

// Additional, independently authored phrases. These partitions are
// separate from the 13 historical studies and their regression gates.
// Use a separate seed and a new contour per instrument for the final
// check. Freeze these before evaluating either build.
function contour(seed,start){
  const steps=[-5,-3,-1,0,2,4,5]
  return Array.from({length:12},()=>{
    seed=seed*16807%2147483647
    const step=steps[seed%steps.length]
    start+=start+step>80 || start+step<65 ? -step : step
    return start
  })
}

export const studies={
  reserve:[
    ['reserve-keys',-1,104,44100,'c5',null,contour(8731,71)],
    ['reserve-strings',1,114,48000,'strings',null,contour(98788,72)],
    ['reserve-vocal',-2,118,44100,'choir','tagged',contour(63499,69)],
    ['reserve-pickup',2,129,32000,'guitar','stream',contour(70331,75)],
    ['reserve-pulse',0,156,48000,'synth','stream',contour(11711,73)]
  ],
  validation:[
    ['broken-sixths',1,111,48000,'c5',null,[72,67,75,70,77,73,68,70,71,76,72,69]],
    ['low-vowels',0,101,44100,'choir','tagged',[57,60,62,59,64,62,60,59,58,60,64,62]]
  ],
  independent:[
    ['modulating-strings',2,98,32000,'strings',null,[69,71,72,76,74,79,77,75,80,79,77,73]],
    ['offbeat-rock',-1,132,44100,'guitar','stream',[72,75,72,67,70,71,75,70,73,68,71,75]],
    ['high-vowels',0,148,48000,'choir',null,[74,72,71,74,71,69,67,72,74,71,75,72]],
    ['electric-pickup',1,152,32000,'synth','stream',[68,71,69,73,75,72,69,72,75,71,70,75]]
  ]
}

export function phrase([name,key,bpm,,kind,,line]){
  const beat=60/bpm,notes=[],beats=[],chords=[]
  const add=(role,pitch,at,length,amplitude)=>notes.push({
    pitchMidi:pitch+key,startTimeSeconds:at,durationSeconds:length,amplitude,role,
    channel:['voice','bass','harmony','backing'].indexOf(role)})
  let t=.51
  add('voice',line[0]-2,t-beat*.45,.34*beat,.43)
  for(let i=0;i<12;i++){
    const measure=Math.floor(i/4),pace=beat*[1,.93,1.08][measure]
    const root=[36,41,39][measure],minor=measure===1
    if(i%4===0){
      const shape=[0,minor?3:4,7]
      chords.push({at:t,root:(root+key)%12,quality:minor?'m':'',pcs:shape.map(p=>(p+root+key)%12)})
      for(const [j,p] of shape.entries())add('harmony',root+12+p,t+.012*j,pace*(3.4-j*.11),.36+j*.04)
    }
    if(i%2===0)add('bass',root+(i%4? -5:0),t,pace*1.6,.56)
    const offset=kind==='guitar' && i%2===1?.28:0
    add('voice',line[i],t+pace*offset,pace*(.86-offset),.59+.05*(i%4))
    if(kind==='choir' && i%4===1)add('backing',line[i]+(line[i]<64?4:-3),t+.018,pace*.7,.26)
    beats.push(t)
    t+=pace
  }
  return {...songFromNotes(name,'Generated',notes,t+.34,beat,'Audio'),beats,chords}
}

// Separate release checks. Keep the score and synthesis parameters fixed
// when comparing builds. Drum accents below are never MIDI key targets.
studies.spacing=[
  ['steady-density',0,120,32000,'synth','tagged'],
  ['quiet-keys',2,96,44100,'c5'],
  ['changing-pulse',-2,112,44100,'strings'],
  ['doubled-voice',1,108,44100,'choir','tagged']
]

export function spacing([name,key,bpm,,kind]){
  const beat=60/bpm,notes=[],beats=[],chords=[],rests=[]
  const add=(channel,pitch,time,length,amplitude)=>notes.push({
    channel,role:['voice','bass','harmony','backing'][channel],
    pitchMidi:pitch+key,startTimeSeconds:time,durationSeconds:length,amplitude})
  const expressive=kind==='strings',quiet=kind==='c5'
  let t=.52
  for(let bar=0;bar<4;bar++){
    const root=[36,41,38,43][bar],minor=bar===2
    const pace=beat*(expressive?[1,.8,.95,1.22][bar]:1)
    const triad=[0,minor?3:4,7]
    if(bar===2){rests.push([t,t+beat*2]);t+=beat*2}
    add(1,root,t,pace*3.85,.63)
    if(!quiet || bar%2){
      chords.push({at:t,root:(root+key)%12,quality:minor?'m':'',pcs:triad.map(v=>(v+root+key)%12)})
      for(const [j,v] of triad.entries()) add(2,root+12+v,t+.014*j,pace*3.55,j===1?.19:.37)
    }
    for(let i=0;i<4;i++){
      beats.push(t)
      const count=kind==='synth'?bar+1:quiet?1:i===2?3:1
      const step=pace/count
      for(let j=0;j<count;j++){
        const pitch=[69,71,71,72,76,74,72,69][(4*bar+i+j)%8]
        add(0,pitch,t+j*step,step*.81,.69)
        if(kind==='choir' && i===1)add(3,pitch-4,t+.023,step*.77,.26)
      }
      t+=pace
    }
  }
  const drums=beats.filter((_,i)=>i%2===0)
  return {...songFromNotes(name,'Generated',notes,t+.65,beat,'Audio'),beats,chords,rests,drums}
}

// Independent release studies. Keep outside SET=all so the 839-reference
// comparison stays reproducible. The melody, bass inversions and rests
// below are specified before synthesis and before running either engine.
export const recital=[
  ['waltz',2,109,44100,'c5'],
  ['string-trio',-3,97,32000,'strings'],
  ['answer',0,125,48000,'choir','tagged'],
  ['fingerstyle',1,133,44100,'guitar','stream']
]
export function recitalScore([name,key,bpm,,kind]){
  const beat=60/bpm,notes=[],beats=[],chords=[],rests=[]
  const lines={
    c5:[72,74,75,75,77,79,80,79,75,74,72,72],
    strings:[69,72,76,77,76,74,74,73,72,71,72,69],
    choir:[71,69,71,74,73,71,67,69,67,65,67,69],
    guitar:[76,74,72,71,72,74,77,76,74,72,71,72]
  }
  const add=(channel,pitch,time,length,level)=>notes.push({channel,pitchMidi:pitch+key,
    role:['voice','bass','harmony'][channel],startTimeSeconds:time,durationSeconds:length,amplitude:level})
  let t=.43
  for(let bar=0;bar<4;bar++){
    const [bass,root,quality,...keys]=[[40,0,'',48,55],[41,5,'',53,57,60],[38,7,'',50,55,59],[45,9,'m',52,57,60]][bar]
    const pace=beat*[1,.96,1.03,1.1][bar]
    if(bar===2){rests.push([t,t+beat]);t+=beat}
    chords.push({at:t,root:(root+key)%12,quality,pcs:[0,quality?3:4,7].map(v=>(v+key+root)%12)})
    add(1,bass,t,2.75*pace,.52)
    keys.forEach((p,j)=>{
      const roll=kind==='guitar'?.075*j:.012*j
      add(2,p,t+roll,2.51*pace-roll,.28+.04*j)
    })
    for(let i=0;i<3;i++){
      beats.push(t)
      add(0,lines[kind][3*bar+i],t,pace*(i===1?.58:.91),[.48,.61,.74,.63][bar]+[.06,0,-.06][i])
      t+=pace
    }
  }
  return {...songFromNotes(name,'Generated',notes,t+.51,beat,'Audio'),beats,chords,rests}
}

// Frozen release partition. Keep its scores out of SET=all and do not
// use these performances to select thresholds. The long takes cross a
// 30 s analysis seam mid-phrase, with repeated keys and a held bass.
export const sessions=[
  ['lanterns',1,103,44100,'c5'],
  ['silk',-2,115,32000,'strings'],
  ['lift',0,138,44100,'choir','tagged'],
  ['dotted',2,121,48000,'guitar','stream'],
  ['pocket',-1,127,32000,'synth','tagged']
]
export function sessionScore([name,key,bpm,,kind]){
  const beat=60/bpm,notes=[],beats=[],chords=[],rests=[],drums=[]
  const add=(channel,pitch,at,length,level)=>notes.push({pitchMidi:pitch+key,channel,
    role:['voice','bass','harmony'][channel],amplitude:level,startTimeSeconds:at,durationSeconds:length})
  let at=.47
  const long=kind==='c5' || kind==='synth'
  const line={c5:[72,75,74,69,70,70,68,66,70,72,67,69,74,76,68,67],
    synth:[67,74,71,70,67,68,66,66,65,67,68,71,72,74,68,72],
    strings:[70,69,69,67,66,68,70,72,75,73,72,69,70,67,71,70],
    guitar:[68,73,71,68,71,75,73,74,71,70,70,66,67,68,73,74],
    choir:[66,71,73,73,69,70,72,71,74,73,70,68,66,70,67,68]}[kind]
  for(let bar=0;bar<(long?18:4);bar++){
    const pace=beat*(kind==='synth'?1:[1,.97,.84,1.12][bar%4])
    if(bar%4===2){rests.push([at,at+beat]);at+=beat}
    const root=[38,34,41,36][bar%4],quality=bar%4===0?'m':''
    const tones=[0,quality?3:4,7]
    chords.push({at,root:(root+key)%12,quality,pcs:tones.map(v=>(v+root+key)%12)})
    add(1,root,at,pace*3.78,.55)
    for(const [j,tone] of tones.entries()){
      if(!j && bar%2)continue
      const delay=(kind==='guitar'?.065:.012)*j
      add(2,root+12+tone,at+delay,pace*3.49-delay,j===1?.19:.34)
    }
    for(let i=0;i<4;i++){
      const index=bar*4+i
      beats.push(at)
      if(i%2===0)drums.push(at)
      const count=kind==='synth' && (bar%4===3 || i===2)?2:1
      const gap=pace/count
      for(let j=0;j<count;j++){
        const delay=kind==='guitar' && i%2?.24:0
        add(0,line[(index+j+Math.floor(bar/4)*3)%line.length],at+gap*(j+delay),gap*(.82-delay),.62)
      }
      at+=pace
    }
  }
  return {...songFromNotes(name,'Generated',notes,at+.64,beat,'Audio'),beats,chords,rests,drums}
}
