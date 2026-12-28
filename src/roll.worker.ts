import { RollClock } from './timing.ts'
import { Scene, type RollState } from './rollScene.ts'
import type { PaintRequest, ClockUpdate } from './roll.ts'
import font from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url'

let scene:Scene
let frame=0
let score:PaintRequest['score']
let request:ClockUpdate
let layout:PaintRequest['layout']
let state:RollState
const lastKeys=new Set<number>()
let repaint=false
let origin=0
const cursor=new RollClock()

// Use the window clock for gestures and the audio cursor for note travel.
// A seek, frozen clock or Wait gate resets the prediction immediately.
function draw(frameTime:number){
  frame=0
  const {stamp,time,level,coast,stop,horizon}=request
  const now=performance.timeOrigin+frameTime
  const age=Math.max(0,now-stamp)
  const position=cursor.position(now,stamp,time,state.speed,stop,coast,horizon,request.restart)
  const [w,h,r,visible,first,labels,motion]=layout
  scene.layout(w,h,r,visible,first,labels,motion,repaint)
  repaint=false
  scene.paint(state,now-origin,position,level)
  const keys=scene.activeKeys
  let changed=keys.size!==lastKeys.size
  if(!changed)for(const p of keys)if(!lastKeys.has(p)){changed=true;break}
  if(changed){
    lastKeys.clear()
    for(const p of keys)lastKeys.add(p)
    self.postMessage({keys:[...keys]})
  }
  const moving=state.playing && !state.pending.size && age<horizon
  if(moving || scene.animating(state,now-origin))frame=requestAnimationFrame(draw)
}

self.onmessage=({data}:MessageEvent<PaintRequest|ClockUpdate|{prepare:PaintRequest['layout']}|{surface:OffscreenCanvas,origin:number}>)=>{
  if('surface' in data){
    origin=data.origin
    scene=new Scene(data.surface)
    const face=new FontFace('Geist Variable','url('+font+')',{weight:'100 900'})
    face.load().then(loaded=>{
      if('fonts' in self)(self.fonts as FontFaceSet).add(loaded)
      repaint=true
      if(request && !frame)frame=requestAnimationFrame(draw)
    }).catch(()=>{})
    return
  }
  if('prepare' in data){
    scene.layout(...data.prepare)
    return
  }
  if('state' in data){
    score=data.score??score
    if(!score)return
    layout=data.layout
    state={...score,...data.state}
  }
  if(!state)return
  if(data.restart!==undefined)cursor.reset()
  request=data
  if(!frame)frame=requestAnimationFrame(draw)
}
