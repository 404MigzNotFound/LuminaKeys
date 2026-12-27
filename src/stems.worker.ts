import { separate } from './stems.ts'

// Only the WASM build runs here. No cross-origin isolation, third-party model
// host, audio upload or native application is required on GitHub Pages.
interface Ort {
  env: { wasm: { wasmPaths:string, numThreads:number } }
  Tensor: new (type:'float32', data:Float32Array, shape:number[]) => unknown
  InferenceSession: { create(url:string, options:object):Promise<{
    run(input:{mix:unknown}):Promise<{mask:{data:Float32Array}}>
    release():Promise<void>
  }> }
}
interface Job { left:Float32Array, right?:Float32Array, root:string, small:boolean }

async function run({left,right,root,small}: Job) {
  const script = root + 'ort.wasm.min.mjs'
  const ort = await import(/* @vite-ignore */ script) as Ort
  ort.env.wasm.wasmPaths = root
  ort.env.wasm.numThreads = 1
  const session = await ort.InferenceSession.create(root+'music.onnx', {
    executionProviders:['wasm'], graphOptimizationLevel:'all', logSeverityLevel:3,
  })
  try {
    postMessage({ progress:0 })
    const stereo = await separate(left,right ?? left,async (data,frames)=>{
      const mix = new ort.Tensor('float32',data,[1,2,frames,1024])
      const result = await session.run({mix})
      return result.mask.data
    }, progress=>postMessage({progress}),small ? 128 : 256)
    postMessage({stereo},{transfer:[stereo]})
  } finally {
    await session.release()
  }
}

self.onmessage = (e:MessageEvent<Job>) => {
  void run(e.data).catch(error=>{
    console.error('Local vocal separation failed',error)
    postMessage({failed:true})
  })
}
