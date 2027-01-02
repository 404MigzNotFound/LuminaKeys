import { useCallback, useEffect, useRef, useState } from 'react'
import { keepOpen } from './updates.ts'
import { demos, idOf } from './music.ts'
import type { Song } from './music.ts'
import { hydrate, sharedRows } from './versions.ts'
import { lessons } from './arrange.ts'
import type { Take } from './practice.ts'

let database: Promise<IDBDatabase> | undefined
function openStore() {
  return database ??= new Promise<IDBDatabase>((resolve,reject) => {
    const request = indexedDB.open('lumina-keys-v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('songs', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function songsDB(action: 'read' | 'save' | 'remove', song?: Song) {
  const db = await openStore()
  return new Promise<Song[]>((resolve,reject) => {
    const tx = db.transaction('songs', action === 'read' ? 'readonly' : 'readwrite')
    const store = tx.objectStore('songs')
    let rows:Song[]=[]
    if(action==='read') {
      const read=store.getAll()
      read.onsuccess=()=>{rows=hydrate(read.result)}
    } else if(song) {
      const remove=action==='remove'
      if(remove) store.delete(idOf(song))
      if(!remove && !song.sourceId) store.put(song)
      else if(song.source) {
        // For existing libraries without an index, scan one row at a time.
        // Keep at most one potential successor and stop at the file owner.
        const key=song.sourceId??song.id
        const scan=store.openCursor()
        let peer:Song|undefined
        scan.onsuccess=()=>{
          const cursor=scan.result
          if(cursor) {
            const candidate:Song=cursor.value
            if((candidate.sourceId??candidate.id)===key && candidate.id!==song.id &&
              (!peer || candidate.source)) peer=candidate
            if(!peer?.source) {cursor.continue();return}
          }
          for(const row of sharedRows(peer?[peer]:[],song,remove)) store.put(row)
        }
      } else if(!remove) store.put(song)
    }
    tx.oncomplete = () => resolve(rows)
    tx.onabort = () => reject(tx.error)
  })
}

export interface Session extends Take {
  title: string
  song: string
  date: number
  day: string
  xp: number
  mode: string
}
interface Profile {
  lists: { name: string, songs: string[] }[]
  recent: string[]
  favorites: string[]
  xp: number
  streak: number
  last: string
  correct: number
  seconds: number
  history: Session[]
  best: Record<string, number>
  assisted: Record<string, number>
  timed: Record<string, number>
  daily: number
  count: number
}

function day(d: Date) {
  return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')
}
export const today = () => day(new Date())
function yesterday() {
  const date = new Date()
  date.setDate(date.getDate()-1)
  return day(date)
}

const profileKey = 'lumina-keys:profile:1'
function initial(): Profile {
  const empty: Profile = { lists: [], recent: [], favorites: [], xp: 0, streak: 0, last: '',
    correct: 0, seconds: 0, history: [], best: {}, assisted: {}, timed: {}, daily: 0, count: 0 }
  try { return { ...empty, ...JSON.parse(localStorage.getItem(profileKey) || '{}') } }
  catch { return empty }
}

export const challenge = 25
export const badges = (p: Profile) => [
  ['First take',p.correct > 0], ['Centurion',p.correct >= 100],
  ['Three days',p.streak >= 3], ['Flawless',Object.values(p.best).includes(100)],
  ['Lesson graduate',lessons.every(s => Math.max(p.best[idOf(s)] ?? 0,p.assisted[idOf(s)] ?? 0) >= 80)],
] as const

export function useLibrary() {
  const [custom, setCustom] = useState<Song[]>([])
  const [profile, setProfile] = useState(initial)
  const [warning, warn] = useState('')
  const stored = useRef(profile)
  const volatile = useRef(false)
  const canReload = () => !volatile.current && stored.current === profile
  useEffect(() => {
    let alive = true
    void keepOpen(songsDB('read')).then(songs => {
      if (alive) setCustom(current => [...current,...songs.filter(s => !current.some(c => c.id === s.id))])
    }).catch(() => {
      volatile.current = true
      warn('Song storage is unavailable. New songs will stay in this tab.')
    })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    // Don't write an old snapshot back when a tab reloads or receives another tab's progress.
    if (stored.current === profile) return
    try {
      localStorage.setItem(profileKey, JSON.stringify(profile))
      stored.current = profile
    } catch { warn('This browser could not save your practice history.') }
  }, [profile])
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== profileKey || !event.newValue) return
      const latest = initial()
      stored.current = latest
      setProfile(latest)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function save(song: Song) {
    const item = { ...song, id: crypto.randomUUID() }
    setCustom(items => [item,...items])
    void keepOpen(songsDB('save',item)).catch(() => {
      volatile.current = true
      warn('Storage is full or blocked. This song is available until you reload.')
    })
    return item
  }
  // Note corrections overwrite the saved row, so its ID, mastery and playlists stay.
  function revise(song: Song) {
    setCustom(items => items.map(s => idOf(s) === idOf(song) ? song : s))
    void keepOpen(songsDB('save',song)).catch(() => {
      volatile.current = true
      warn('Storage is full or blocked. This edit is available until you reload.')
    })
  }
  function remove(song: Song) {
    const id = idOf(song)
    void keepOpen(songsDB('remove',song)).then(() => {
      setCustom(items => items.filter(s => idOf(s) !== id))
      setProfile(p => ({ ...p, recent:p.recent.filter(x => x !== id), favorites:p.favorites.filter(x => x !== id),
        lists:p.lists.map(l => ({ ...l, songs:l.songs.filter(x => x !== id) })) }))
    }).catch(() => warn('Could not remove the saved song.'))
  }
  const played = useCallback((s: Song) => setProfile(p => ({
    ...p, recent:[idOf(s), ...p.recent.filter(x => x !== idOf(s))].slice(0,20)
  })), [])

  const record = useCallback((s: Song, take: Take, mode: string, full: boolean) => {
    const now = Date.now(), current = today(), id = idOf(s), prior = yesterday()
    setProfile(p => {
      const same = p.last === current
      const before = same ? p.daily : 0
      const daily = before + take.correct
      const xp = 2 * take.correct + take.perfect + (daily >= challenge && before < challenge ? 50 : 0)
      const session: Session = { ...take, title:s.title, song:id, date:now, day:current, xp, mode }
      const best = { ...p.best }
      const assisted={...p.assisted}, timed={...p.timed}
      if (take.completed && full) {
        const result=take.assisted ? take.accuracy : Math.min(take.accuracy,take.timing ?? take.accuracy)
        const part=take.assisted ? assisted : timed
        part[id]=Math.max(part[id] ?? 0,result)
        // Retain legacy bests without assigning a timing grade to old takes.
        if (!take.assisted) best[id]=Math.max(best[id] ?? 0,result)
      }
      return { ...p, daily, count:p.count+1, correct:p.correct+take.correct, seconds:p.seconds+take.seconds,
        streak: take.correct ? (same ? p.streak : p.last === prior ? p.streak+1 : 1) : p.streak,
        last:take.correct ? current : p.last, best, assisted, timed, xp:p.xp+xp, history:[session,...p.history].slice(0,100) }
    })
  }, [])
  const all = [...demos,...custom,...lessons]
  function resolve(ids: string[]) {
    const index = new Map(all.map(s => [idOf(s),s]))
    return ids.flatMap(id => index.get(id) ?? [])
  }
  const activeStreak = [today(),yesterday()].includes(profile.last) ? profile.streak : 0
  return { all, custom, save, revise, remove, canReload, profile, setProfile, record, resolve, played, activeStreak, warning, warn }
}
export type Library = ReturnType<typeof useLibrary>

// The static host can briefly reject parallel downloads. Retry only
// transient failures and never put a failed response in the offline bank.
async function offlineAsset(url:URL) {
  for(let attempt=0;;attempt++){
    let response:Response|undefined
    try{
      response=await fetch(url,{cache:attempt?'reload':'default'})
    }catch(error){
      if(attempt>=3)throw error
    }
    if(response?.ok)return response
    if(attempt>=3 || (response && ![408,429,500,502,503,504].includes(response.status)))
      throw new Error('An offline asset could not be saved.')
    await response?.body?.cancel().catch(()=>{})
    await new Promise(resolve=>setTimeout(resolve,350*2**attempt))
  }
}

// The service worker caches used samples on demand. An explicit download also
// saves the less common velocities and pedal effects for offline sessions.
export function saveOffline(progress: (value: number) => void) {
  return keepOpen(downloadBank(progress))
}
async function downloadBank(progress: (value: number) => void) {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) throw new Error('Offline mode needs the published site.')
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_,reject) => window.setTimeout(() => reject(new Error('Offline setup timed out.')), 30000))
  ])
  const folder = new URL('c5-v1/',registration.scope)
  const cache = await caches.open('lumina:' + registration.scope + ':c5-v1')
  const index = new URL('bank.json',folder)
  const bank=await offlineAsset(index)
  await cache.put(index, bank.clone())
  const { files } = await bank.json() as { files:string[] }
  const stemCache = await caches.open('lumina:' + registration.scope + ':stems-v1')
  const models = ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm','music.onnx']
  const jobs = [
    ...files.map(name=>({ url:new URL(name,folder), target:cache })),
    ...models.map(name=>({ url:new URL('stems-v1/'+name,registration.scope), target:stemCache })),
  ]
  let next=0,done=0,failed=false
  async function download() {
    while (!failed && next < jobs.length) {
      const {url,target} = jobs[next++]
      if (!await target.match(url,{ignoreVary:true})) {
        const r=await offlineAsset(url)
        await target.put(url,r)
      }
      if(!failed)progress(Math.round(++done / jobs.length * 100))
    }
  }
  try{
    await Promise.all(Array.from({length:4},download))
  }catch(error){
    // In-flight requests must not overwrite the retry button with stale progress.
    failed=true
    throw error
  }
}
