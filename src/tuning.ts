// The instrumental detector and its verifiers assume A4 = 440 Hz. A recording
// that sits between keys splits its notes across neighbouring semitones, so
// measure one global offset and analyse a retuned copy.

const size = 8192
// Smaller offsets stay inside the detector's own tolerance. Leaving them alone
// keeps in-tune recordings bit-for-bit unchanged.
const threshold = .2
// A correction near half a semitone cannot tell which neighbor was meant.
// Never move the audio further than this.
const limit = .35

function spectrum(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i=1,j=0; i<n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i],re[j]] = [re[j],re[i]]; [im[i],im[j]] = [im[j],im[i]] }
  }
  for (let len=2; len<=n; len<<=1) {
    const dx = Math.cos(-2*Math.PI/len), dy = Math.sin(-2*Math.PI/len)
    for (let i=0; i<n; i+=len) {
      let x = 1, y = 0
      for (let j=i; j<i+len/2; j++) {
        const k = j+len/2
        const u = re[k]*x - im[k]*y, v = re[k]*y + im[k]*x
        re[k] = re[j]-u; im[k] = im[j]-v
        re[j] += u; im[j] += v
        ;[x,y] = [x*dx-y*dy, x*dy+y*dx]
      }
    }
  }
}

// Returns how sharp (positive) or flat the recording is, in semitones, or 0
// when it is close to concert pitch or the evidence does not agree.
export function tuningOffset(pcm: Float32Array, rate: number) {
  const re = new Float64Array(size), im = new Float64Array(size), mag = new Float64Array(size/2)
  const lo = Math.ceil(150*size/rate), hi = Math.floor(1000*size/rate)
  const hop = Math.max(size, Math.floor(pcm.length/240))
  let x = 0, y = 0, total = 0, peaks = 0
  for (let start=0; start+size<=pcm.length; start+=hop) {
    for (let i=0; i<size; i++) {
      re[i] = pcm[start+i] * (.5-.5*Math.cos(2*Math.PI*i/size))
      im[i] = 0
    }
    spectrum(re,im)
    let loudest = 0
    for (let k=lo-1; k<=hi+1; k++) {
      mag[k] = Math.hypot(re[k],im[k])
      if (mag[k] > loudest) loudest = mag[k]
    }
    if (loudest < 1) continue
    for (let k=lo; k<=hi; k++) {
      if (mag[k] < .15*loudest || mag[k] <= mag[k-1] || mag[k] < mag[k+1]) continue
      const a = Math.log(mag[k-1]+1e-12), b = Math.log(mag[k]), c = Math.log(mag[k+1]+1e-12)
      const hz = (k + .5*(a-c)/(a-2*b+c)) * rate / size
      const angle = 2*Math.PI * (69+12*Math.log2(hz/440))
      x += Math.cos(angle)*mag[k]
      y += Math.sin(angle)*mag[k]
      total += mag[k]
      ++peaks
    }
  }
  if (peaks < 24 || Math.hypot(x,y) < .55*total) return 0
  const offset = Math.atan2(y,x) / (2*Math.PI)
  return Math.abs(offset) < threshold ? 0 : offset
}

// Resample to concert pitch. A time t in the result is t * ratio in the source.
export function retuneRatio(offset: number) {
  return 2 ** (-Math.max(-limit,Math.min(limit,offset))/12)
}

export function retune<T extends Float32Array | Int16Array>(x: T, offset: number): T {
  const ratio = retuneRatio(offset)
  const out = new (x.constructor as new (n:number)=>T)(Math.floor(x.length/ratio))
  const peak = x instanceof Int16Array ? 32767 : Infinity
  for (let i=0; i<out.length; i++) {
    const at = i*ratio, k = Math.floor(at), f = at-k
    const a = x[k-1] ?? x[k] ?? 0, b = x[k] ?? 0, c = x[k+1] ?? b, d = x[k+2] ?? c
    const v = b + .5*f*(c-a + f*(2*a-5*b+4*c-d + f*(3*(b-c)+d-a)))
    out[i] = Math.max(-peak, Math.min(peak, v))
  }
  return out
}
