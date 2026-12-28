// Run after npm run build with Playwright Chromium and ffmpeg installed.
// Capture only the built-in demo in a new, empty browser profile.
import {spawnSync} from 'node:child_process'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright'
import {preview} from 'vite'
import assert from 'node:assert/strict'

const fps=24
const frames=[]
const server=await preview({preview:{host:'127.0.0.1',port:0}})
let browser
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
  const page=await browser.newPage({viewport:{width:1152,height:720},serviceWorkers:'block'})
  const button=name=>page.getByRole('button',{name,exact:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  await button('Explore the studio').click()
  await page.evaluate(()=>document.fonts.ready)
  await button('Library').click()
  const piece=page.locator('.song-choice').filter({hasText:'Moonlight Sonata'})
  await piece.waitFor()

  // Chromium omits the system pointer in screencasts.
  await page.evaluate(()=>{
    const pointer=document.createElement('div')
    pointer.style.cssText='position:fixed;z-index:9999;pointer-events:none;left:0;top:0;filter:drop-shadow(0 2px 3px #0009)'
    pointer.innerHTML='<svg width="25" height="30" viewBox="0 0 25 30"><path d="M2 2L22 16L13 17L9 26Z" stroke="#141320" stroke-linejoin="round" stroke-width="2" fill="white"/></svg>'
    document.body.append(pointer)
    addEventListener('pointermove',e=>pointer.style.transform='translate('+(e.clientX-2)+'px,'+(e.clientY-2)+'px)')
    addEventListener('pointerdown',()=>pointer.animate([{scale:'1'},{scale:'.72'},{scale:'1'}],220))
  })
  const session=await page.context().newCDPSession(page)
  session.on('Page.screencastFrame',({sessionId,metadata,data})=>{
    void session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    frames.push({at:metadata.timestamp,bytes:Buffer.from(data,'base64')})
  })
  const center=async target=>{
    const box=await target.boundingBox()
    assert.ok(box,'Missing walkthrough control')
    return [box.x+box.width/2,box.y+box.height/2]
  }
  let [x,y]=await center(button('Library'))
  await page.mouse.move(x,y)
  await page.waitForTimeout(400)
  async function click(target,travel,hold){
    await page.waitForTimeout(hold)
    const [u,v]=await center(target)
    const start=performance.now()
    for(;;){
      const t=Math.min(1,(performance.now()-start)/travel)
      const mix=t*t*(3-2*t)
      await page.mouse.move(x+(u-x)*mix,y+(v-y)*mix)
      if(t===1)break
      await page.waitForTimeout(12)
    }
    x=u
    y=v
    await page.mouse.down()
    await page.waitForTimeout(90)
    await page.mouse.up()
  }
  await session.send('Page.startScreencast',{format:'png',everyNthFrame:1})
  await click(piece,500,480)
  await page.getByRole('heading',{name:'Moonlight Sonata'}).waitFor()
  await click(button('Play'),550,350)
  await button('Pause').waitFor()
  await click(button('Zoom keyboard'),720,1750)
  await click(button('Show all keys'),100,1660)
  await click(button('Library'),810,720)
  await piece.waitFor()
  await page.waitForTimeout(380)
  await session.send('Page.stopScreencast')
  assert.deepEqual(errors,[])
} finally {
  await browser?.close()
  await server.close()
}

// Resample real presentation timestamps to preserve playback speed even
// when a static dialog produces no new compositor frames.
assert.ok(frames.length>fps*4,'Not enough animation frames')
const dir=await mkdtemp(join(tmpdir(),'lumina-'))
try{
  let j=0
  for(let i=0;i/fps<frames.at(-1).at-frames[0].at;i++){
    const at=frames[0].at+i/fps
    while(j+1<frames.length && at>(frames[j].at+frames[j+1].at)/2)j++
    await writeFile(join(dir,i+'.png'),frames[j].bytes)
  }
  await mkdir('docs/media',{recursive:true})
  const result=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),
    '-i',join(dir,'%d.png'),'-filter_complex',
    'scale=832:520:flags=lanczos,split[a][b];[a]palettegen=max_colors=88:stats_mode=diff[p];[b][p]paletteuse=dither=none',
    '-loop','0','docs/media/demo-walkthrough.gif'],{stdio:'inherit'})
  if(result.error)throw result.error
  assert.equal(result.status,0)
}finally{await rm(dir,{recursive:true,force:true})}
