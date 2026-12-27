// The two-stem network is trained on stereo 44.1 kHz, 4096-point Hann
// spectrograms, with 75% overlap. Retain each channel's original phase.
export const rate = 44100
const size = 4096, step = 1024, bins = 1024
const hann = new Float32Array(size)
const cos = new Float32Array(size/2), sin = new Float32Array(size/2)
const reverse = new Uint16Array(size)
for (let j=0; j<size; j++) {
  const angle = 2*Math.PI*j/size
  hann[j] = .5 - .5*Math.cos(angle)
  if (j<size/2) {
    cos[j] = Math.cos(angle)
    sin[j] = Math.sin(angle)
  }
  reverse[j] = (reverse[j>>1] >> 1) | ((j&1) << 11)
}

function fft(re:Float32Array, im:Float32Array, inverse=false) {
  for (let i=0; i<size; i++) {
    const j = reverse[i]
    if (i >= j) continue
    const a = re[j], b = im[j]
    re[j] = re[i]
    im[j] = im[i]
    re[i] = a
    im[i] = b
  }
  for (let half=1;half<size;half*=2) {
    const stride = size/(2*half)
    for (let off=0;off<size;off+=2*half) {
      for (let j=0;j<half;j++) {
        const a = off+j, b = a+half, k=j*stride
        const c=cos[k], s=inverse ? sin[k] : -sin[k]
        const x=re[b]*c-im[b]*s, y=re[b]*s+im[b]*c
        re[b]=re[a]-x
        im[b]=im[a]-y
        re[a]+=x
        im[a]+=y
      }
    }
  }
}

export function wav(samples:number) {
  const file = new ArrayBuffer(44+samples*4)
  const view = new DataView(file)
  const tag = (i:number,s:string) => {
    for (let j=0; j<s.length; j++) view.setUint8(i+j,s.charCodeAt(j))
  }
  tag(0,'RIFF')
  view.setUint32(4,file.byteLength-8,true)
  tag(8,'WAVEfmt ')
  view.setUint32(16,16,true)
  view.setUint16(20,1,true)
  view.setUint16(22,2,true)
  view.setUint32(24,rate,true)
  view.setUint32(28,rate*4,true)
  view.setUint16(32,4,true)
  view.setUint16(34,16,true)
  tag(36,'data')
  view.setUint32(40,samples*4,true)
  return file
}

export type Mask = (spectrum:Float32Array, frames:number) => Promise<Float32Array>

// Context frames supply the network at block boundaries. Emit every analysis
// frame exactly once. Only four hops of audio need to stay in the overlap sum.
export async function separate(left:Float32Array,right:Float32Array, predict:Mask,
  progress:(value:number)=>void, block=256) {
  if (!left.length || left.length !== right.length || block%64 || block<128)
    throw new Error('Invalid separator input')
  const output = wav(left.length)
  const bytes = new DataView(output)
  const real = new Float32Array(size), imag = new Float32Array(size)
  const tails = [new Float32Array(size), new Float32Array(size)]
  const channels = [left,right]
  const total = Math.ceil(left.length/step)+4
  const context = 32
  const core = block-2*context
  function transform(samples:Float32Array,offset:number) {
    real.fill(0)
    imag.fill(0)
    for (let i=Math.max(0,-offset);i<Math.min(size,samples.length-offset);i++)
      real[i] = samples[offset+i]*hann[i]
    fft(real,imag)
  }
  const scratch=new Float32Array(2*block*bins)
  for (let base=0; base<total; base+=core) {
    const count = Math.min(core,total-base)
    const frames = Math.ceil((count+context*2)/64)*64
    const magnitudes = scratch.subarray(0,2*frames*bins)
    magnitudes.fill(0)
    for (let c=0;c<2;c++) {
      for (let f=0;f<frames;f++) {
        const frame=base+f-context
        if (frame<0 || frame>=total) continue
        transform(channels[c],frame*step-size)
        const pos=(c*frames+f)*bins
        for (let k=0;k<bins;k++) magnitudes[pos+k]=Math.sqrt(real[k]**2+imag[k]**2)
      }
    }
    const mask = await predict(magnitudes,frames)
    if (mask.length!==magnitudes.length) throw new Error('Unexpected separator output')
    // A mask is a proportion. Bound it before extrapolating the high band.
    for (let j=0;j<mask.length;j++) {
      if (!Number.isFinite(mask[j])) throw new Error('Invalid instrument mask')
      mask[j]=Math.min(1,Math.max(0,mask[j]))
    }
    for (let c=0;c<2;c++) {
      const tail=tails[c]
      for (let f=0;f<count;f++) {
        const offset=(base+f)*step-size
        const pos=(c*frames+f+context)*bins
        transform(channels[c],offset)
        // Above the learned 11 kHz bandwidth, extend the upper-band mask
        // smoothly to keep the air of cymbals and other treble instruments.
        let high=0, weight=0
        for (let k=bins-128;k<bins;k++) {
          const w=magnitudes[pos+k]+1e-6
          high+=mask[pos+k]*w
          weight+=w
        }
        high/=weight
        for (let k=0;k<=size/2;k++) {
          const gain=k<bins ? mask[pos+k] : high
          real[k]*=gain
          imag[k]*=gain
          if (k && k<size/2) {
            real[size-k]=real[k]
            imag[size-k]=-imag[k]
          }
        }
        fft(real,imag,true)
        // Sum of four squared periodic Hann windows is 1.5.
        for (let j=0;j<size;j++) tail[j]+=real[j]*hann[j]/(size*1.5)
        if (offset>=0) {
          const limit=Math.min(step,left.length-offset)
          for (let j=0;j<limit;j++) {
            const v=Math.max(-1,Math.min(1,tail[j]))
            bytes.setInt16(44+4*(offset+j)+c*2,Math.round(v*32767),true)
          }
        }
        tail.copyWithin(0,step)
        tail.fill(0,size-step)
      }
    }
    progress((base+count)/total)
  }
  return output
}
