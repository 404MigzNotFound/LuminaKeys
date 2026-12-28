// Library imports, IndexedDB commits and offline downloads can outlive their dialogs.
let jobs = 0
export async function keepOpen<T>(job: Promise<T>): Promise<T> {
  ++jobs
  try { return await job }
  finally { --jobs }
}

export function watchUpdates(canReload: () => boolean) {
  const revision = document.documentElement.dataset.luminaRelease
  if (!revision || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  const events = new AbortController()
  const { signal } = events
  let registration: ServiceWorkerRegistration | undefined
  let checking = false, pending = false, reloading = false
  let lastCheck = 0, timer = 0

  function schedule() {
    if (!pending || reloading || document.hidden || !navigator.onLine) return
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      if (document.hidden || !navigator.onLine || reloading) return
      // Recheck the live transport, not just the state at download time.
      if (jobs || !canReload() || document.querySelector('dialog[open],input:focus:not([type=range]),textarea:focus,[contenteditable]:focus')) {
        schedule()
        return
      }
      reloading = true
      location.reload()
    }, 2500)
  }

  function ready() {
    if (signal.aborted) return
    try { sw.controller?.postMessage({ type: 'lumina:ready', revision }) }
    catch { /* A retiring worker may disappear before controllerchange. */ }
  }
  sw.addEventListener('message', event => {
    if (event.source !== sw.controller || event.data?.type !== 'lumina:version' ||
        !event.data.revision || event.data.revision === revision || pending) return
    pending = true
    // No high-frequency input handlers or refresh timer until a new build exists.
    for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'input', 'click', 'focusout']) {
      document.addEventListener(type, schedule, { signal, capture: true, passive: true })
    }
    schedule()
  }, { signal })
  sw.addEventListener('controllerchange', ready, { signal })

  async function check(force = false) {
    if (document.hidden) return
    ready()
    schedule()
    if (checking || !navigator.onLine || (!force && Date.now() - lastCheck < 60000)) return
    lastCheck = Date.now()
    checking = true
    try {
      if (!registration) {
        const current = sw.controller && await sw.getRegistration('./')
        if (current?.scope === new URL('./', location.href).href) registration = current
        else {
          registration = await sw.register('./sw.js', { scope: './', updateViaCache: 'none' })
          return
        }
      }
      if (!registration.installing) await registration.update()
    } catch {
      // Retain the last verified offline release and retry on return or reconnect.
    } finally { checking = false }
  }

  const resume = () => void check()
  window.addEventListener('online', () => void check(true), { signal })
  window.addEventListener('focus', resume, { signal })
  window.addEventListener('pageshow', resume, { signal })
  document.addEventListener('visibilitychange', resume, { signal })
  const interval = window.setInterval(resume, 5 * 60 * 1000)
  resume()
  return () => {
    events.abort()
    clearInterval(interval)
    clearTimeout(timer)
  }
}
