// Only handle this installation's paths. GitHub Pages projects share an origin.
const scope = self.registration.scope
const prefix = 'lumina:' + scope
const name = prefix + ':shell:' + revision
const audio = prefix + ':c5-v1'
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
    }).catch(async () => (await caches.open(name)).match(new URL('index.html', scope))))
  } else if (file.startsWith('c5-v1/') || shell.includes(file)) {
    e.respondWith((async () => {
      const cache = await caches.open(file.startsWith('c5-v1/') ? audio : name)
      const found = await cache.match(r)
      if (found) return found
      const res = await fetch(r)
      if (res.ok) await cache.put(r, res.clone()).catch(() => {})
      return res
    })())
  }
})
