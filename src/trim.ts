// Streaming MP3 encoders can leave a different amount of delay in each
// decoded sample. Measure the leading silence once, retaining a 2 ms ramp.
export function trimLeadIn(pcm:AudioBuffer) {
  const length=Math.min(pcm.length,Math.round(.13*pcm.sampleRate))
  let first=length
  for(let c=0;c<pcm.numberOfChannels;c++){
    const x=pcm.getChannelData(c)
    let peak=0
    for(let i=0;i<length;i++) peak=Math.max(peak,Math.abs(x[i]))
    if (peak<.0001) continue
    const threshold=peak*.015
    let i=0
    while(i<first && Math.abs(x[i])<threshold) i++
    first=i
  }
  return first===length ? 0 : Math.max(0,first-Math.round(.002*pcm.sampleRate))
}
