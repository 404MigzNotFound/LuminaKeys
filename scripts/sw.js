// GitHub Pages projects share one origin. Only touch this studio's caches.
const scope = self.registration.scope
const prefix = 'lumina:' + scope
const shells = prefix + ':shell:'
const name = shells + revision
const audio = prefix + ':c5-v1'
const stems = prefix + ':stems-v1'
const metadata = new URL('.lumina-shell', scope)
const tabs = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
  .filter(client => client.url.startsWith(scope))
const retired = async () => (await caches.keys()).filter(key => key.startsWith(shells) && key !== name)
const match = (cacheName, key) => caches.match(key, { cacheName, ignoreVary: true })
async function info(cacheName) {
  const response = cacheName && await match(cacheName, metadata)
  return response ? response.json() : {}
}

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(name)
  const existed = !!await cache.match(new URL('index.html', scope), { ignoreVary: true })
  const previous = (await retired()).at(-1)
  const { files } = await info(previous)
  try {
    // Reuse unchanged model weights and chunks. Changed files must match
    // the build, even if the CDN still returns a successful older response.
    const requests = []
    for (const [file, hash] of Object.entries(shell)) {
      const key = new URL(file, scope)
      const saved = files?.[file] === hash && await match(previous, key)
      if (saved) await cache.put(key, saved)
      else requests.push(new Request(key, { cache: 'reload', integrity: 'sha256-' + hash }))
    }
    await cache.addAll(requests)
    await cache.put(metadata, Response.json({ files: shell, pins: {} }))
  } catch (error) {
    if (!existed) await caches.delete(name)
    throw error
  }
  await self.skipWaiting()
})()))

// Keep in-progress imports on the version that opened them, even if two
// updates land during one recording or the browser suspends the worker.
let pins
const getPins = () => pins ??= info(name).then(data => data.pins || {})
async function persist(map, candidates) {
  const used = new Set(Object.values(map))
  const cache = await caches.open(name)
  await cache.put(metadata, Response.json({ files: shell, pins: map }))
  await Promise.all(candidates.filter(key => key.startsWith(shells) && key !== name && !used.has(key))
    .map(key => caches.delete(key)))
}
function notify(client) {
  client.postMessage({ type: 'lumina:version', revision })
}
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = await retired(), previous = old.at(-1)
  const clients = await tabs()
  const prior = (await info(previous)).pins || {}
  const map = {}
  if (previous) for (const client of clients) map[client.id] = prior[client.id] || previous
  pins = Promise.resolve(map)
  await persist(map, old)
  await self.clients.claim()
  for (const client of clients) notify(client)
})()))

self.addEventListener('message', event => {
  const client = event.source
  if (event.data?.type !== 'lumina:ready' || !client?.url?.startsWith(scope)) return
  event.waitUntil((async () => {
    const map = await getPins()
    notify(client)
    if (!Object.keys(map).length) return
    const live = new Set((await tabs()).map(tab => tab.id))
    const unused = new Set()
    for (const [id, key] of Object.entries(map)) {
      if (live.has(id) && !(id === client.id && event.data.revision === revision)) continue
      unused.add(key)
      delete map[id]
    }
    if (unused.size) await persist(map, [...unused])
  })())
})

self.addEventListener('fetch', event => {
  const r = event.request
  if (!r.url.startsWith(scope) || r.method !== 'GET' || r.headers.has('range') || r.headers.has('authorization')) return
  const file = r.url.slice(scope.length).split('?')[0]
  // Navigations must restart on the exact HTML installed with this worker.
  if (r.mode === 'navigate' && (!file || file === 'index.html')) {
    event.respondWith(match(name, new URL('index.html', scope)).then(hit => hit || fetch(r)))
    return
  }
  const bank = file.startsWith('c5-v1/') ? audio : file.startsWith('stems-v1/') ? stems : null
  const key = new URL(file, scope)
  if (bank) {
    event.respondWith((async () => {
      const cache = await caches.open(bank)
      const saved = await cache.match(key, { ignoreVary: true })
      if (saved) return saved
      const response = await fetch(r)
      if (response.ok) await cache.put(key, response.clone()).catch(() => {})
      return response
    })())
  } else if (file.startsWith('assets/') || Object.hasOwn(shell, file)) {
    event.respondWith((async () => {
      const map = await getPins()
      const previous = event.clientId && map[event.clientId]
      if (previous) {
        const saved = await match(previous, key)
        if (saved) return saved
      }
      // Nested workers can request a Vite chunk without the window's ID.
      // Only search retained releases for paths absent from this build.
      if (!Object.hasOwn(shell, file)) {
        for (const old of new Set(Object.values(map))) {
          const saved = await match(old, key)
          if (saved) return saved
        }
        return fetch(r)
      }
      return await match(name, key) || fetch(r)
    })())
  }
})
