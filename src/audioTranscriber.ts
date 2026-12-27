import { songFromNotes } from './music.ts'
import { monoForPitch, sampleRate } from './transcription.ts'
import type { Note, Song } from './music.ts'

export class AudioTranscriber {
  private worker?: Worker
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
    this.worker?.terminate()
    this.worker = undefined
    this.reject?.(error)
    this.reject = undefined
  }

  async transcribe(file: File, status: (message: string) => void): Promise<Song> {
    if (!/\.(mp3|wav)$/i.test(file.name)) throw new Error('Choose an MP3 or WAV file.')
    if (!file.size) throw new Error('The file is empty.')
    const request = ++this.request
    status('Decoding audio')
    // Decode at the model rate. The recording never connects to a speaker.
    const decoder = new OfflineAudioContext(1, 1, sampleRate)
    const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
      .catch(() => { throw new Error('Cannot decode this audio. Try a different MP3 or WAV.') })
    if (request !== this.request) throw new DOMException('Cancelled', 'AbortError')
    let channels = buffer
    if (buffer.numberOfChannels > 2) {
      const context = new OfflineAudioContext(2, buffer.length, sampleRate)
      const src = context.createBufferSource()
      src.buffer = buffer
      src.connect(context.destination)
      src.start()
      channels = await context.startRendering()
    }
    if (request !== this.request) throw new DOMException('Cancelled', 'AbortError')
    const pcm = monoForPitch(channels.getChannelData(0), channels.numberOfChannels > 1 ? channels.getChannelData(1) : undefined)
    const song = songFromNotes(file.name.replace(/\.[^.]+$/, ''), 'Piano only', [], buffer.duration, .6, 'Audio', file, pcm)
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
        worker.postMessage({ pcm }, [pcm.buffer])
      })
      if (!notes.length) throw new Error('No notes detected. Try a clear melody or solo instrument.')
      song.notes = notes.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
      return song
    } finally {
      if (worker === this.worker) {
        this.reject = undefined
        this.cancel()
      }
    }
  }
}
