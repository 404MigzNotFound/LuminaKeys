import { endOf, type Note, type Song } from './music.ts'
import { chordsOf } from './harmony.ts'

// A section revision keeps the surrounding score's analysis version.
export const engine=(separated:boolean)=>separated ? 23 : 22
export type Section=[number,number]
export function versionLabel(song:Song) {
  const current=engine(!!song.backing)
  const version=song.analysisVersion ? 'v'+song.analysisVersion : 'unversioned'
  const status=song.analysisVersion===current ? 'Current analysis · '+version :
    'Older analysis · '+version+' · refresh available (v'+current+')'
  if(song.section) return 'Section updated · '+song.section.map(n=>n.toFixed(1)).join('–')+' s · Outside section · '+status
  return song.kind==='Edit' ? 'Manual edit' : status
}

export function revision(previous:Song,fresh:Song,section?:Section,offset=0):Song {
  const number=(previous.revision??1)+1
  const identity={source:previous.source,sourceId:previous.sourceId??previous.id,previousId:previous.id,
    title:previous.title.replace(/ · v\d+$/,'')+' · v'+number,revision:number}
  if(!section) return {...fresh,...identity}
  const [a,b]=section
  // Replace attacks inside the selected range only. Preserve edits and
  // durations of held keys outside it, including notes spanning the cut.
  function splice(before:Note[],after:Note[]) {
    const fixed=before.filter(n=>n.startTimeSeconds<a || n.startTimeSeconds>=b)
    const held=new Map<number,number>(),next=new Map<number,number>()
    for(const n of fixed){
      if(n.startTimeSeconds<a) held.set(n.pitchMidi,endOf(n))
      else if(!next.has(n.pitchMidi)) next.set(n.pitchMidi,n.startTimeSeconds)
    }
    for(const n of after) {
      const at=n.startTimeSeconds+offset
      if(at<a || at>=b || at<(held.get(n.pitchMidi)??0)) continue
      const end=Math.min(at+n.durationSeconds,next.get(n.pitchMidi)??previous.duration,previous.duration)
      if(end>at) fixed.push({...n,startTimeSeconds:at,durationSeconds:end-at})
    }
    return fixed.sort((x,y)=>x.startTimeSeconds-y.startTimeSeconds || x.pitchMidi-y.pitchMidi)
  }
  const notes=splice(previous.notes,fresh.notes)
  if(!notes.some(n=>n.startTimeSeconds>=a && n.startTimeSeconds<b)) throw new Error('No verified attacks in this section. Try a wider range.')
  const bed=splice(previous.accompaniment??previous.notes.filter(n=>!n.lead),fresh.accompaniment??fresh.notes.filter(n=>!n.lead))
  const vocalLine=notes.filter(n=>n.lead)
  return {...previous,...identity,selection:undefined,section,notes,kind:'Edit',originKind:'Audio',id:undefined,
    detected:splice(previous.detected??previous.notes,fresh.detected??fresh.notes),
    instruments:bed,accompaniment:bed,vocalLine,tracked:undefined,chords:chordsOf(bed,previous.beat)}
}

// Share one original File between revisions. The owner can be removed in
// any order. Elect a successor in the same IndexedDB transaction.
export function sharedRows(rows:Song[],item:Song,remove:boolean) {
  const sourceId=item.sourceId??item.id
  const peers=rows.filter(s=>(s.sourceId??s.id)===sourceId && s.id!==item.id)
  const owner=peers.find(s=>s.source)
  if(!remove) return [{...item,sourceId,source:owner ? undefined : item.source}]
  if(owner || !peers.length || !item.source) return []
  return [{...peers[0],source:item.source}]
}

export function hydrate(rows:Song[]) {
  const files=new Map(rows.filter(s=>s.source).map(s=>[s.sourceId??s.id,s.source]))
  return rows.map(s=>s.sourceId && !s.source ? {...s,source:files.get(s.sourceId)} : s)
}
