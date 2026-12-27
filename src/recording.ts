// A timebase belongs to the decoded recording. Never infer padding from
// amplitude or silence. Unknown encapsulations retain the decoder's clock.
interface Mp3Info { rate:number, samples:number, front:number, back:number }

export function mp3Info(x:Uint8Array,analysisVersion=Infinity):Mp3Info|undefined {
  if(analysisVersion<15 || x.length<64) return
  const view=new DataView(x.buffer,x.byteOffset,x.length)
  const tag=(i:number,n:number)=>String.fromCharCode(...x.subarray(i,i+n))
  let start=0
  if(tag(0,3)==='ID3') {
    if(x[3]<2 || x[3]>4 || x.subarray(6,10).some(b=>b>127)) return
    for(let i=6;i<10;i++) start=start*128+x[i]
    start+=10+(x[3]===4 && (x[5]&16)?10:0)
  }
  if(start+40>=x.length) return
  const version=(x[start+1]>>3)&3
  if(version===1) return
  const first=version===3, mono=x[start+3]>>6===3
  const rate=[44100,48000,32000][(x[start+2]>>2)&3]/(first?1:version===2?2:4)
  if(!rate) return
  const bits=first?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:
    [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]
  const length=(i:number)=>{
    if(x[i]!==255 || (x[i+1]&254)!==(226|(version<<3)) ||
       ((x[i+2]^x[start+2])&12)!==0) return 0
    const kbps=bits[x[i+2]>>4]
    return kbps ? Math.floor((first?144000:72000)*kbps/rate)+((x[i+2]>>1)&1) : 0
  }
  const size=length(start), frame=first?1152:576
  if(!size || !length(start+size)) return
  const header=start+4+(first?(mono?17:32):(mono?9:17))
  if(tag(header,4)==='Xing' || tag(header,4)==='Info'){
    const flags=view.getUint32(header+4)
    if(!(flags&1) || flags>15) return
    const count=view.getUint32(header+8)
    const encoder=header+12+((flags&2)?4:0)+((flags&4)?100:0)+((flags&8)?4:0)
    if(encoder+24>start+size || !['LAME','Lavc','Lavf'].includes(tag(encoder,4))) return
    const i=encoder+21, delay=x[i]*16+(x[i+1]>>4), pad=(x[i+1]&15)*256+x[i+2]
    if(!delay || delay>2304 || pad<529 || pad>3456 || count*frame<=delay+pad) return
    return {rate,samples:count*frame,front:delay+529,back:pad-529}
  }
  // Non-seekable libmp3lame output lacks a frame count and tail padding.
  // Require both encoder signatures and a complete MPEG-1 frame chain.
  // Some distributions ship LAME with a beta suffix in its fill bytes.
  // A saved section or comparison must still use its original timebase.
  const signature=analysisVersion>=17 ? /LAME3\.\d{2,3}(?: \(beta \d{1,2}\))?U{3}/ : /LAME3\.\d{2,3}U{3}/
  if(!first || !tag(0,Math.min(1024,start)).includes('Lavf') ||
     !signature.test(tag(header,Math.min(96,start+size-header)))) return
  let frames=0
  for(let i=start;i<x.length;frames++){
    const n=length(i)
    if(!n || i+n>x.length) return
    i+=n
  }
  if(frames>=3) return {rate,samples:frames*frame,front:576+529,back:0}
}

export function decodedRange(info:Mp3Info|undefined,length:number,rate:number) {
  if(info && Math.abs(length-info.samples*rate/info.rate)<=1.01) {
    const start=Math.round(info.front*rate/info.rate)
    const count=Math.round((info.samples-info.front-info.back)*rate/info.rate)
    if(count>0) return [start,Math.min(length-start,count)]
  }
  return [0,length]
}

export async function decodeRecording(file:Blob,rate:number,analysisVersion=Infinity) {
  const decoder=new OfflineAudioContext(2,1,rate)
  const bytes=await file.arrayBuffer()
  // decodeAudioData takes ownership of the input bytes.
  const info=mp3Info(new Uint8Array(bytes),analysisVersion)
  const pcm=await decoder.decodeAudioData(bytes)
  const [start,length]=decodedRange(info,pcm.length,rate)
  if(!start && length===pcm.length) return pcm
  const output=decoder.createBuffer(pcm.numberOfChannels,length,rate)
  for(let c=0;c<pcm.numberOfChannels;c++)
    output.copyToChannel(pcm.getChannelData(c).subarray(start,start+length),c)
  return output
}
