import { premise, stage, record, inherit, fresh } from './testament.js'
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
const reserved=['family','archive','readme','ledger','room','lang','index','memory','agent','agents','birth','eye','you','live','chapter','about','undefined','null','constructor','decisions','decision','ruling']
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
  // Begin a new book on migration, retaining every existing line and receipt.
  if(!s.story){s.story=fresh(s.n);s.pending=[]}
  if(s.status==='invalid_output')s.nextCall=clock()
  const save=(lines=[],event=null)=>db.commit(s,lines,event)
  save()
  let flight=false,stopped=false
  const credited=()=>options.address?db.credited(options.address):0
  const capacity=()=>s.cast.length===2?2:Math.min(12,5+Math.floor(credited()/options.step))
  function context(now){
    const brief=premise(s,db)
    if(s.failed&&s.status==='invalid_output'){
      // A retry needs a different brief. Remove all quotable material that can prime a repeat.
      const leadIns=['an identical second photograph with a different child','a hidden invoice for a replacement father','a packing list with an extra set of eyes','a birth notice with the wrong date','a family tree with a name carefully cut out']
      brief.incident='Start fresh. In file '+s.story.book+'.'+s.failed+' the family found '+leadIns[(s.story.book+s.failed)%leadIns.length]+'. Work out who hid it and why. Give the reader evidence in the opening words.'
      brief.previous=[]
      brief.exhibit=null
      brief.lastWill=s.story.will?.order?.text
      brief.retry='Rejected a repeat. Write entirely new dialogue in simple English with new props and a new title.'
    }
    const waiting=s.cast.length===2
    const firstWords=!waiting&&s.cast.length===3&&!s.story.spoke
    if(firstWords){
      const order=s.story.will?.order
      brief.lead='filius'
      brief.rival=order?.target||s.story.owners.memory||'mater'
      brief.incident=order?.incident||'Filius demands the original record behind his inherited memory. One parent altered a single word.'
      brief.exhibit=null
    }
    return {...brief,cast:s.cast.map(c=>({id:c.id,personality:c.voice,memory:s.failed||c.memories.at(-1)?.source?undefined:c.memories.at(-1)?.en})),
      inherited:firstWords?s.cast[2].memories.at(-1)?.en:undefined,
      birthEligible:!waiting&&s.cast.length<capacity()&&now>=s.nextBirth,
      proposalDue:s.proposals.length<6&&now>=s.nextProposal,proposed:s.proposals.map(p=>p.item),
      phase:waiting?'Only Pater and Mater exist. Filius is unborn. No messages from him.':
        firstWords?'Filius has just been born. Follow incident.':'Filius is present.'}
  }
  function accept(out,ctx,now){
    const good=stage(out,ctx,s,db.recent(96))
    if(ctx.birthEligible&&s.cast.length<capacity()){
      const child=createChild(s.cast,ctx.rights.hand||ctx.lead,out.birth,now)
      if(child)good[3].child=child
    }
    const proposal=english(out.proposal)
    const item=out.proposal?.item
    if(ctx.proposalDue&&['camera','microphone','sensor','speaker','compute','servo'].includes(item)
      &&proposal.en&&!s.proposals.some(p=>p.item===item))
      good[2].proposal={item,...proposal,actor:good.some(line=>line.actor===out.proposal.actor)?out.proposal.actor:ctx.lead}
    s.pending.push(...good)
    s.lead=(s.lead+1)%s.cast.length
    s.failed=0;s.status='running';s.nextCall=now+1000
  }
  function publish(now){
    const raw=s.pending.shift()
    const {actor,en,proposal,child}=raw
    const line={n:++s.n,at:now,actor,en}
    if(actor==='filius')s.story.spoke=true
    const event=record(s,raw,line)
    if(proposal&&now>=s.nextProposal&&!s.proposals.some(p=>p.item===proposal.item)){s.proposals.push({...proposal,at:now});s.nextProposal=now+180000}
    if(child&&s.cast.length<capacity()&&!s.cast.some(c=>c.id===child.id)){
      child.at=now;s.cast.push(child);s.nextBirth=now+65000;s.lead=s.cast.length-1
    }
    s.nextLine=now+options.delay
    save([line],event)
  }
  function tick(){
    if(stopped||!options.active)return
    const now=clock()
    if(s.cast.length===2&&credited()>=FIRSTBORN_LAMPORTS){
      const first=founder(2,now)
      first.trigger={address:options.address,lamports:credited(),threshold:FIRSTBORN_LAMPORTS}
      inherit(s,first)
      s.cast.push(first);s.lead=2;s.nextBirth=now+48000
      // An old scene planned for the parents must not delay the newborn.
      s.pending=[];s.nextLine=now;save()
    }
    if(s.pending.length&&now>=s.nextLine)publish(now)
    if(flight||s.pending.length||now<s.nextCall)return
    const ctx=context(now)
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
        clock()+(s.status==='invalid_output'&&s.failed<3?2000:Math.min(600000,5000*2**Math.min(s.failed,7)))
      console.warn('generation:',s.status)
      save()
    }).finally(()=>{flight=false})
  }
  function snapshot(){
    const usage=db.usage(dayOf(clock()))
    return {edition:options.edition,model:MODEL,created:s.created,status:options.active?s.status:'paused',
      count:s.n,cast:s.cast,proposals:s.proposals,lines:db.recent(12).filter(l=>l.n>=s.story.start),capacity:capacity(),
      story:{...s.story,last:s.story.last.slice(-5)},
      usage:{...usage,limit:options.limit},firstbornThreshold:FIRSTBORN_LAMPORTS}
  }
  return {tick,snapshot,stop:()=>{stopped=true}}
}
