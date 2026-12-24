// The planner chooses a key, never a URL. Excerpts stay out of model instructions.
export const library={
  vision:'Computer_vision',memory:'Associative_memory_(psychology)',optics:'Pinhole_camera',
  body:'Robotics',learning:'N-gram',voice:'Speech_synthesis',motion:'Servomotor',hearing:'Microphone'
}
export async function consult(topic,request=fetch){
  if(!Object.hasOwn(library,topic))throw Error('unknown_topic')
  const url='https://en.wikipedia.org/wiki/'+library[topic]
  try{
    const response=await request('https://en.wikipedia.org/api/rest_v1/page/summary/'+library[topic],{
      redirect:'error',signal:AbortSignal.timeout(6000),headers:{'User-Agent':'ImagoDeiArchive/1.0 (https://github.com/ProteusMind/imago-dei)'}
    })
    if(!response.ok)throw Error()
    const result=await response.json()
    const excerpt=result.extract?.split(/(?<=\.) /)[0]?.slice(0,140)
    if(!excerpt||typeof excerpt!=='string')throw Error()
    return {url,excerpt,revision:String(result.revision||''),topic}
  }catch{return {url,topic,failed:true}}
}

// Parametric concept drawing. An agent authors the proportions in millimetres.
export function draft(value){
  if(!/^\d{2,3} \d{2,3} \d{2,3}$/.test(value))return
  const [w,h,separation]=value.split(' ').map(Number)
  if(w<80||w>300||h<80||h>350||separation<30||separation>w-38)return
  const x=(w-separation)/2,y=Math.round(h*.38)
  const openings=[x,w-x].map(cx=>({cx,cy:y,r:12}))
  return {w,h,separation,openings,unit:'mm',parts:['two camera apertures','one enclosure','one controller cavity']}
}
