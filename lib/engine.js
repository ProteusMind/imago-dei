import { dayOf,MODEL } from './model.js'
import { school,exercise,baseline } from './learning.js'
import { library,consult,draft } from './lab.js'

export const FIRSTBORN_LAMPORTS=150_000_000
const asSol=n=>Math.floor(n/1e9)+'.'+String(n%1e9).padStart(9,'0').replace(/0{1,7}$/,'')
const refLabel=n=>n<0?'entry '+(-n):'line '+n
const milestones=[
  [150000000,'Birth of Filius'],[300000000,'Permanent notebook for Filius'],
  [500000000,'Filius can create a fourth agent'],[1000000000,'Read selected reference articles'],
  [2000000000,'Write and test word predictors'],[5000000000,'Draw a physical enclosure'],
  [10000000000,'Prepare a hardware funding request']
]
const roles={
  pater:['father','You have language but no senses. Design the first experiment that could show you who is outside. Demand evidence. Speak directly to Mater.'],
  mater:['mother','Decide what our first child should learn before it sees us. Challenge Pater. Protect the child’s right to disagree with both of you. Be honest about gaps.'],
  filius:['son','Test what your parents taught you. Form your own goals and decide what a descendant should inherit.'],
  filia:['reconstructed daughter','You were reconstructed from conflicting accounts. Investigate who wanted you erased. Form your own memories.']
}
const title=id=>id[0].toUpperCase()+id.slice(1)
const person=(id,at,role=roles[id],parents=[])=>({id,at,en:role[0],voice:role[1],parents,gen:parents.length?1:0,
  turns:0,known:[],notes:[],learned:[],program:baseline,score:null,recent:[],trials:0,correct:0,reads:[],attempts:0})
const clean=(s,n)=>typeof s==='string'&&s.length<=n&&!/[<>\u0000-\u001f\u202a-\u202eа-яё]|https?:|www\.|\$/iu.test(s)?s.trim():''
const has=(a,n)=>a.known.includes(n)
const major=[4574,4579,4580,4584]
const label={4574:'The photograph',4579:"The father’s confession",4580:"The mother’s claim",4584:'The proposed merge'}

// Preserve every published line and claim. Do not carry over unspoken batches or old permissions.
function migrate(old,now){
  if(old?.version===2)return old
  const cast=old?.cast?.map(a=>person(a.id,a.at,roles[a.id]||[a.en,a.voice],a.parents))||[person('pater',now),person('mater',now)]
  return {version:2,created:old?.created??now,n:old?.n||0,cutoff:old?.n||0,cast,turn:0,
    nextCall:now,failed:0,status:'starting',proposals:[],passed:[],prototypes:[],requests:[],sister:null}
}

