import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import type { Piano } from './piano.ts'
import { cleanTitle, clock, type Song } from './music.ts'
import type { Look } from './mediaExport.ts'

// Rendering runs in real time, so the remaining time follows from the position.
const seconds = (song:Song) => song.duration+1.5

export function SaveMedia({ song, piano, look, before }: { song:Song, piano:Piano, look:Look, before:()=>void }) {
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
      const blob=kind==='mp3' ? await media.recordMp3(piano,song,control.signal,setProgress)
        : await media.recordVideo(piano,song,control.signal,setProgress,look)
      control.signal.throwIfAborted()
      media.saveFile(blob,cleanTitle(song.title))
      setMessage('Saved. Check your downloads.')
    } catch(error) {
      if(!control.signal.aborted) setMessage(error instanceof Error ? error.message : 'Recording failed')
    } finally { job.current=undefined; setProgress(undefined) }
  }
  const percent=Math.round((progress??0)*100)
  return <>
    <div className="panel-actions">
      <button className="secondary" disabled={progress!==undefined} onClick={()=>void save('mp3')}><Download/>Download MP3</button>
      <button className="secondary" disabled={progress!==undefined} onClick={()=>void save('video')}><Download/>Download video</button>
      {progress!==undefined && <button className="secondary" onClick={()=>job.current?.abort()}>Cancel</button>}
    </div>
    {progress!==undefined && <progress className="export-progress" aria-label="Export progress" max={100} value={percent}/>}
    <p role="status">{progress===undefined ? message : progress>=1 ? 'Finishing the file\u2026' :
      'Recording '+percent+'% \u00b7 '+clock(Math.ceil((1-progress)*seconds(song))).padStart(5,'0')+' remaining. Keep this tab visible.'}</p>
  </>
}
