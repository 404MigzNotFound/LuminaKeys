// CI packs the pinned checkpoint first. Local builds can reuse that exact
// binary without installing Python. No runtime request leaves this site.
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const target='public/voice-tiny.bin'
const checksum='059feb4c2112084255b72f80b9070a73b3aa92b8d1aad19dc1cae4bb0342e5f1'
const valid=b=>createHash('sha256').update(b).digest('hex')===checksum
if(!valid(await readFile(target).catch(()=>''))){
  const res=await fetch('https://404migznotfound.github.io/LuminaKeys/voice-tiny.bin',{signal:AbortSignal.timeout(90000)})
  if(!res.ok) throw Error('Voice model unavailable. Run python scripts/voice.py with h5py installed.')
  const data=new Uint8Array(await res.arrayBuffer())
  if(!valid(data)) throw Error('Unexpected voice model. Run python scripts/voice.py with h5py installed.')
  await writeFile(target,data)
}