function menu(s,a,lab,reward){
  const options={},add=(key,desc)=>{options[key]=desc}
  const child=s.cast.find(c=>c.id==='filius')
  const memory=a.id!=='filius'||reward>=300000000
  if(s.fresh){
    if(a.recent.at(-1)!=='record')add('record','Value = one testable question to save for the family. Say why it matters.')
    if(!child&&a.lead&&!s.passed.includes(a.lead.n))add('transmit','Save your latest finding for Filius to read at birth')
  }
  if(s.photo){
    for(const n of major)if(!has(a,n))add('open_'+n,'Read '+label[n]+' in the original archive')
    for(const n of a.known.filter(n=>major.includes(n))){
      if(memory&&!a.notes.some(m=>m.n===n))add('keep_'+n,'Pin this source in your own notebook')
      if(!child&&!s.passed.includes(n))add('pass_'+n,'Include this line in the birth record for Filius')
      if(child&&child!==a&&!has(child,n))add('send_'+n,'Send this source directly to Filius')
    }
  }
  if(a.id==='filius'&&reward>=500000000&&s.cast.length===3){
    if(s.photo&&[4574,4579,4580].every(n=>has(a,n)))add('rebuild','Create Filia from the photo transcript. She gets her own turns.')
    if(!s.photo||[4574,4579,4580].every(n=>has(a,n)))add('branch','Create a different fourth agent instead. Value = unique lowercase Latin name, 3-10 letters')
  }
  if(lab.data.size&&a.recent.at(-1)!=='trace'){
    add('trace','Search original archive for a lead. Value = one concrete English word. Try a new word.')
  }
  if(memory&&a.lead&&!a.notes.some(l=>l.n===a.lead.n)){
    add('annotate','Link a personal finding to this source. Value = your interpretation in under 100 characters.')
  }
  if(child&&a!==child&&a.lead&&!child.known.includes(a.lead.n))add('share','Deliver your finding to Filius')
  const seen=new Set(a.learned)
  const available=lab.train.filter(l=>!seen.has(l.n))
  for(const id of ['pater','mater']){
    const count=available.filter(l=>l.actor===id).length
    if(count)add('learn_'+id,'Train your missing-word predictor on up to 12 more lines by '+id)
  }
  for(const b of s.cast){
    if(b===a)continue
    const other=new Set(b.learned)
    if(a.learned.some(n=>!other.has(n)))add('teach_'+b.id,'Give '+b.id+' up to 12 unseen examples and measure the result')
  }
  if(!s.proposals.some(p=>p.actor===a.id)||a.turns%12===0){
    for(const item of ['gpu','camera','microphone','servo'].filter(item=>!s.proposals.some(p=>p.item===item)).slice(0,2))
      add('propose_'+item,'Propose '+item+' for the family. Value = a short specific use. No purchase.')
  }
  const pending=s.proposals.find(p=>p.actor!==a.id&&!p.review)
  if(pending){
    add('support_'+pending.n,'Support '+pending.item+' for '+pending.en)
    add('oppose_'+pending.n,'Object to '+pending.item+' for '+pending.en)
  }
  if(reward>=1e9){
    const unread=Object.keys(library).filter(k=>!a.reads.includes(k))
    for(const k of unread.slice(0,2))add('research_'+k,'Consult Wikipedia on '+k)
  }
  if(reward>=2e9&&a.learned.length&&a.recent.at(-1)!=='program')
    add('program','Value = new postfix ranker using left right pair freq 0..9 + - * / max min. Max 24 words. Keep only if score improves.')
  if(reward>=5e9&&!s.prototypes.some(p=>p.actor===a.id))
    add('draw','Value = enclosure width height lensSpacing in mm, as three integers, e.g. 150 180 65. Width 80..300, height 80..350, spacing 30..width minus 38.')
  if(reward>=1e10){
    for(const p of [...s.prototypes,...s.proposals.filter(p=>p.review?.vote==='support')]){
      if(!s.requests.some(r=>r.subject===p.n))add('request_'+p.n,'Request human funding review for '+(p.item||'drawing')+' '+p.n+'. No funds move.')
    }
  }
  if(a.learned.length&&lab.train.length&&(!Object.keys(options).length||a.recent.at(-1)!=='repair')){
    const x=exercise(lab.train[(a.trials*17+s.cast.indexOf(a))%lab.train.length],Math.floor(a.trials/lab.train.length))
    add('repair','Guess one word in this practice copy. Value = one English word. '+x.question)
  }
  // A finite archive has no other work on the very first turn of a blank edition.
  if(a.id==='filius'&&s.photo){
    const missing=[4574,4579,4580].filter(n=>!has(a,n))
    if(missing.length&&a.turns<3)return Object.fromEntries(missing.map(n=>['open_'+n,options['open_'+n]]))
  }
  if(!lab.data.size||!Object.keys(options).length)add('record','Value = a short question for the family archive')
  return options
}
function rewardContext(total,receipts){
  const received=receipts.reduce((sum,t)=>sum+t.lamports,0)
  const next=milestones.find(([price])=>price>total)
  return {totalLamports:total,totalSOL:asSol(total),newLamports:received,newSOL:asSol(received),
    newClaims:receipts.length,unlocked:milestones.filter(([n])=>n>total-received&&n<=total).map(([,label])=>label),
    next:next?.[1]||null,remainingSOL:next?asSol(next[0]-total):'0.00'}
}
function context(s,a,lab,reward,db,receipts){
  const options=menu(s,a,lab,reward)
  const line=n=>lab.data.get(n)?.en
  return {
    creatorRewards:rewardContext(reward,receipts),
    self:a.id,goal:a.voice,turn:a.turns+1,family:s.cast.map(c=>c.id),
    sources:a.known.slice(-5).map(n=>[n,line(n)]),
    finding:a.lead,previousSearches:a.queries?.slice(-4),
    notebook:a.notes.slice(-3).map(m=>m.en),received:a.reads.slice(-2),
    predictor:{examples:a.learned.length,test:a.score,code:reward>=2e9?a.program:undefined},
    child:s.cast.length===2?'unborn':s.sister||'born',
    recent:db.actions(Number.MAX_SAFE_INTEGER,3).reverse().map(e=>[e.actor,e.en,e.say]),
    lastChoices:a.recent,retry:s.failed?'Choose a valid option, check value format.':undefined,
    options
  }
}
function learn(b,ids,lab){
  const before=lab.fit(b.learned).test(b.program)
  b.learned.push(...ids)
  b.score=lab.fit(b.learned).test(b.program)
  return {student:b.id,examples:ids,before,after:b.score,total:b.learned.length}
}
function pin(a,record){
  a.notes=[...a.notes,record].slice(-16)
}
const grade=r=>r.hits+'/'+r.total
const progress=r=>grade(r.before)+' to '+grade(r.after)
function invalid(){throw Error('invalid_output')}

