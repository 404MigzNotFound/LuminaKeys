// Run after npm run build with Playwright Chromium and FFmpeg installed.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {study,synth} from './reference.mjs'

const fps=60, chapter=4.5, count=4*chapter*fps
const temp=await mkdtemp(join(tmpdir(),'lumina-'))
const output='docs/media/demo-walkthrough'

// Photograph the running controls, including the selected states. Use only
// the generated test study for import, in an empty, temporary browser profile.
async function controls(page) {
  const button=name=>page.getByRole('button',{name,exact:true})
  const snap=async locator=>{
    await page.mouse.move(0,0)
    return (await locator.screenshot({animations:'disabled'})).toString('base64')
  }
  await button('Explore the studio').click()
  await page.evaluate(()=>document.fonts.ready)
  await page.addStyleTag({content:'.speed,.modes{width:max-content}'})
  const modes=await snap(page.locator('.modes'))
  const speed=[]
  const slider=page.getByRole('slider',{name:'Practice speed'})
  for(let i=0;i<=10;i++){
    if(i)await slider.press('ArrowLeft')
    await slider.blur()
    assert.equal(Number(await slider.inputValue()),(20-i)/20)
    speed.push(await snap(page.locator('.speed')))
  }
  await button('Reset speed').click()
  await button('Audio mixer').click()
  const tone=async()=>[await snap(page.locator('.presets')),await snap(page.locator('.sound-range').last())]
  const grand=await tone()
  await button('Cinematic Piano').click()
  const cinema=await tone()
  await button('Close').click()

  await page.locator('input[type=file]').first().setInputFiles({
    name:'Evening Song.wav',mimeType:'audio/wav',buffer:synth(study('ballad',0,108,6),22050)
  })
  await page.getByRole('heading',{name:'Evening Song'}).waitFor({timeout:120000})
  await button('Practice').click()
  const density=page.locator('.segments').filter({has:button('Balanced')})
  const hands=page.locator('.segments').filter({has:button('Both')})
  const balanced=await snap(density)
  await button('Minimal').click()
  const minimal=await snap(density)
  return {speed,modes,grand,cinema,balanced,minimal,hands:await snap(hands)}
}

// Use the studio renderer on an exact clock. Screen recording in real time
// would repeat or drop frames whenever the host cannot present at 60 Hz.
async function compose({shots,fps,chapter}) {
  const {Scene}=await import('/src/rollScene.ts')
  const {Transport}=await import('/src/transport.ts')
  const {voices}=await import('/src/arrange.ts')
  const {naturalPiano}=await import('/src/natural.ts')
  const decode=async value=>{
    if(Array.isArray(value))return Promise.all(value.map(decode))
    const image=new Image()
    image.src='data:image/png;base64,'+value
    await image.decode()
    return image
  }
  for(const key in shots)shots[key]=await decode(shots[key])
  const logo=document.querySelector('h1 img')
  await logo.decode()
  const w=900,h=500,top=218
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  const roll=document.createElement('canvas')
  const scene=new Scene(roll)
  scene.layout(w,h-top,1,29,0,true,false)
  const player=new Transport()
  // Play four bars from Moonlight, thinning the second half with the
  // studio's Minimal arrangement. Repeat for lookahead across the seam.
  const {beat}=player.song, period=16*beat
  const opening=player.song.notes.filter(n=>n.startTimeSeconds<period)
  const minimal=naturalPiano(opening,voices(opening,beat),beat,'Minimal')
  const phrase=opening.filter(n=>n.startTimeSeconds<period/2)
    .concat(minimal.filter(n=>n.startTimeSeconds>=period/2))
  const notes=[0,period,2*period].flatMap(offset=>phrase.map(n=>({...n,startTimeSeconds:n.startTimeSeconds+offset})))
  const grid=Array.from({length:12},(_,i)=>({time:i*4*beat}))
  player.load({...player.song,notes,grid,duration:3*period})
  player.playing=true
  const bg='#0d0e17',ink='#f8f8ff',lilac='#c7afff',aqua='#6be7ff'
  const veil=c.createLinearGradient(0,top,0,top+58)
  veil.addColorStop(0,bg)
  veil.addColorStop(1,bg+'00')
  const accent=c.createLinearGradient(437,0,775,0)
  accent.addColorStop(0,lilac)
  accent.addColorStop(1,aqua)
  function label(text,x,y,size,weight,color=ink,spacing=0){
    c.fillStyle=color
    c.letterSpacing=spacing+'px'
    c.font=weight+' '+size+'px "Geist Variable", sans-serif'
    c.fillText(text,x,y)
    return c.measureText(text).width
  }
  function box(x,y,width,height,r,color){
    c.beginPath()
    c.roundRect(x,y,width,height,r)
    c.fillStyle=color
    c.fill()
  }
  function ease(t){
    t=Math.max(0,Math.min(1,t))
    return t*t*(3-2*t)
  }
  // Begin on the fully visible title. Match the roll to the speed slider
  // and normalize the integrated clock to exactly one phrase per loop.
  const chapterTime=frame=>(frame/fps+.5)%(4*chapter)
  const step=time=>Math.round(10*ease((time-1)/1.85))
  const clock=[0]
  for(let i=0;i<4*chapter*fps;i++){
    const at=chapterTime(i)-3*chapter
    clock.push(clock[i]+(at<0 ? .8 : 1-step(at)/20))
  }
  const copy=[
    ['Simplify the score.','Keep the melody and bass.','Let Natural Piano thin out the chords.'],
    ['Shape the sound.','Choose a Yamaha C5 preset.','Add room reverb for a longer tail.'],
    ['Play at your pace.','Slow a passage to half speed.','Wait mode pauses for each chord.']
  ]
  function titles(index,time){
    if(!index){
      const end=label('Turn songs into ',105,147,52,660,ink,-2.1)
      label('piano lessons.',105+end,147,52,660,accent,-2.1)
      c.textAlign='center'
      label('Drop in audio or MIDI and follow the falling notes.',w/2,193,22,440,'#c2c4d6',-.4)
      c.textAlign='left'
      return
    }
    const [headline,line1,line2]=copy[index-1]
    label(headline,38,122,40,650,index===2?aqua:lilac,-1.65)
    label(line1,40,164,19,450,ink,-.25)
    label(line2,40,192,19,450,'#c2c4d6',-.25)
    const x=436,y=67,width=426
    box(x,y,width,166,17,'#383948')
    box(x+1,y+1,width-2,164,16,index===3?'#0e0e16':'#171822')
    const place=(image,at)=>c.drawImage(image,x+Math.round((width-image.width)/2),y+at)
    const click=2.15
    if(index===1){
      label('Note density',x+14,y+30,16,600)
      place(time<click?shots.balanced:shots.minimal,44)
      place(shots.hands,103)
    }else if(index===2){
      const [presets,room]=time<click?shots.grand:shots.cinema
      place(presets,12)
      place(room,114)
    }else{
      place(shots.speed[step(time)],26)
      place(shots.modes,97)
      return
    }
    // A small travelling pointer leads the eye to the changing control.
    const move=ease((time-.65)/1.4),pulse=ease((time-click)/.55)
    const endX=index===1?115:370,endY=index===1?80:86
    c.globalAlpha*=ease((time-.4)/.45)*ease((3.3-time)/.6)
    c.translate(x+endX+(1-move)*(index===1?176:-180),y+endY+(1-move)*43)
    if(pulse>0 && pulse<1){
      c.beginPath()
      c.arc(0,0,pulse*28,0,Math.PI*2)
      c.strokeStyle='#ffffff88'
      c.lineWidth=2
      c.stroke()
    }
    const pointer=new Path2D('M0 0L19 13L11 14L8 22Z')
    c.strokeStyle='#100e1c'
    c.lineWidth=3
    c.lineJoin='round'
    c.stroke(pointer)
    c.fillStyle='white'
    c.fill(pointer)
  }
  window.render=frame=>{
    const t=chapterTime(frame), index=Math.floor(t/chapter), time=t-index*chapter
    scene.paint(player,frame*1000/fps,period*(1+clock[frame]/clock.at(-1))+.56,0)
    c.fillStyle=bg
    c.fillRect(0,0,w,top)
    c.drawImage(roll,0,top)
    c.fillStyle=veil
    c.fillRect(0,top,w,58)
    c.drawImage(logo,36,23,38,38)
    label('Lumina Keys',82,52,26,660,ink,-1)
    for(let j=0;j<4;j++){
      const left=w-245+j*54
      box(left,40,46,4,2,'#36384a')
      const fraction=Math.min(1,Math.max(0,t/chapter-j))
      if(fraction)box(left,40,46*fraction,4,2,j<2?lilac:aqua)
    }
    c.save()
    const enter=ease(time/.45),leave=ease((chapter-time)/.38)
    c.globalAlpha=enter*leave
    c.translate(0,Math.round((leave-enter)*12))
    titles(index,time)
    c.restore()
    return canvas.toDataURL().split(',')[1]
  }
}

