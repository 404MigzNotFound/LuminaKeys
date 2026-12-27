// Only handle this installation's paths. GitHub Pages projects share an origin.
const scope = self.registration.scope
const prefix = 'lumina:' + scope
const name = prefix + ':shell:' + revision
const audio = prefix + ':c5-v1'
const stems = prefix + ':stems-v1'
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(name)
  const existed = (await cache.match(new URL('index.html', scope), {ignoreVary: true})) != null
  try {
    await cache.addAll(shell.map(file => new Request(new URL(file, scope), {cache: 'reload'})))
  } catch (error) {
    if (!existed) await caches.delete(name)
    throw error
  }
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Open tabs can still request the previous build's lazy imports after claim().
  const previous = await previousShells()
  for (const key of previous.slice(0, -1)) await caches.delete(key)
  await self.clients.claim()
})()))
async function previousShells() {
  return (await caches.keys()).filter(key => key.startsWith(prefix + ':shell:') && key !== name)
}
self.addEventListener('fetch', e => {
  const r = e.request
  if (!r.url.startsWith(scope) || r.method !== 'GET' || r.headers.has('range')) return
  const file = r.url.slice(scope.length).split('?')[0]
  if (r.mode === 'navigate' && (!file || file === 'index.html')) {
    e.respondWith(fetch(r).then(res => {
      if (!res.ok) throw new Error('Site unavailable')
      return res
    }).catch(async () => (await caches.open(name)).match(new URL('index.html', scope), {ignoreVary: true})))
  } else if (file.startsWith('assets/') && !shell.includes(file)) {
    e.respondWith((async () => {
      const key = (await previousShells()).at(-1)
      const found = key && await (await caches.open(key)).match(new URL(file, scope), {ignoreVary: true})
      return found || fetch(r)
    })())
  } else if (file.startsWith('c5-v1/') || file.startsWith('stems-v1/') || shell.includes(file)) {
    e.respondWith((async () => {
      const cache = await caches.open(file.startsWith('c5-v1/') ? audio : file.startsWith('stems-v1/') ? stems : name)
      // Crossorigin script/style requests can have a different Origin header
      // from install-time fetches. These scoped, static files never vary by user.
      const key = new URL(file, scope)
      const found = await cache.match(key, {ignoreVary: true})
      if (found) return found
      const res = await fetch(r)
      if (res.ok) await cache.put(key, res.clone()).catch(() => {})
      return res
    })())
  }
})
