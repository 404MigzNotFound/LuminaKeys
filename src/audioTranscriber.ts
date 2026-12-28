import { decodeRecording } from './recording.ts'
import { compactReference } from './analysis.ts'
import { engine, revision, type Section } from './versions.ts'
import { review, type Review } from './review.ts'
import { songFromNotes } from './music.ts'
import { limitedMemory } from './device.ts'
import { residual, scoreParts } from './lead.ts'
import { beatOf } from './arrange.ts'
import { monoForPitch, sampleRate, stereoEvidence } from './transcription.ts'
import type { Note, Song } from './music.ts'

const leadVersion = 10
export const needsReview = (song:Song) => song.kind==='Audio' && !!song.backing &&
  (!song.bassReviewed || song.leadVersion!==leadVersion)

export class AudioTranscriber {
  private worker?: Worker
  private separator?: Worker
  private leadWorker?: Worker
  private reject?: (error: Error) => void
  private request = 0

  cancel(error: Error = new DOMException('Cancelled', 'AbortError')) {
    ++this.request
    this.leadWorker?.terminate()
    this.leadWorker = undefined
    this.separator?.terminate()
    this.separator = undefined
    this.worker?.terminate()
    this.worker = undefined
    this.reject?.(error)
    this.reject = undefined
  }

  private async decode(file: Blob, rate: number, analysisVersion=Infinity) {
    const buffer = await decodeRecording(file,rate,analysisVersion)
      .catch(() => { throw new Error('Cannot decode this audio. Try a different MP3 or WAV.') })
    if (buffer.numberOfChannels <= 2) return buffer
    const context = new OfflineAudioContext(2,buffer.length,rate)
    const src = context.createBufferSource()
    src.buffer = buffer
    src.connect(context.destination)
    src.start()
    return context.startRendering()
  }

  // Track the voice independently. No voice samples leave this worker path
  // or enter the instrumental player. Only timed pitches reach the sampler.
  private async vocalLine(source:File, bed:AudioBuffer, request:number,fresh=false) {
    const original=await this.decode(source,sampleRate,fresh ? engine(true) : 0)
    if (request!==this.request) throw new DOMException('Cancelled','AbortError')
    if(Math.abs(original.length-bed.length)>4) throw new Error('Original and backing durations differ. Reanalyze the original recording.')
    const reference=fresh ? compactReference(original.getChannelData(0),original.numberOfChannels>1 ? original.getChannelData(1) : undefined) : undefined
    const x=residual(original,bed)
    const side=original.numberOfChannels===2 && (original.duration<=30 || !limitedMemory())
      ? stereoEvidence(original.getChannelData(0),original.getChannelData(1)) : undefined
    const worker=this.leadWorker=new Worker(new URL('./lead.worker.ts',import.meta.url),{type:'module'})
    try {
      const line=await new Promise<Note[]>((resolve,reject)=>{
        this.reject=reject
        worker.onmessage=({data})=>resolve(data)
        worker.onerror=worker.onmessageerror=()=>reject(new Error('Could not analyze the vocal melody.'))
        worker.postMessage({x,model:fresh ? new URL('voice-tiny.bin',document.baseURI).href : undefined},[x.buffer])
      })
      return {line,side,reference}
    } finally {
      worker.terminate()
      if(worker===this.leadWorker) {
        this.leadWorker=undefined
        this.reject=undefined
      }
    }
  }

  private async reviewInWorker(data:Review) {
    if(typeof Worker==='undefined') return review(data)
    const worker=this.worker=new Worker(new URL('./review.worker.ts',import.meta.url),{type:'module'})
    try {
      return await new Promise<ReturnType<typeof review>>((resolve,reject)=>{
        this.reject=reject
        worker.onmessage=event=>resolve(event.data)
        worker.onerror=worker.onmessageerror=()=>reject(new Error('Could not review this score.'))
        worker.postMessage(data,data.side ? [data.pcm.buffer,data.side.buffer] : [data.pcm.buffer])
      })
    } finally {
      worker.terminate()
      if(worker===this.worker) {
        this.worker=undefined
        this.reject=undefined
      }
    }
  }