async function capture(){
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null}})
  let browser
  try {
    await server.listen()
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
    const page=await browser.newPage({viewport:{width:1080,height:704},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(server.resolvedUrls.local[0])
    await page.evaluate(compose,{shots:await controls(page),fps,chapter})
    for(let i=0;i<count;i++){
      const data=await page.evaluate(frame=>window.render(frame),i)
      await writeFile(join(temp,i+'.png'),Buffer.from(data,'base64'))
    }
    assert.deepEqual(errors,[])
  } finally {
    await browser?.close()
    await server.close()
  }
}

function encode(...args){
  const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),
    '-i',join(temp,'%d.png'),...args],{stdio:'inherit'})
  if(result.error)throw result.error
  assert.equal(result.status,0)
}

try{
  await capture()
  // Render both formats from one palette. Two passes keep memory bounded
  // instead of buffering the whole sequence while building the palette.
  const palette=join(temp,'palette.png')
  const gif=join(temp,'demo.gif'),webp=join(temp,'demo.webp')
  encode('-vf','palettegen=max_colors=112','-frames:v','1','-update','1',palette)
  encode('-i',palette,'-filter_complex','[0:v][1:v]paletteuse=dither=none:diff_mode=rectangle,split[g][w]',
    '-map','[g]','-loop','0','-final_delay','2',gif,
    '-map','[w]','-pix_fmt','bgra','-c:v','libwebp_anim','-lossless','1','-compression_level','3','-loop','0',webp)

  // FFmpeg estimates the final WebP delay. Round cumulative timestamps
  // instead so that every repeat lands on the same millisecond.
  const data=await readFile(webp)
  const stamp=i=>Math.round(i*1000/fps)
  let frame=0
  for(let p=12;p<data.length;){
    const size=data.readUInt32LE(p+4)
    if(data.toString('ascii',p,p+4)==='ANMF'){
      data.writeUIntLE(stamp(frame+1)-stamp(frame),p+20,3)
      frame++
    }
    p+=8+size+size%2
  }
  assert.equal(frame,count)
  await mkdir('docs/media',{recursive:true})
  await writeFile(output+'.gif',await readFile(gif))
  await writeFile(output+'.webp',data)
}finally{
  await rm(temp,{recursive:true,force:true})
}
