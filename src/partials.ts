import {hann} from './window.ts'
import {clamp, endOf, type Note} from './music.ts'

const rate=22050
const hz=(midi:number)=>440*2**((midi-69)/12)

// Fit both competing fundamentals simultaneously. Looking at FFT bins in
// isolation mistakes the skirt of a loud walking bass for the preceding key.
// Solve the four-parameter least squares system with pivoting. If either
// pitch is unresolvable, leave the detection alone.
export function displacedBass(x:Float32Array,n:Note,step:Note) {
  const at=Math.max(n.startTimeSeconds,step.startTimeSeconds)+.016
  const from=Math.round(rate*at)
  const count=Math.floor(rate*Math.min(.205,Math.min(endOf(n),endOf(step))-at))
  const a=hz(n.pitchMidi),b=hz(step.pitchMidi)
  if(count<.116*rate || from+count>x.length || Math.abs(a-b)*count/rate<.85) return false
  const rows=Array.from({length:4},()=>new Float64Array(5))
  const basis=new Float64Array(5)
  for(let i=0;i<count;i++){
    const angle=2*Math.PI*i/rate
    basis[0]=Math.cos(angle*a)
    basis[1]=Math.sin(angle*a)
    basis[2]=Math.cos(angle*b)
    basis[3]=Math.sin(angle*b)
    basis[4]=x[from+i]
    const weight=.5-.5*Math.cos(2*Math.PI*i/count)
    for(let j=0;j<4;j++) for(let k=0;k<5;k++) rows[j][k]+=weight*basis[j]*basis[k]
  }
  for(let i=0;i<4;i++){
    for(let j=i+1;j<4;j++) if(Math.abs(rows[j][i])>Math.abs(rows[i][i]))
      [rows[i],rows[j]]=[rows[j],rows[i]]
    const divisor=rows[i][i]
    if(Math.abs(divisor)<.01*count) return false
    for(let k=4;k>=i;k--) rows[i][k]/=divisor
    for(let j=0;j<4;j++) if(i!==j)
      for(let k=4;k>=i;k--) rows[j][k]-=rows[j][i]*rows[i][k]
  }
  const held=Math.hypot(rows[0][4],rows[1][4])
  const moving=Math.hypot(rows[2][4],rows[3][4])
  return moving>.012 && held<moving*.066
}

// Scan a local, pitch-specific envelope at 4 ms intervals. A short window
// resolves the attack and a longer one verifies that the pitch persists.
// Only a clean rise can move an onset. A neighboring roll or an independent
// repeat must keep its own position.
export function measuredAttack(x:Float32Array,n:Note,earliest:number) {
  const at=n.startTimeSeconds
  if(n.lead || n.durationSeconds<.11 || at<.015) return at
  const f=hz(n.pitchMidi)
  const width=Math.round(rate*clamp(7/f,.024,.06))
  const stride=Math.round(rate*.004)
  const c=2*Math.cos(2*Math.PI*f/rate)
  const center=Math.round(at*rate)
  const taper=hann(width)
  const envelope=new Float64Array(47)
  let max=0
  for(let k=0;k<envelope.length;k++){
    const start=center+(k-23)*stride-(width>>1)
    if(start<0 || start+width>x.length) continue
    let a=0,b=0,power=0
    for(let i=0;i<width;i++){
      const v=x[start+i]*taper[i]
      const next=v+c*a-b
      b=a
      a=next
      power+=v*v
    }
    const value=Math.max(0,a*a+b*b-c*a*b)
    if(value>.002*width*power && value>1e-9) envelope[k]=Math.sqrt(value)
    if(k>=17 && k<=33) max=Math.max(max,envelope[k])
  }
  if(!max) return at
  let best=0,answer=at
  for(let i=6;i<=35;i++){
    const before=Math.max(envelope[i-6],envelope[i-5],envelope[i-4])
    const after=Math.min(envelope[i+4],envelope[i+5],envelope[i+6],envelope[i+9])
    if(after<max*.54 || before>after*.23 || envelope[i]<after*.25 || envelope[i]>after*.83) continue
    const rise=(envelope[i+2]-envelope[i-2])*(1-.012*Math.abs(i-23))
    const time=(center+(i-24)*stride)/rate
    if(rise>Math.max(best,.26*max) && time>=earliest && time<=endOf(n)-.075){
      answer=time
      best=rise
    }
  }
  return answer
}
