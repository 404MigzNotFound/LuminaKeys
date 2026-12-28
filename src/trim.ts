// Streaming MP3 encoders can leave a different amount of delay in each
// decoded sample. Measure the leading silence once, retaining a 2 ms ramp.
export function hammerStart(pcm:AudioBuffer) {
  const length=Math.min(pcm.length,Math.round(.13*pcm.sampleRate))
  // Only read the attack. Exposing the entire decoded channel to JS
  // can force the browser to copy it when a source acquires the buffer.
  const head=typeof pcm.copyFromChannel==='function' ? new Float32Array(length) : undefined
  let first=length
  for(let c=0;c<pcm.numberOfChannels;c++){
    if(head)pcm.copyFromChannel(head,c)
    const x=head || pcm.getChannelData(c)
    let peak=0
    for(let i=0;i<length;i++) peak=Math.max(peak,Math.abs(x[i]))
    if (peak<.0001) continue
    const threshold=peak*.015
    let i=0
    while(i<first && Math.abs(x[i])<threshold) i++
    first=i
  }
  return first===length ? 0 : first
}

export function trimLeadIn(pcm:AudioBuffer) {
  return Math.max(0,hammerStart(pcm)-Math.round(.002*pcm.sampleRate))
}

// Transparent through ordinary playing levels. A smooth knee after the
// compressor caps the first transient even on a dense fortissimo chord.
export function ceilingCurve() {
  return Float32Array.from({length:4097},(_,i)=>{
    const x=i/2048-1
    const level=Math.abs(x)
    return level<=.76 ? x : Math.sign(x)*(.76+.22*Math.tanh((level-.76)/.22))
  })
}
