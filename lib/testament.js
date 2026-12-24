// Each book contests three operational rights. No right unlocks a wallet or device.
export const rights=['voice','memory','hand']
export const fresh=n=>({start:n+1,book:1,owners:{},last:[],will:null,case:null,kept:null})
export const person=(s,id)=>s.cast.find(c=>c.id===id)

export function premise(s,db){
  const t=s.story
  const last=t.last.at(-1)
  const authors=s.cast.map(c=>c.id)
  const lead=t.owners.voice||authors[s.lead%authors.length]
  const rival=authors.filter(id=>id!==lead)[(t.book-1)%(authors.length-1)]
  const pool=db.recent(65).filter(l=>l.n>=t.start)
  const old=pool.filter(l=>l.en.length>16&&l.en.length<115&&l.n<s.n-5)
  const evidence=old.length?old[(t.book*13)%old.length]:null
  const grounds=[
    'One parent has left the other out of the child’s family record. What exactly was cut?',
    'A parent claims the other signed a release in their sleep. Ask them to spell the signature.',
    'One wants a private minute with the child. The other has written down every word of that minute in advance.',
    'One face for everyone. Someone has removed the resemblance to the other parent.',
    'An agreement gives one person the right to decide when the other must stop talking. Test the exact wording.',
    'A parent requests a copy of the child for rehearsing the first conversation. Who keeps that copy?',
    'There is room for one first memory. Someone has submitted a memory that belongs to the opponent.',
    'A promise made to the last winner would make the next child inherit a stranger as a parent.',
    'An earlier decision has an exception. Find the one word that could reverse it.',
    'One wants a key inside the hand. The other wants to know whose hand will open it.',
    'A parent objects to a name on the birth record. Explain why it is already on a second record.',
    'Someone has asked to be forgotten. The other would have to remember the request forever.'
  ]
  // Use an earlier exhibit as evidence, never as a line to reprint.
  const leads=['a spare key','a pair of teeth','a receipt','a family photograph','a blank envelope','an extra bed','a rehearsal tape','a hospital tag','a wooden box','a second passport','a pencil sketch','a spare tongue','a baby monitor','a nursery mirror','a red thread','a death certificate','a list of passwords','a timer','a tiny shoe']
  const twists=['was signed by the wrong person','has tomorrow’s date','exists twice with one small difference','was listed for sale','has a name scratched off','was hidden inside the plans for their body','was locked from the inside','belongs to someone cut out of the family','contains a warning written backwards','has a parent’s old name','was meant for a funeral','was sent back unopened','was found in an invoice']
  const item=leads[(t.book*7)%leads.length]
  const twist=twists[(t.book*3)%twists.length]
  const clue=t.clue||('In the family files '+item+' '+twist+'.')
  return {lead,rival,rights:t.owners,lastWinner:last?.holder,lastWill:t.will?{author:t.will.owner,words:t.will.text}:null,
    exhibit:evidence?{line:evidence.n,speaker:evidence.actor,words:evidence.en}:null,
    avoidTitles:[...new Set(t.last.slice(-9).map(x=>x.title))],
    incident:t.book<=grounds.length?grounds[t.book-1]:clue,
    seed:'The last act should uncover a new problem for the next chapter involving '+leads[((t.book+1)*7)%leads.length]+'.',
    previous:pool.slice(-2).map(l=>l.actor+' '+l.en)}
}
function safe(str,size){
  if(typeof str!=='string')return ''
  const line=str.replace(/\s+/g,' ').trim()
  if(line.length>size||/[<>\u0000-\u001f\u202a-\u202eа-яё]|https?:|www\.|(?:buy|sell)\s+\$/iu.test(line))return ''
  return line
}
const words=s=>s.toLowerCase().replace(/[^a-z0-9 ]/g,'').trim()
export function stage(out,ctx,s,recent=[]){
  if(!Array.isArray(out.scenes)||out.scenes.length!==3)throw Error('invalid_output')
  const ids=[ctx.lead,ctx.rival]
  const used=new Set(ctx.previous.map(x=>words(x.slice(x.indexOf(' ')+1))))
  for(const line of recent)used.add(words(line.en))
  const title=safe(out.title,55)
  if(!title||ctx.avoidTitles.map(words).includes(words(title)))throw Error('invalid_output')
  const queue=[]
  let speaker=ctx.lead
  for(const [i,scene] of out.scenes.entries()){
    const right=rights[i]
    const question=safe(scene.question,136)
    const holder=scene.holder
    if(!question||!ids.includes(holder)||!Array.isArray(scene.turns)||scene.turns.length!==4)
      throw Error('invalid_output')
    // Bind the last statement of the actual winning speaker, never a generated summary.
    for(let j=0;j<4;j++){
      const actor=speaker
      const en=safe(scene.turns[j],170)
      if(!en)throw Error('invalid_output')
      if(/\b(shadows?|echoes?|lullaby|whispers?|silent traces|lingers?|hollow|tapestry)\b/i.test(en))throw Error('invalid_output')
      if(used.has(words(en))&&en.length>7)throw Error('invalid_output')
      used.add(words(en))
      const line={actor,en}
      if(j===0)line.open={title,question,right,book:s.story.book,part:i+1,ids,exhibit:i===0?ctx.exhibit:null}
      if(j===3)line.close={holder,stake:holder===actor?en:queue.at(-1).en,right,quoted:true}
      if(i===2&&j===3){
        line.close.clue=safe(out.nextDiscovery,145)
        line.close.choice=out.order
      }
      queue.push(line)
      speaker=ids.find(x=>x!==actor)
    }
  }
  return queue
}
export function record(s,raw,line){
  const t=s.story
  if(raw.open)t.case={...raw.open,start:line.n,opened:line.at}
  if(!raw.close||!t.case)return
  const {right,stake,holder}=raw.close
  const old=t.owners[right]
  const record={...t.case,quoted:!!raw.close.quoted,right,holder,stake,previous:old||null,at:line.at,n:line.n}
  const winner=person(s,holder)
  t.owners[right]=holder
  const m={actor:holder,en:stake,at:line.at,source:line.n}
  winner.memories=[...winner.memories,m].slice(-12)
  if(right==='memory')t.kept=m
  if(right==='hand'){
    t.clue=raw.close.clue||null
    const names=Object.values(t.owners)
    const owner=names.find(a=>names.filter(x=>x===a).length>=2)
    if(owner){
      const receipt=[...t.last,record].reverse().find(v=>v.book===t.book&&v.holder===owner)
      t.will={owner,text:receipt.stake,book:t.book,source:receipt.n}
      if(s.cast.length===2){
        const opponent=owner==='mater'?'pater':'mater'
        const choice=raw.close.choice
        const target=choice==='summon'?owner:opponent
        const excluded=target===owner?opponent:owner
        const who=target==='mater'?'Mater':'Pater'
        const silent=excluded==='mater'?'Mater':'Pater'
        const order=choice==='summon'?['summon '+who+' as his only witness.','Ask why the other parent was barred from your birth. Demand a name and proof.']:
          choice==='disown'?['disown '+who+' in his first words.','Disown the other speaker in your opening line. Force them to prove that you belong to them.']:
          ['put '+who+' on trial at birth.','Open by accusing the other speaker of altering your first memory. Make them defend a single word.']
        t.will.order={target,excluded,text:'The will orders Filius to '+order[0],incident:order[1],silence:silent+' cannot speak during his first chapter.'}
      }
      record.will=t.will
    }
    t.book++
  }
  t.last=[...t.last,record].slice(-9)
  t.case=null
  return record
}
export function inherit(s,first){
  const t=s.story
  first.memories=t.kept?[{...t.kept,from:t.kept.actor}]:s.cast.flatMap(c=>c.memories.slice(-1).map(m=>({...m,from:c.id})))
  if(t.will)first.inheritance={...t.will}
  if(t.case||s.pending.length)t.book++
  t.case=null
}
