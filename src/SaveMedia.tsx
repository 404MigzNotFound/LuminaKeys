import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import type { Piano } from './piano.ts'
import type { Song } from './music.ts'

export function SaveMedia({ song, piano, before }: { song:Song, piano:Piano, before:()=>void }) {
  const [progress,setProgress]=useState<number>()
  const [message,setMessage]=useState('')
  const job=useRef<AbortController|undefined>(undefined)
  useEffect(()=>()=>job.current?.abort(),[])
  const save=async(kind:'mp3'|'video')=>{
    if(job.current) return
    const control=job.current=new AbortController()
    before(); setMessage(''); setProgress(0)
    try {
      const media=await import('./mediaExport.ts')
      const record=kind==='mp3' ? media.recordMp3 : media.recordVideo
      const blob=await record(piano,song,control.signal,setProgress)
      control.signal.throwIfAborted()
      media.saveFile(blob,song.title)
      setMessage('Saved. Check your downloads.')
    } catch(error) {
      if(!control.signal.aborted) setMessage(error instanceof Error ? error.message : 'Recording failed')
    } finally { job.current=undefined; setProgress(undefined) }
  }
  return <>
    <div className="panel-actions">
      <button className="secondary" disabled={progress!==undefined} onClick={()=>void save('mp3')}><Download/>Download MP3</button>
      <button className="secondary" disabled={progress!==undefined} onClick={()=>void save('video')}><Download/>Download video</button>
      {progress!==undefined && <button className="secondary" onClick={()=>job.current?.abort()}>Cancel</button>}
    </div>
    <p role="status">{progress!==undefined ? 'Recording '+Math.round(progress*100)+'%. This takes as long as the song. Keep this tab visible.' : message}</p>
  </>
}
