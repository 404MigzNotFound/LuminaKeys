// Assemble CC BY 3.0 piano assets at build time. No third-party requests at playback.
import { mkdir, cp, stat, readFile, writeFile, rename } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const revision = '3382bf9496bba2486f5ab0de55a264d1dfc38404'
const source = 'https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/' + revision + '/Samples/'
const out = 'public/c5-v1/'
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0
const jobs = []
const add = (file, name, duration, peak) => jobs.push({ file, name, duration, peak })
for (let key = 36; key <= 96; key += 3) {
  const note = ['C','D#','F#','A'][(key % 12) / 3] + (Math.floor(key / 12) - 1)
  for (const layer of [4, 8, 11, 15]) {
    add(note + 'v' + layer, key + '-' + layer, key < 60 ? 16 : key < 78 ? 12 : 8, .75)
  }
  if (key <= 87) add('harmL' + note, 'ring-' + key, 2.5, .55)
  add('rel' + (key - 20), 'up-' + key, .6, .55)
}
for (const action of ['U','D']) add('pedal' + action + '1', 'pedal-' + action, .85, .5)

// CI converts the pinned public model. Local npm builds can reuse that
// exact static distribution without installing Python or TensorFlow.
const stems = 'public/stems-v1/'
await mkdir(stems, {recursive:true})
for (const filename of ['music.onnx','ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm','ort-license.txt','ThirdPartyNotices.txt']) {
  const path = stems+filename
  if ((await stat(path).catch(()=>null))?.size) continue
  const res = await fetch('https://404migznotfound.github.io/LuminaKeys/stems-v1/'+filename,
    {signal:AbortSignal.timeout(120000)})
  if (!res.ok || res.headers.get('content-type')?.includes('text/html'))
    throw new Error('Failed to download ' + filename + ' from the Lumina Keys distribution.')
  await writeFile(path+'.part',new Uint8Array(await res.arrayBuffer()))
  await rename(path+'.part',path)
}

await mkdir(out, { recursive: true })
await cp('node_modules/@spotify/basic-pitch/model', 'public', { recursive: true })
const ready = out + 'bank.json'
const spec = JSON.stringify({ revision, files: jobs.map(j => j.name + '.mp3') })
if (await readFile(ready, 'utf8').catch(() => '') === spec &&
    (await Promise.all(jobs.map(j => stat(out + j.name + '.mp3').catch(() => null)))).every(s => s?.size)) {
  console.log('Yamaha C5 bank verified.')
  process.exit(0)
}

function convert(input, args) {
  const result = spawnSync('ffmpeg', ['-loglevel', 'error', ...args], {
    input, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
  })
  if (result.status !== 0) throw new Error(String(result.stderr || result.error))
  return result.stdout
}

// Preserve stereo and natural dynamics within each strike. Playback supplies
// velocity gain after peak matching, so changing layers never doubles the gain.
function encode(bytes, job) {
  const pcm = convert(bytes, ['-i','pipe:0','-t',String(job.duration),'-ar','44100','-ac','2','-f','f32le','pipe:1'])
  const floats = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4)
  let peak = 0
  for (const v of floats) peak = Math.max(peak, Math.abs(v))
  if (!peak) throw new Error('Empty audio in ' + job.file)
  let first = 0
  while (first < floats.length && Math.abs(floats[first]) < peak * .003) first++
  const trim = Math.max(0, Math.floor(first / 2) - 90)
  const duration = (floats.length / 2 - trim) / 44100
  const fade = Math.min(duration * .3, 1.5)
  const filter = 'atrim=start_sample=' + trim + ',asetpts=PTS-STARTPTS,volume=' +
    job.peak / peak + ',afade=t=out:st=' + (duration - fade) + ':d=' + fade
  return convert(pcm, ['-f','f32le','-ar','44100','-ac','2','-i','pipe:0','-af', filter,
    '-map_metadata','-1','-c:a','libmp3lame','-b:a',job.duration >= 8 ? '160k' : '112k','-f','mp3','pipe:1'])
}

let total = 0
const pending = jobs.slice()
async function run() {
  while (pending.length) {
    const job = pending.shift()
    const file = job.name + '.mp3'
    const url = ffmpeg ? source + encodeURIComponent(job.file) + '.flac'
      : 'https://404migznotfound.github.io/LuminaKeys/c5-v1/' + file
    for (let retry = 0; ; retry++) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(45000) })
        if (!response.ok) throw new Error(job.file + ' HTTP ' + response.status)
        const bytes = Buffer.from(await response.arrayBuffer())
        const data = ffmpeg ? encode(bytes, job) : bytes
        if (data.length < 500 || (data.toString('ascii',0,3) !== 'ID3' && data[0] !== 255))
          throw new Error('Invalid audio ' + file)
        await writeFile(out + file + '.part', data)
        await rename(out + file + '.part', out + file)
        total += data.length
        break
      } catch (err) {
        if (retry === 3) throw err
        await delay(1000 * (retry + 1))
      }
    }
  }
}
await Promise.all(Array.from({length: 5}, run))
await writeFile(ready, spec)
console.log('Yamaha C5 prepared', jobs.length, 'samples,', (total / 1048576).toFixed(2), 'MiB')