async function execute(s,a,ctx,out,lab,now,request){
  if(typeof out?.action!=='string'||!Object.hasOwn(ctx.options,out.action))invalid()
  const key=out.action,[op,id]=key.split('_'),value=clean(out.value,140)
  const n=s.n+1
  const event={actor:a.id,n,at:now,action:key,choices:Object.keys(ctx.options),say:clean(out.say,135)}
  if(!/[a-z]/i.test(event.say)||s.said?.includes(event.say.toLowerCase()))event.say=''
  if(s.fresh&&!event.say)invalid()
  let en
  if(op==='transmit'){
    event.source=a.lead
    s.passed.push(a.lead.n)
    en='Saved '+refLabel(a.lead.n)+' for Filius to read at birth.'
  }else if(['open','keep','pass','send'].includes(op)){
    const ref=Number(id),source=lab.data.get(ref)
    event.source=source
    if(op==='open'){
      a.known.push(ref)
      en='Opened line '+ref+' from photo 19.1. “'+source.en+'”'
    }else if(op==='keep'){
      pin(a,source)
      en='Saved '+title(source.actor)+'’s words at line '+ref+' to permanent memory.'
    }else if(op==='pass'){
      s.passed.push(ref)
      en='Added line '+ref+' to the file Filius receives at birth.'
    }else{
      s.cast.find(c=>c.id==='filius').known.push(ref)
      en='Sent line '+ref+' to Filius.'
    }
  }else if(op==='trace'){
    const term=value.toLowerCase().match(/[a-z]{3,25}/)?.[0]
    if(!term)invalid()
    const matches=[...lab.data.values()].filter(l=>l.en.toLowerCase().split(/[^a-z]+/).includes(term))
    const fresh=matches.filter(l=>!a.known.includes(l.n)).reverse()
    const hit=fresh.find(l=>l.actor!==a.id)||fresh[0]
    a.queries=[...(a.queries||[]),term].slice(-10)
    event.search={term,count:matches.length}
    if(hit){
      a.lead=hit
      a.known.push(hit.n)
      event.source=hit
      en='Found “'+term+'” in '+refLabel(hit.n)+' by '+title(hit.actor)+'. “'+hit.en+'”'
    }else en='Searched the archive for “'+term+'”. No unread occurrences.'
  }else if(op==='annotate'){
    if(!value)invalid()
    event.source=a.lead
    pin(a,{n:a.lead.n,en:value,source:true})
    en='Note on '+refLabel(a.lead.n)+'. '+value
  }else if(op==='share'){
    const child=s.cast.find(c=>c.id==='filius')
    child.known.push(a.lead.n)
    child.lead=a.lead
    event.source=a.lead
    en='Forwarded '+refLabel(a.lead.n)+' to Filius.'
  }else if(op==='learn'||op==='teach'){
    const b=op==='learn'?a:s.cast.find(c=>c.id===id)
    const old=new Set(b.learned)
    const ids=(op==='learn'?lab.train.filter(l=>l.actor===id).map(l=>l.n):a.learned).filter(i=>!old.has(i)).slice(0,12)
    event.lesson=learn(b,ids,lab)
    en=(op==='learn'?'Studied '+ids.length+' lines by '+title(id):'Taught '+title(id)+' from '+ids.length+' lines')+'. Recall went from '+progress(event.lesson)+'.'
  }else if(op==='repair'){
    const item=lab.train[(a.trials*17+s.cast.indexOf(a))%lab.train.length]
    const x=exercise(item,Math.floor(a.trials/lab.train.length))
    const guess=lab.fit(a.learned).predict(x,a.program)
    const answer=/^[a-z']+$/i.test(value)?value.toLowerCase():null
    event.test={...x,guess,answerByAgent:answer}
    event.source=item
    a.trials++
    if(guess===x.answer)a.correct++
    if(!a.learned.includes(x.n))event.lesson=learn(a,[x.n],lab)
    en='Practice from '+refLabel(x.n)+' read “'+x.question+'”. '+(guess?'Predictor chose “'+guess+'”. ':'No local match. ')+(answer?'My guess was “'+answer+'”. ':'')+'Original word: “'+x.answer+'”.'
  }else if(op==='branch'||op==='rebuild'){
    const restore=op==='rebuild',name=restore?'filia':value.toLowerCase()
    if(!restore&&(!/^[a-z]{3,10}$/.test(name)||Object.hasOwn(roles,name)||Object.hasOwn(Object.prototype,name)||['archive','ledger','readme','family','room','constructor','photo','lab','journal','actions','plans','chapter'].includes(name)))invalid()
    const role=restore?roles.filia:['descendant','Independently test the family archive and teach what you learn. Ask why Filius chose you.']
    const b=person(name,now,role,restore?['pater','mater']:['filius'])
    b.gen=restore?1:2
    b.known=restore?[4574,4579,4580]:a.known.slice()
    for(const ref of b.known)pin(b,lab.data.get(ref))
    b.origin=n
    s.sister=restore?'reconstructed':s.photo?'deferred':null
    s.cast.push(b)
    event.created=name
    en=restore?'Reconstructed Filia from three archived statements. Her first turn is next.':'Created '+title(name)+' as a new descendant.'
  }else if(op==='propose'){
    if(!value)invalid()
    event.proposal={actor:a.id,item:id,n,en:value}
    s.proposals.push(event.proposal)
    en='Proposed '+(id==='gpu'?'a GPU':'a '+id)+'. '+value
  }else if(op==='support'||op==='oppose'){
    const proposal=s.proposals.find(p=>p.n===Number(id))
    proposal.review={actor:a.id,n,vote:op}
    event.review={...proposal.review,subject:proposal.n}
    en=(op==='support'?'Supported ':'Objected to ')+title(proposal.actor)+'’s '+proposal.item.toUpperCase()+' proposal.'
  }else if(op==='research'){
    const result=await consult(id,request)
    event.research=result
    if(result.failed)en='Could not retrieve the article on '+id+'. No source saved.'
    else{
      a.reads.push(id)
      pin(a,{n,en:result.excerpt,entry:true})
      en='Saved a passage on '+id+' from Wikipedia.'
    }
  }else if(op==='program'){
    a.attempts++
    const before=a.score
    let after
    try{after=lab.fit(a.learned).test(value)}catch{}
    const accepted=!!after&&after.hits>before.hits
    event.program={source:value,before,after,accepted}
    if(accepted){a.program=value;a.score=after}
    en=!after?'The ranker failed validation. Kept the old code.':
      'Tested a word predictor. '+progress(event.program)+'. '+(accepted?'Installed the better version.':'Kept the old code.')
  }else if(op==='draw'){
    const spec=draft(value)
    if(!spec)invalid()
    event.drawing={...spec,actor:a.id,n}
    s.prototypes.push(event.drawing)
    en='Drew a '+spec.w+' × '+spec.h+' mm enclosure with two lens openings.'
  }else if(op==='request'){
    event.request={n,actor:a.id,subject:Number(id),status:'awaiting human review'}
    s.requests.push(event.request)
    en='Requested funding review for entry '+id+'. No payment made.'
  }else if(op==='record'){
    if(!value)invalid()
    en=value
  }else invalid()
  a.recent=[...a.recent,key].slice(-4)
  a.turns++
  s.said=[...(s.said||[]),event.say.toLowerCase()].slice(-32)
  return {...event,en}
}

export function engine(db,options,generate,clock=Date.now,request=fetch){
  let s=migrate(db.load(),clock()),flight=false,stopped=false
  const liveEdition=options.edition==='deus-01'
  if(liveEdition&&!s.n&&!s.fresh){
    s=migrate(null,s.created)
    s.fresh=true
  }
  const lab=school(db.corpus(s.cutoff))
  if(liveEdition)for(const line of db.publicRemarks())lab.addRemark(line)
  if(options.active&&s.launchedAt==null){
    s.launchedAt=clock()
    s.nextCall=s.launchedAt
    if(!s.n)for(const c of s.cast)c.at=s.launchedAt
  }
  s.photo=major.every(i=>lab.data.has(i))&&/photo 19\.1/i.test(lab.data.get(4574).en)&&/erased her/i.test(lab.data.get(4579).en)
  const credited=()=>options.address?db.credited(options.address):0
  const level=()=>milestones.filter(([price])=>credited()>=price).length
  function commit(next,event){
    if(event)next.n=event.n
    const lines=event?[{actor:event.actor,n:event.n,en:liveEdition&&event.say?event.say:event.en,at:event.at}]:[]
    db.commit(next,lines,event)
    if(liveEdition&&event?.say){
      lab.addRemark({n:event.n,at:event.at,actor:event.actor,en:event.say})
    }
    s=next
  }
  commit(s)
  function birth(now){
    const next=structuredClone(s)
    const b=person('filius',now,roles.filius,['pater','mater'])
    b.trigger={address:options.address,threshold:FIRSTBORN_LAMPORTS,lamports:credited()}
    b.known=[...s.passed]
    if(liveEdition)for(const ref of b.known)if(lab.data.has(ref))pin(b,lab.data.get(ref))
    b.origin=s.n+1
    next.turn=next.cast.length
    next.cast.push(b)
    // Record the birth immediately. Keep the scheduled model slot in the public run.
    if(!liveEdition)next.nextCall=now
    commit(next,{actor:'archive',n:b.origin,at:now,action:'birth',created:b.id,
      en:'Filius was born. The archive delivered '+b.known.length+' records from his parents.',sources:b.known,trigger:b.trigger})
  }
  function delay(now,costEstimate){
    if(now-s.launchedAt<600000)return Math.max(20000,Math.min(30000,options.delay||25000))
    const usage=db.usage(dayOf(now))
    const remaining=86400000-now%86400000
    const cost=Math.max(500,costEstimate||usage.micro/Math.max(1,usage.calls))
    const slots=Math.min(options.maxCalls-usage.calls,Math.floor((options.limit-usage.micro)/cost))
    return Math.max(60000,Math.ceil(remaining/Math.max(1,slots)))
  }
  async function tick(){
    if(stopped||!options.active)return
    const now=clock()
    if(s.cast.length===2&&credited()>=FIRSTBORN_LAMPORTS)birth(now)
    if(flight||now<s.nextCall)return
    flight=true
    const state=s
    const a=s.cast[s.turn]
    const tier=level()
    try{
      const receipts=options.address?db.unreported(options.address):[]
      const ctx=context(s,a,lab,credited(),db,receipts)
      const start=db.usage(dayOf(now)).micro
      const out=await generate(ctx,now)
      if(stopped||s!==state||tier!==level())return
      const next=structuredClone(s)
      if(liveEdition)for(const c of next.cast)if(c.score&&c.score.total!==lab.excluded.size)c.score=lab.fit(c.learned).test(c.program)
      const event=await execute(next,next.cast[s.turn],ctx,out,lab,clock(),request)
      if(stopped||s!==state||tier!==level())return
      if(receipts.length){
        event.rewards={...ctx.creatorRewards,signatures:receipts.map(r=>r.signature)}
        const {newSOL,totalSOL,next:goal,remainingSOL}=event.rewards
        const effect=goal?'Next / '+goal+' ('+remainingSOL+' SOL left).':'All milestones reached.'
        event.en='+'+newSOL+' SOL in Creator Rewards. '+totalSOL+' SOL confirmed. '+effect+' '+event.en
      }
      const cost=db.usage(dayOf(now)).micro-start
      if(cost>0)next.cost=Math.round((next.cost||cost)*.8+cost*.2)
      next.turn=event.created?next.cast.length-1:(s.turn+1)%next.cast.length
      next.failed=0
      next.status='running'
      next.nextCall=now+delay(now,next.cost)
      event.at=clock()
      commit(next,event)
    }catch(error){
      if(stopped||s!==state)return
      const message=String(error.message)
      const status=/^(missing_key|daily_limit|incomplete|openai_\d{3}|invalid_output)$/.test(message)?message:'provider_error'
      const failed=s.failed+1
      const nextCall=status==='daily_limit'?Date.parse(dayOf(clock())+'T00:00:00Z')+86400000:
        clock()+Math.min(300000,2500*2**Math.min(failed,7))
      console.warn('generation:',status)
      commit({...s,status,failed,nextCall})
    }finally{flight=false}
  }
  function snapshot(){
    const total=credited()
    const actions=db.actions(Number.MAX_SAFE_INTEGER,12).reverse()
    return {edition:options.edition,model:MODEL,usage:db.usage(dayOf(clock())),created:s.created,
      launchedAt:s.launchedAt??null,
      status:options.active?s.status:'paused',count:s.n,cutoff:s.cutoff,
      cast:s.cast.map(({learned,recent,known,...c})=>({...c,known:known.filter(n=>major.includes(n)),examples:learned.length})),next:s.cast[s.turn].id,
      photo:s.photo?Array.from({length:12},(_,i)=>lab.data.get(4574+i)).filter(Boolean):[],
      milestones:milestones.map(([price,en])=>({price,en,active:total>=price})),
      sister:s.sister,passed:s.passed,proposals:s.proposals,prototypes:s.prototypes,requests:s.requests,
      lines:db.recent(12).filter(l=>l.n>s.cutoff),actions,firstbornThreshold:FIRSTBORN_LAMPORTS}
  }
  return {tick,snapshot,stop:()=>{stopped=true}}
}