  // Legacy scores already have a local stereo stem. Review it once per tab
  // without rerunning either model or overwriting the stored score or edits.
  private reviewed = new WeakMap<Song,Song>()
  async reviewSaved(song:Song) {
    if (!needsReview(song) || !song.backing) return song
    const cached = this.reviewed.get(song)
    if (cached) return cached
    this.cancel()
    const request=this.request
    const buffer = await this.decode(song.backing,sampleRate)
    if (request!==this.request) throw new DOMException('Cancelled','AbortError')
    const pcm = monoForPitch(buffer.getChannelData(0),buffer.numberOfChannels>1 ? buffer.getChannelData(1) : undefined)
    const bed = song.accompaniment ?? song.notes.filter(n=>!n.lead)
    const tracked = song.source instanceof File ? await this.vocalLine(song.source,buffer,request) : undefined
    if (request!==this.request) throw new DOMException('Cancelled','AbortError')
    const result=await this.reviewInWorker({pcm,bed,side:tracked?.side,duration:song.duration,
      bassReviewed:song.bassReviewed,line:tracked?.line ?? song.vocalLine ?? song.notes.filter(n=>n.lead)})
    if(request!==this.request) throw new DOMException('Cancelled','AbortError')
    const updated={...song,...result,tracked:tracked?.line ?? song.tracked,bassReviewed:true,leadVersion}
    this.reviewed.set(song,updated)
    return updated
  }

  private async withoutVoice(file: File, request:number, status: (message:string)=>void) {
    // The AudioBuffer stays in this short-lived stage only. Web Audio can
    // own non-detachable channel arrays, so transfer copies to the worker.
    let buffer:AudioBuffer|undefined = await this.decode(file,44100)
    if (request!==this.request) throw new DOMException('Cancelled','AbortError')
    const left = buffer.getChannelData(0).slice()
    const right = buffer.numberOfChannels>1 ? buffer.getChannelData(1).slice() : undefined
    buffer = undefined
    status('Loading vocal separator')
    const worker = this.separator = new Worker(new URL('./stems.worker.ts',import.meta.url),{type:'module'})
    try {
      return await new Promise<Blob>((resolve,reject)=>{
        this.reject = reject
        const fail = () => reject(new Error('Vocal separation failed. Check your connection or try a shorter file.'))
        worker.onerror = fail
        worker.onmessageerror = fail
        worker.onmessage = ({data})=>{
          if (request!==this.request) return
          if (data.failed) fail()
          else if (data.stereo) resolve(new Blob([data.stereo],{type:'audio/wav'}))
          else status('Separating vocals · ' + Math.round(100*data.progress) + '%')
        }
        const root = new URL('stems-v1/',document.baseURI).href
        const small = limitedMemory()
        worker.postMessage({root,small,left,right},right ? [left.buffer,right.buffer] : [left.buffer])
      })
    } finally {
      worker.terminate()
      if (worker === this.separator) {
        this.separator = undefined
        this.reject = undefined
      }
    }
  }

  async reanalyze(song:Song,status:(message:string)=>void,mixed:boolean,section?:Section) {
    if(!song.source) throw new Error('The original recording is unavailable.')
    if(!section) return revision(song,await this.transcribe(song.source,status,mixed))
    this.cancel()
    const request=this.request
    status('Decoding section with context')
    const {rate,wav}=await import('./stems.ts')
    const original=await this.decode(song.source,rate,song.analysisVersion??0)
    if(request!==this.request) throw new DOMException('Cancelled','AbortError')
    const start=Math.max(0,Math.floor((section[0]-4)*rate))
    const stop=Math.min(original.length,Math.ceil((section[1]+4)*rate))
    if(stop<=start) throw new Error('Choose a section within the recording.')
    const clip=wav(stop-start), view=new DataView(clip)
    for(let c=0;c<2;c++) {
      const x=original.getChannelData(Math.min(c,original.numberOfChannels-1))
      for(let i=start;i<stop;i++) view.setInt16(44+4*(i-start)+2*c,Math.round(Math.max(-1,Math.min(1,x[i]))*32767),true)
    }
    const file=new File([clip],'section.wav',{type:'audio/wav'})
    return revision(song,await this.transcribe(file,status,mixed),section,start/rate)
  }

