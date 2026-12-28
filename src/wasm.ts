import {setWasmPaths} from '@tensorflow/tfjs-backend-wasm'
import scalar from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'

export function configureWasm(){
  // Resolve the binaries relative to this build, including offline
  // subdirectory installations. Keep WebGL and JS for incompatible clients.
  setWasmPaths({
    'tfjs-backend-wasm.wasm':scalar,
    'tfjs-backend-wasm-simd.wasm':simd,
    'tfjs-backend-wasm-threaded-simd.wasm':threaded,
  })
}
