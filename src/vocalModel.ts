// CREPE Tiny architecture, MIT, see public/credits.txt. Three observations
// per event keep the second pass bounded on long recordings.
import * as tf from '@tensorflow/tfjs'
import {configureWasm} from './wasm.ts'
import {centers,reconcile,checkRegister,type Estimate} from './vocalCheck.ts'
import type {VocalTone} from './pianoLine.ts'

function estimate(row:Float32Array):Estimate {
  let k=0
  for(let j=1;j<row.length;j++) if(row[j]>row[k]) k=j
  let sum=0,weight=0
  for(let j=Math.max(0,k-4);j<Math.min(row.length,k+5);j++){
    sum+=row[j]*(1997.3794084376191+20*j)
    weight+=row[j]
  }
  return {pitch:69+12*Math.log2(10/440)+sum/(100*weight),strength:row[k]}
}

// The residual is sampled at 22.05 kHz. Use a centered low pass during
// conversion to the model's 16 kHz reference and normalize per frame.
function sample(x:Float32Array,at:number,out:Float32Array){
  let sum=0,power=0
  for(let i=0;i<1024;i++){
    const center=(at+(i-512)/16000)*22050
    const index=Math.floor(center)
    let v=0
    for(let j=index-7;j<=index+8;j++){
      const d=center-j
      const sinc=d===0 ? .68 : Math.sin(.68*Math.PI*d)/(Math.PI*d)
      v+=(x[j]??0)*sinc*(.5+.5*Math.cos(Math.PI*d/8))
    }
    out[i]=v;sum+=v;power+=v*v
  }
  const mean=sum/1024
  const dev=Math.sqrt(Math.max(1e-10,power/1024-mean*mean))
  for(let i=0;i<1024;i++)out[i]=(out[i]-mean)/dev
}

export async function checkVocalPitch(x:Float32Array,line:VocalTone[],url:string){
  configureWasm()
  if(!await tf.setBackend('wasm'))return line
  const response=await fetch(url)
  if(!response.ok)throw Error('Voice weights unavailable')
  const data=new Float32Array(await response.arrayBuffer())
  if(data.byteLength!==1948384)throw Error('Invalid voice weights')
  const times=centers(line),result:Estimate[]=[]
  let offset=0
  const take=<T extends number[]>(shape:T)=>{
    const count=shape.reduce((v,n)=>v*n,1)
    offset+=count
    return tf.tensor(data.subarray(offset-count,offset),shape)
  }
  tf.engine().startScope()
  try{
    let depth=1
    const layers=[128,16,16,16,32,64].map((size,i)=>{
      const kernel=take([i?64:512,1,depth,size]) as tf.Tensor4D
      depth=size
      const vector=()=>take([size]) as tf.Tensor1D
      return {kernel,bias:vector(),mean:vector(),variance:vector(),beta:vector(),gamma:vector()}
    })
    const dense=take([256,360]) as tf.Tensor2D,bias=take([360])
    const block=new Float32Array(8*1024)
    for(let start=0;start<times.length;start+=8){
      const count=Math.min(8,times.length-start)
      for(let j=0;j<count;j++)sample(x,times[start+j],block.subarray(j*1024,(j+1)*1024))
      const scores=tf.tidy(()=>{
        let y=tf.tensor4d(block.subarray(0,count*1024),[count,1024,1,1])
        for(const [i,l] of layers.entries()){
          y=tf.conv2d(y,l.kernel,i?1:[4,1],'same').add(l.bias).relu() as tf.Tensor4D
          y=tf.batchNorm(y,l.mean,l.variance,l.beta,l.gamma,.001) as tf.Tensor4D
          y=tf.maxPool(y,[2,1],[2,1],'valid')
        }
        return y.reshape([count,256]).matMul(dense).add(bias).sigmoid().dataSync() as Float32Array
      })
      for(let i=0;i<count;i++) result.push(estimate(scores.subarray(360*i,360*(i+1))))
    }
    return checkRegister(x,reconcile(line,result))
  }finally{tf.engine().endScope()}
}
