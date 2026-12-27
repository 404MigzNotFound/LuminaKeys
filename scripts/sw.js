// Only handle this installation's paths. GitHub Pages projects share an origin.
const scope = self.registration.scope
const prefix = 'lumina:' + scope
const name = prefix + ':shell:' + revision
const audio = prefix + ':c5-v1'
const stems = prefix + ':stems-v1'
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(name)
  await cache.addAll(shell.map(file => new Request(new URL(file, scope), {cache: 'reload'})))
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix + ':shell:') && key !== name) await caches.delete(key)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  const r = e.request
  if (!r.url.startsWith(scope) || r.method !== 'GET' || r.headers.has('range')) return
  const file = r.url.slice(scope.length).split('?')[0]
  if (r.mode === 'navigate' && (!file || file === 'index.html')) {
    e.respondWith(fetch(r).then(res => {
      if (!res.ok) throw new Error('Site unavailable')
      return res
    }).catch(async () => (await caches.open(name)).match(new URL('index.html', scope), {ignoreVary: true})))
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
