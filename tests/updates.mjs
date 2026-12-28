import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'

// Exercise the production worker on a Pages subpath without changing the
// artifact that the workflow is about to publish.
export async function testUpdates(browser, midiBytes) {
  const dir = mkdtempSync(join(tmpdir(), 'lumina-releases-'))
  const dist = join(dir, 'dist')
  const types = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
    '.json':'application/json', '.woff2':'font/woff2', '.svg':'image/svg+xml', '.wasm':'application/wasm', '.mp3':'audio/mpeg' }
  let corrupt = false
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = resolve(dist, path.slice('/LuminaKeys/'.length) || 'index.html')
    try {
      if (!path.startsWith('/LuminaKeys/') || !file.startsWith(dist + sep)) throw Error()
      const data = corrupt && path.endsWith('index.html') ? 'old CDN content' : readFileSync(file)
      res.writeHead(200, { 'Content-Type':types[extname(file)] || 'application/octet-stream', 'Cache-Control':'no-cache' })
      res.end(data)
    } catch { res.writeHead(404).end() }
  })
  const context = await browser.newContext({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true })
  const key = 'lumina-keys:profile:1'
  try {
    cpSync('dist', dist, {recursive:true})
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'http://127.0.0.1:' + server.address().port + '/LuminaKeys/'
    const active = await context.newPage()
    const idle = await context.newPage()
    const button = (page, name) => page.getByRole('button', {name, exact:true})
    const release = page => page.evaluate(() => document.documentElement.dataset.luminaRelease)
    await active.goto(url)
    await active.waitForFunction(() => navigator.serviceWorker.controller)
    const original = await release(active)
    assert.ok(original)
    await active.evaluate(async key => {
      localStorage.setItem(key, JSON.stringify({xp:137, count:3, favorites:['kept']}))
      localStorage.setItem('lumina-keys:intro','1')
      const {scope} = await navigator.serviceWorker.ready
      for (const suffix of ['c5-v1','stems-v1']) {
        const cache = await caches.open('lumina:' + scope + ':' + suffix)
        await cache.put('./' + suffix + '/test', new Response('retained'))
      }
    }, key)
    await active.reload()
    await active.locator('input[type=file]').setInputFiles({name:'Saved import.mid', mimeType:'audio/midi', buffer:midiBytes})
    await active.getByRole('heading', {name:'Saved import'}).waitFor()
    await button(active, 'Library').tap()
    await idle.goto(url)
    await button(idle, 'Play').waitFor()
    const entry = join(dist, 'index.html')
    const template = readFileSync(entry, 'utf8')
    function build(label) {
      writeFileSync(entry, template.replace('<head>', '<head><meta name="test" content="' + label + '">'))
      execFileSync(process.execPath, [resolve('scripts/offline.mjs')], {cwd:dir})
    }
    build('broken')
    corrupt = true
    const failed = await idle.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      const found = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('No update result')), 25000)
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing
          worker.addEventListener('statechange', () => {
            if (['redundant','activated'].includes(worker.state)) {
              clearTimeout(timer)
              resolve(worker.state)
            }
          })
        }, {once:true})
      })
      await reg.update()
      return found
    })
    assert.equal(failed, 'redundant')
    assert.equal(await release(idle), original)
    corrupt = false
    build('complete')
    // The reconnect handler must find this update without a navigation.
    await context.setOffline(true)
    await context.setOffline(false)
    const refreshed = page => page.waitForFunction(old =>
      document.documentElement.dataset.luminaRelease && document.documentElement.dataset.luminaRelease !== old,
      original, {timeout:45000})
    await refreshed(idle)
    await button(idle, 'Play').waitFor()
    assert.equal(await release(active), original)
    await button(active, 'Close').tap()
    await refreshed(active)
    await button(active, 'Play').waitFor()
    assert.equal(await release(active), await release(idle))
    await context.setOffline(true)
    const offline = await active.reload()
    assert.ok(offline?.fromServiceWorker())
    await button(active, 'Library').tap()
    await active.locator('.song-choice').filter({hasText:'Saved import'}).waitFor()
    const saved = await active.evaluate(async key => {
      const profile = JSON.parse(localStorage.getItem(key))
      const banks = await Promise.all(['c5-v1','stems-v1'].map(async suffix =>
        (await caches.match('./' + suffix + '/test'))?.text()))
      return [profile.xp, profile.count, profile.favorites, banks]
    }, key)
    assert.deepEqual(saved, [137, 3, ['kept'], ['retained','retained']])
    console.log('Mobile auto-update, open studio, CDN rollback, XP, IndexedDB and offline banks passed.')
  } finally {
    await context.close()
    server.close()
    rmSync(dir, {recursive:true, force:true})
  }
}
