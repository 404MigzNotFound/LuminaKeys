import { review, type Review } from './review.ts'

self.onmessage=({data}:MessageEvent<Review>)=>postMessage(review(data))
