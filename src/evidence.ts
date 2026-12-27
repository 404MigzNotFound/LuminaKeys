// Combine aligned channels without losing the lead when polarity is reversed.
// Subtract each backing channel before measuring correlation. Subtracting
// separately normalized mono signals would leak every centered instrument.
export function centered(left:Float32Array,right:Float32Array,a?:Float32Array,b?:Float32Array) {
  const length=Math.min(left.length,right.length,a?.length??Infinity,b?.length??Infinity)
  const x=new Float32Array(length)
  let mix=.5
  for(let start=0;start<length;start+=2048) {
    const end=Math.min(length,start+2048)
    let power=0,cross=0
    for(let i=start;i<end;i++){
      const l=left[i]-(a?.[i]??0), r=right[i]-(b?.[i]??0)
      power+=l*l+r*r
      cross+=l*r
    }
    const target=power<1e-9 ? mix : 2*cross<-.65*power ? 1 : 2*cross>-.45*power ? .5 : mix
    if(!start) mix=target
    for(let i=start;i<end;i++){
      mix+=(target-mix)*.018
      x[i]=(left[i]-(a?.[i]??0))*mix+(right[i]-(b?.[i]??0))*(1-mix)
    }
  }
  return x
}

export interface Pulse { time:number, strength:number, noise:boolean }

// Analyze changes of energy across low, middle and high bands. These are
// timing cues only. They cannot create a note or change the backing WAV.
export function transients(pcm:Float32Array,rate:number) {
  const hop=Math.round(rate*.01), bins=Math.ceil(pcm.length/hop)
  const flux=new Float32Array(bins), hiss=new Uint8Array(bins)
  const slow=1-Math.exp(-2*Math.PI*150/rate),fast=1-Math.exp(-2*Math.PI*2700/rate)
  let bass=0,treble=0,lo=0,mid=0,hi=0
  for(let f=0;f<bins;f++) {
    let a=0,b=0,c=0
    for(let j=f*hop;j<Math.min(pcm.length,(f+1)*hop);j++){
      bass+=slow*(pcm[j]-bass)
      treble+=fast*(pcm[j]-treble)
      a+=bass*bass
      b+=(treble-bass)**2
      c+=(pcm[j]-treble)**2
    }
    hiss[f]=Number(c>.26*(a+b) && c>.0001)
    const rise=(v:number,base:number)=>Math.max(0,Math.log((v+.00012)/(base+.00012)))
    flux[f]=rise(a,lo)+rise(b,mid)+.7*rise(c,hi)
    lo=.72*lo+.28*a
    mid=.72*mid+.28*b
    hi=.72*hi+.28*c
  }
  const pulses:Pulse[]=[]
  for(let i=0;i<bins;i++){
    if(flux[i]<1.9 || flux[i]<(flux[i-1]??0) || flux[i]<=(flux[i+1]??0)) continue
    const last=pulses.at(-1), time=i*hop/rate
    if(last && time-last.time<.06) {
      if(last.strength>=flux[i]) continue
      pulses.pop()
    }
    pulses.push({time,strength:flux[i],noise:!!hiss[i]})
  }
  return pulses
}