  async transcribe(file: File, status: (message: string) => void, removeVocals=true): Promise<Song> {
    if (!/\.(mp3|wav)$/i.test(file.name)) throw new Error('Choose an MP3 or WAV file.')
    if (!file.size) throw new Error('The file is empty.')
    this.cancel()
    const request = this.request
    const check = () => {
      if (request !== this.request) throw new DOMException('Cancelled','AbortError')
    }
    status('Decoding audio')
    const backing = removeVocals ? await this.withoutVoice(file,request,status) : undefined
    check()
    const channels = await this.decode(backing ?? file,sampleRate)
    check()
    const pcm = monoForPitch(channels.getChannelData(0), channels.numberOfChannels > 1 ? channels.getChannelData(1) : undefined)
    const song = songFromNotes(file.name.replace(/\.[^.]+$/, ''), backing ? 'Vocals removed' : 'Instrumental score',
      [],channels.duration,.6,'Audio',file,pcm)
    song.analysisVersion=engine(!!backing)
    song.backing = backing
    song.bassReviewed = !!backing
    let reference:Int16Array<ArrayBuffer>|undefined
    let side:Float32Array<ArrayBuffer>|undefined
    if (backing) {
      status('Finding the sung melody')
      const tracked=await this.vocalLine(file,channels,request,true)
      reference=tracked.reference
      song.tracked=tracked.line
      song.vocalLine=tracked.line
      side=tracked.side
      song.leadVersion=leadVersion
      check()
    }
    status('Loading Basic Pitch')
    // Allocate TF only after the separator and vocal worker have exited.
    const worker = this.worker = new Worker(new URL('./pitch.worker.ts',import.meta.url),{type:'module'})
    try {
      const notes = await new Promise<Note[]>((resolve, reject) => {
        this.reject = reject
        worker.onerror = worker.onmessageerror = () => reject(new Error('Could not start Basic Pitch. Retry the upload.'))
        worker.onmessage = ({ data }) => {
          if (request!==this.request) return
          if (data.error) reject(new Error(data.error))
          if (typeof data.progress === 'number') status('Transcribing · ' + Math.round(data.progress * 100) + '%')
          if (data.stage) status(data.stage)
          if (data.notes) {
            song.audit=data.audit
            const {beat,detected,chords,grid,rhythm}=data
            Object.assign(song,{beat,detected,chords,grid,rhythm})
            resolve(data.notes)
          }
        }
        worker.postMessage({ model: new URL('model.json', document.baseURI).href })
        const transfer:Transferable[]=[pcm.buffer]
        if(side) transfer.push(side.buffer)
        if(reference) transfer.push(reference.buffer)
        worker.postMessage({pcm,mixed:removeVocals,side,reference,guide:song.tracked},transfer)
      })
      check()
      notes.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
      song.notes = notes
      if (song.vocalLine) {
        song.instruments=notes
        song.detected=[...song.detected??notes,...song.vocalLine].sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
        Object.assign(song,scoreParts(notes,song.vocalLine))
        if (!notes.length) song.beat=beatOf(song.notes)
      }
      if (!song.notes.length) throw new Error('No clear notes detected. Try a clearer mix, or turn off vocal removal for an instrumental recording.')
      return song
    } finally {
      if (worker === this.worker) {
        this.reject = undefined
        this.cancel()
      }
    }
  }
}
