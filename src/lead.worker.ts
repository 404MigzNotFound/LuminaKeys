import { downsampleVoice, extractLead } from './lead.ts'

self.onmessage = async ({data:{x,model}}:MessageEvent<{x:Float32Array,model?:string}>) => {
  const line=extractLead(downsampleVoice(x))
  if(model && line.length) {
    try {
      const {checkVocalPitch}=await import('./vocalModel.ts')
      postMessage(await checkVocalPitch(x,line,model))
      return
    } catch {
      // Preserve local pitch tracking on browsers without a WASM backend.
      console.warn('Vocal pitch check unavailable. Using the periodicity tracker.')
    }
  }
  postMessage(line)
}
