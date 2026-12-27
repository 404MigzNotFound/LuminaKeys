import { extractLead } from './lead.ts'

self.onmessage = ({data}:MessageEvent<Float32Array>) => {
  postMessage(extractLead(data))
}
