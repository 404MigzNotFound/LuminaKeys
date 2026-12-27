import { songFromNotes } from './music.ts'
import { limitedMemory } from './device.ts'
import { isolateVoice, addLead } from './lead.ts'
import { beatOf } from './arrange.ts'
import { monoForPitch, sampleRate, stabilizeBass } from './transcription.ts'
import type { Note, Song } from './music.ts'

const leadVersion = 3
export const needsReview = (song:Song) => song.kind==='Audio' && !!song.backing &&
  (!song.bassReviewed || song.leadVersion!==leadVersion)

export class AudioTranscriber {
  private worker?: Worker
  private separator?: Worker
  private leadWorker?: Worker
  private reject?: (error: Error) => void
  private request = 0

  warm() {
    if (this.worker) return
    const worker = new Worker(new URL('./pitch.worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    const failed = () => { if (worker === this.worker) this.cancel(new Error('Could not start the AI model. Retry the upload.')) }
    worker.onerror = failed
    worker.onmessage = event => { if (event.data.error) failed() }
    worker.postMessage({ model: new URL('model.json', document.baseURI).href })
  }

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

  private async decode(file: Blob, rate: number) {
    const decoder = new OfflineAudioContext(2,1,rate)
    const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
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
  private async vocalLine(source:File, bed:AudioBuffer, request:number) {
    const original=await this.decode(source,sampleRate)
    if (request!==this.request) throw new DOMException('Cancelled','AbortError')
    const x=isolateVoice(original,bed)
    const worker=this.leadWorker=new Worker(new URL('./lead.worker.ts',import.meta.url),{type:'module'})
    try {
      return await new Promise<Note[]>((resolve,reject)=>{
        this.reject=reject
        worker.onmessage=({data})=>resolve(data)
        worker.onerror=worker.onmessageerror=()=>reject(new Error('Could not analyze the vocal melody.'))
        worker.postMessage(x,[x.buffer])
      })
    } finally {
      worker.terminate()
      if(worker===this.leadWorker) {
        this.leadWorker=undefined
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
    const request=++this.request
    const buffer = await this.decode(song.backing,sampleRate)
    if (request!==this.request) throw new DOMException('Cancelled','AbortError')
    const pcm = monoForPitch(buffer.getChannelData(0),buffer.numberOfChannels>1 ? buffer.getChannelData(1) : undefined)
    const accompaniment = song.bassReviewed ? (song.accompaniment ?? song.notes) : stabilizeBass(song.notes,pcm)
    const vocalLine = song.source instanceof File ? await this.vocalLine(song.source,buffer,request) : []
    const notes = addLead(accompaniment,vocalLine)
    const updated = {...song,notes,beat:beatOf(accompaniment.length ? accompaniment : notes),bassReviewed:true,vocalLine,accompaniment,leadVersion}
    this.reviewed.set(song,updated)
    return updated
  }

  private async withoutVoice(buffer: AudioBuffer, status: (message:string)=>void) {
    status('Loading vocal separator')
    const worker = this.separator = new Worker(new URL('./stems.worker.ts',import.meta.url),{type:'module'})
    try {
      return await new Promise<Blob>((resolve,reject)=>{
        this.reject = reject
        const fail = () => reject(new Error('Vocal separation failed. Check your connection or try a shorter file.'))
        worker.onerror = fail
        worker.onmessageerror = fail
        worker.onmessage = ({data})=>{
          if (data.failed) fail()
          else if (data.stereo) resolve(new Blob([data.stereo],{type:'audio/wav'}))
          else status('Separating vocals · ' + Math.round(100*data.progress) + '%')
        }
        const root = new URL('stems-v1/',document.baseURI).href
        const small = limitedMemory()
        const left = buffer.getChannelData(0).slice()
        const right = buffer.numberOfChannels>1 ? buffer.getChannelData(1).slice() : undefined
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

  async transcribe(file: File, status: (message: string) => void, removeVocals=true): Promise<Song> {
    if (!/\.(mp3|wav)$/i.test(file.name)) throw new Error('Choose an MP3 or WAV file.')
    if (!file.size) throw new Error('The file is empty.')
    const request = ++this.request
    const check = () => {
      if (request !== this.request) throw new DOMException('Cancelled','AbortError')
    }
    status('Decoding audio')
    let channels = await this.decode(file,removeVocals ? 44100 : sampleRate)
    check()
    let backing: Blob | undefined
    if (removeVocals) {
      // Preserve the full stereo backing for listening. Only the note detector
      // gets a downmixed, band-limited copy of that instrumental audio.
      backing = await this.withoutVoice(channels,status)
      check()
      channels = await this.decode(backing,sampleRate)
      check()
    }
    const pcm = monoForPitch(channels.getChannelData(0), channels.numberOfChannels > 1 ? channels.getChannelData(1) : undefined)
    const song = songFromNotes(file.name.replace(/\.[^.]+$/, ''), backing ? 'Vocals removed' : 'Instrumental score',
      [],channels.duration,.6,'Audio',file,pcm)
    song.backing = backing
    song.bassReviewed = !!backing
    if (backing) {
      status('Finding the sung melody')
      song.vocalLine=await this.vocalLine(file,channels,request)
      song.leadVersion=leadVersion
      check()
    }
    status('Loading Basic Pitch')
    this.warm()
    const worker = this.worker!
    try {
      const notes = await new Promise<Note[]>((resolve, reject) => {
        this.reject = reject
        worker.onmessage = ({ data }) => {
          if (data.error) reject(new Error(data.error))
          if (typeof data.progress === 'number') status('Transcribing · ' + Math.round(data.progress * 100) + '%')
          if (data.notes) { song.beat = data.beat; resolve(data.notes) }
        }
        worker.postMessage({ pcm, mixed:removeVocals }, [pcm.buffer])
      })
      notes.sort((a,b)=>a.startTimeSeconds-b.startTimeSeconds)
      song.notes = notes
      if (song.vocalLine) {
        song.accompaniment = notes
        song.notes = addLead(notes,song.vocalLine)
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
