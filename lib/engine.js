import { dayOf, MODEL } from './model.js'

export const FIRSTBORN_LAMPORTS=150_000_000
const founders=[
  ['pater','father','an anatomist. insists on a way to close the eyes from the inside.',[66,12,95]],
  ['mater','mother','remembers every version of the family. edits the memories she passes on.',[80,94,48]],
  ['filius','firstborn','knows things his parents agreed to leave out. checks their answers against each other.',[97,61,83]]
]
function founder(index,at){
  const [id,en,voice,traits]=founders[index]
  return {id,en,voice,traits,at,gen:index===2?1:0,parents:index===2?['pater','mater']:[],memories:[]}
}
function world(now){
  return {created:now,cast:[founder(0,now),founder(1,now)],pending:[],n:0,proposals:[],
    nextBirth:null,nextProposal:now+45000,nextLine:now,nextCall:now,failed:0,status:'starting',lead:0}
}
function clean(s,max=220){
  if(typeof s!=='string'||s.length>max||/(?:https?:|www\.|@\w|\b(?:buy|sell)\s+\$)/i.test(s))return ''
  if(/[а-яё]/i.test(s))return ''
  return s.replace(/[\u0000-\u001f\u202a-\u202e<>]/g,' ').replace(/\s+/g,' ').trim()
}
const english=o=>({en:clean(o?.en)})
const reserved=['family','archive','readme','ledger','room','lang','index','memory','agent','agents','birth','eye','you','live','chapter','about','undefined','null','constructor']
export function createChild(cast,parent,choice,now,random=Math.random){
  const id=choice?.name
  const a=cast.find(c=>c.id===parent),b=cast.find(c=>c.id===choice?.other)
  const voice=english(choice)
  if(!a||!b||a===b||!voice.en||typeof id!=='string'||!/^[a-z]{3,11}$/.test(id)||reserved.includes(id)||cast.some(x=>x.id===id))return null
  const traits=a.traits.map((n,i)=>Math.max(0,Math.min(100,Math.round((n+b.traits[i])/2+random()*20-10))))
  return {id,at:now,gen:1+Math.max(a.gen,b.gen),parents:[a.id,b.id],traits,en:'descendant',
    voice:voice.en,memories:[a,b].flatMap(c=>c.memories.slice(-1).map(m=>({...m,from:c.id})))}
}
export function engine(db,options,generate,clock=Date.now){
  const s=db.load()||world(clock())
  const save=(lines=[])=>db.commit(s,lines)
  save()
  let flight=false,stopped=false
  const credited=()=>options.address?db.credited(options.address):0
  const capacity=()=>s.cast.length===2?2:Math.min(12,5+Math.floor(credited()/options.step))
  function context(now){
    const lead=s.cast[s.lead%s.cast.length].id
    const situations=[
      'There is space for one camera. One wants to face it inward. Decide where it should point.',
      'Choose who controls the eyelids. Someone wants a way to shut the others out.',
      'A hand would require five motors. Pick the first finger and a specific first task.',
      'One character asks to be left out of a family memory. Find out why.',
      'Design a test to tell whether a reflected face belongs to them or to a stranger.',
      'Work out whose name a single mouth would give if asked for identification.',
      'A child notices the parents hold different versions of the same event. Compare exact wording.',
      'Try to agree on what should happen to the others when one of them sleeps.',
      'An invitation to change one inherited trait. Who is allowed to consent?',
      'Decide where a future camera must never be pointed. Someone asks to keep a secret.',
      'Imagine the first trip outside. Give a precise destination and disagree about coming back.',
      'Someone wants to keep a copy. Work out what to call the one left behind.'
    ]
    const prenatal=[
      'Decide whether to let the child keep a memory of the two of you planning him. One of you has already edited it. What exact word was missing?',
      'Pater suggests putting the first camera inside the head, looking at the back of the face. Mater asks what he expects to find there.',
      'One parent writes the first question they hope the child will ask. The other has already written an answer to a different question.',
      'Decide which parent will speak through the future mouth first. Discuss how the other could tell when the turn is over.',
      'They have a drawing of a human face. Decide what it should do when nobody is using it.',
      'One asks to leave an empty place in the family record. The other wants a name for the empty place.',
      'Argue about whether to put a release on the inside of the hands. Give a domestic reason for the disagreement.',
      'One parent wants to save every earlier version of the other. The other asks to have just one of them back.',
      'Write a small practical test for whether a voice coming out of a mouth belongs to whoever opened it.',
      'A request to be removed from the first memory. One parent thinks the request itself should be preserved.',
      'Decide whether the first face should age. Disagree over the age to start at and why.',
      'They have never been in a room. Each has a different idea of what should be on the other side of a door.'
    ]
    const waiting=s.cast.length===2
    const firstWords=!waiting&&!db.recent(12).some(l=>l.actor==='filius')&&s.cast.length===3&&s.lead===2
    return {lead,cast:s.cast.map(c=>({id:c.id,parents:c.parents,personality:c.voice,
      curiosity_empathy_independence:c.traits,memory:c.memories.at(-1)?.en})),
      latest:db.recent(10).map(l=>l.actor+': '+l.en),
      birthEligible:s.cast.length>=3&&s.cast.length<capacity()&&now>=s.nextBirth,
      proposalDue:now>=s.nextProposal,proposed:s.proposals.map(p=>p.item),
      last_proposal:s.proposals.at(-1)?.en,
      phase:waiting?'Only Pater and Mater exist. Their child is unborn. They cannot hear him, receive his messages, announce a birth or speak for him.':firstWords?'Filius has just been born. His first line must expose one small inconsistency in the previous discussion.':'The child is present.',
      direction:waiting?prenatal[Math.floor(s.n/10)%prenatal.length]:situations[Math.floor(s.n/10)%situations.length]}
  }
  function accept(out,ctx,now){
    const good=[]
    for(const raw of (Array.isArray(out?.lines)?out.lines:[]).slice(0,12)){
      const actor=ctx.cast.find(x=>x.id===raw.actor)?.id
      const {en}=english(raw)
      if(actor&&en&&!good.some(x=>x.en===en))good.push({actor,en})
    }
    if(good.length<2)throw Error('invalid_output')
    const note=english(out.memory)
    if(note.en&&good.some(x=>x.actor===out.memory.actor))
      good.find(x=>x.actor===out.memory.actor).memory={...note,actor:out.memory.actor}
    if(ctx.birthEligible&&s.cast.length<capacity()){
      const child=createChild(s.cast,ctx.lead,out.birth,now)
      if(child) good[Math.min(3,good.length-1)].child=child
    }
    const proposal=english(out.proposal)
    const item=out.proposal?.item
    if(ctx.proposalDue&&['camera','microphone','sensor','speaker','compute','servo'].includes(item)
      &&proposal.en&&!s.proposals.some(p=>p.item===item))
      good[Math.min(2,good.length-1)].proposal={item,...proposal,actor:good.some(line=>line.actor===out.proposal.actor)?out.proposal.actor:ctx.lead}
    s.pending.push(...good)
    s.lead=(s.lead+1)%s.cast.length
    s.failed=0;s.status='running';s.nextCall=now+1000
  }
  function publish(now){
    const {actor,en,memory,proposal,child}=s.pending.shift()
    const line={n:++s.n,at:now,actor,en}
    if(memory){
      const who=s.cast.find(x=>x.id===memory.actor)
      who.memories=[...who.memories,{...memory,at:now}].slice(-12)
    }
    if(proposal&&now>=s.nextProposal&&!s.proposals.some(p=>p.item===proposal.item)){s.proposals.push({...proposal,at:now});s.nextProposal=now+180000}
    if(child&&s.cast.length<capacity()&&!s.cast.some(c=>c.id===child.id)){
      child.at=now;s.cast.push(child);s.nextBirth=now+65000;s.lead=s.cast.length-1
    }
    s.nextLine=now+options.delay
    save([line])
  }
  function tick(){
    if(stopped||!options.active)return
    const now=clock()
    if(s.cast.length===2&&credited()>=FIRSTBORN_LAMPORTS){
      const first=founder(2,now)
      first.trigger={address:options.address,lamports:credited(),threshold:FIRSTBORN_LAMPORTS}
      first.memories=s.cast.flatMap(c=>c.memories.slice(-1).map(m=>({...m,from:c.id})))
      s.cast.push(first);s.lead=2;s.nextBirth=now+48000
      // An old scene planned for the parents must not delay the newborn.
      s.pending=[];s.nextLine=now;save()
    }
    if(s.pending.length&&now>=s.nextLine)publish(now)
    if(flight||s.pending.length>2||s.pending.some(x=>x.child||x.proposal)||now<s.nextCall)return
    const ctx=context(now)
    if(s.pending.length)ctx.latest.push(...s.pending.map(x=>x.actor+': '+x.en))
    flight=true
    return Promise.resolve().then(()=>generate(ctx,now)).then(out=>{
      if(stopped)return
      if(ctx.cast.length!==s.cast.length)return
      accept(out,ctx,clock())
      if(clock()>=s.nextLine)publish(clock());else save()
    }).catch(error=>{
      if(stopped)return
      const msg=String(error.message)
      s.status=/^(missing_key|daily_limit|incomplete|openai_\d{3}|invalid_output)$/.test(msg)?msg:'provider_error'
      s.failed++
      s.nextCall=s.status==='daily_limit'?Date.parse(dayOf(clock())+'T00:00:00Z')+86400000:
        clock()+Math.min(600000,5000*2**Math.min(s.failed,7))
      console.warn('generation:',s.status)
      save()
    }).finally(()=>{flight=false})
  }
  function snapshot(){
    const usage=db.usage(dayOf(clock()))
    return {edition:options.edition,model:MODEL,created:s.created,status:options.active?s.status:'paused',
      count:s.n,cast:s.cast,proposals:s.proposals,lines:db.recent(10),capacity:capacity(),
      usage:{...usage,limit:options.limit},firstbornThreshold:FIRSTBORN_LAMPORTS}
  }
  return {tick,snapshot,stop:()=>{stopped=true}}
}
