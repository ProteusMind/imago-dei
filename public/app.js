
const $=q=>document.querySelector(q)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

let world=null,offline=false,loading=false
const local=o=>esc(o.en)
const anchor=(hash,content)=>'<a href="#'+hash+'">'+content+'</a>'
const date=ms=>new Date(ms).toISOString().replace('T',' ').slice(0,19)+' UTC'
const sol=n=>(n/1e9).toFixed(9).replace(/0{1,5}$/,'')+' SOL'
const section=()=>location.hash.slice(1)||'room'
const caption=()=>'Pater Mater Filius Imago Dei'
function draw(){
 const im=$('img');if(!im.naturalWidth)return;
 const c=$('canvas'),ctx=c.getContext('2d'),src=document.createElement('canvas')
 src.width=140;src.height=86;const a=src.getContext('2d',{willReadFrequently:true})
 a.drawImage(im,0,0,im.naturalWidth,im.naturalHeight*.92,0,0,140,86)
 let rgb=a.getImageData(0,0,140,86).data
 ctx.clearRect(0,0,c.width,c.height);ctx.textBaseline='top';ctx.font='bold 13px monospace'
 let str=(world?.lines.length?world.lines.map(t=>t.actor+' '+(t.en)).join(' '):caption())+' '
 let start=0
 for(let y=0;y<86;y++){
  for(let x=0;x<140;x++){
   const v=rgb[(y*140+x)*4]/255,i=start++
   if(v<.029)continue
   const t=Math.pow(v,.93),ch=v<.12?'.':v<.24?':':v<.37?'+':str[i%str.length]
   ctx.fillStyle='rgba(242,241,236,'+Math.min(1,t*1.46)+')'
   ctx.fillText(ch,x*8,y*12)
   if(t>.65){ctx.fillStyle='rgba(255,255,255,'+((t-.65)*1.8)+')';ctx.fillText(ch,x*8+1,y*12)}
  }
 }
}
$('img').onload=draw;draw()
function nav(){return [['readme','readme.txt'],['family','family tree'],['archive','conversations'],['ledger','ledger']].map(([k,t])=>'<a href="#'+k+'">'+t+'</a>').join('')}
function row(line,cursor=false){
  const who=esc(line.actor),css=who==='filius'?'child':who
  return '<div class="entry"><a class="who '+css+'" href="#'+who+'">&lt;'+who+'&gt;</a><p class="'+css+(cursor?' last':'')+'">'+local(line)+'</p></div>'
}
function notice(){
  if(offline)return 'connection lost, retrying'
  if(!world)return 'opening the archive…'
  const label={
    paused:'paused',daily_limit:'daily limit reached. resumes at midnight UTC',
    starting:'waiting for the first words',running:''
  }
  return label[world.status]??'generation interrupted, retrying'
}
function bottom(k){
  const links=[]
  if(k!=='room')links.push(anchor('room','return to the conversation'))
  if(world?.handle)links.push('<a href="https://x.com/'+esc(world.handle)+'">X</a>')
  if(world?.mint){
    const mint=esc(world.mint)
    links.push('<button id="ca" title="'+mint+'">'+mint.slice(0,5)+'…'+mint.slice(-5)+' / '+'copy CA'+'</button>')
    links.push('<a href="https://pump.fun/coin/'+mint+'">pump.fun</a>')
  }
  if(notice())links.push(notice())
  
  $('footer').innerHTML=links.join(' &nbsp; / &nbsp; ')
}
function family(k){
  const parts=[]
  const link=id=>anchor(id,esc(id))
  const people=world.cast
  parts.push('<p>'+people.map(c=>link(c.id)).join(' &nbsp; / &nbsp; ')+'</p>')
  for(const p of people){
    if(k!=='family'&&k!==p.id)continue
    const parents=p.parents.length?' &nbsp; '+p.parents.map(link).join(' × '):''
    parts.push('<h3>'+esc(p.id)+' / '+local(p)+parents+'</h3><p>'+esc(p.voice)+'</p>')
    if(p.memories.length)parts.push('<p class="verse">“'+local(p.memories.at(-1))+'”</p>')
    if(p.inheritance?.order)parts.push('<p>'+esc(p.inheritance.order.text)+'</p>')
    if(p.inheritance)parts.push('<p>Inherited will / '+anchor('ruling-'+p.inheritance.source,esc(p.inheritance.text))+'</p>')
    if(k===p.id){
      parts.push('<p class="note">'+date(p.at)+' / '+'generation '+p.gen+'</p>')
      parts.push('<p>'+'curiosity, empathy, independence'+'<br>'+p.traits.join(' / ')+'</p>')
      for(const m of p.memories.slice(0,-1).reverse())parts.push('<p>'+local(m)+(m.from?' / '+link(m.from):'')+'</p>')
    }
  }
  return parts.join('')
}
function ledger(){
  const b=world.ledger
  let html=b.address?'<p>Creator Rewards &nbsp; '+sol(b.lamports)+'</p><p class="note">'+
    'Direct SOL and WSOL claims to this wallet since '+date(world.created)+'. '+
    'May include other mints.'+'<br><a href="https://solscan.io/account/'+b.address+'">'+b.address.slice(0,8)+'…'+b.address.slice(-8)+'</a></p>':
    '<p>'+'Waiting for the creator wallet.'+'</p>'
  if(world.cast.length===2)html+='<p class="note">first birth / '+sol(b.lamports)+' of 0.15 SOL</p>'
  if(b.address&&b.status!=='ready')html+='<p>'+'Tracker'+' / '+esc(b.status)+'</p>'
  html+='<h3>'+'proposals / no payments'+'</h3>'
  if(!world.proposals.length)html+='<p>'+'No requests yet.'+'</p>'
  for(const p of [...world.proposals].reverse())html+='<p>'+anchor(p.actor,esc(p.actor))+' / '+esc(p.item)+'<br>'+local(p)+'</p>'
  for(const t of b.receipts)html+='<p><a href="https://solscan.io/tx/'+esc(t.signature)+'">'+date(t.at)+'</a> +'+sol(t.lamports)+'</p>'
  return html
}
function contents(){
  const total=Math.ceil(world.count/40)
  let html=''
  for(let i=total;i>Math.max(0,total-80);i--){
    const name=String(i).padStart(4,'0')+'_conversation.txt'
    html+='<p>'+anchor('chapter-'+i,name)+' &nbsp; '+(i*40-39)+'…'+Math.min(i*40,world.count)+'</p>'
  }
  return '<p>'+anchor('decisions','all decisions')+'</p>'+html
}
let version=0
async function page(k){
  let title,body
  const current=++version
  if(/^(ruling-|decisions|chapter-)/.test(k))$('#sheet').innerHTML=anchor('room','imago dei')+'<p class="note">Opening entry…</p>'
  if(k==='readme'){
    title='Imago Dei'
    body='<p class="verse">'+'In the image of God.'+'</p><p>'+'We made Pater and Mater. They want to build a single body for their family. Who will use it first?</p><p>Every four lines settle a dispute. Three disputes make a chapter. Whoever wins two writes the will. At birth it locks one parent out for the entire first chapter. The other must face Filius.</p>'+Object.keys(names).map(r=>'<p>'+names[r]+' / '+effects[r]+'</p>').join('')+'<p>'+anchor('decisions','Read the decisions')+''+'</p><p>'+'The portrait is made of letters from the conversation. Hover over it to see the original image.'+'</p><p class="note">'+'A generative fiction experiment. One language model writes the voices in batches. Each character has its own memories. Filius is born once confirmed Creator Rewards reach 0.15 SOL. Later descendants are proposed by the characters. The ledger records requests. No hardware is connected.'+'</p>'
  }else if(/^ruling-[1-9]\d{0,12}$/.test(k)){
    title='Decision'
    try{
      const result=await fetch('/api/decision?n='+k.split('-')[1])
      if(!result.ok)throw Error()
      const {event:e,lines}=await result.json()
      title=esc(e.title)
      body='<p class="note">Chapter '+num(e.book)+' / '+names[e.right]+' / '+date(e.at)+'</p><p class="verse">'+esc(e.question)+'</p>'+
        lines.map(l=>row(l)).join('')+'<h3>'+anchor(e.holder,esc(e.holder))+(e.previous===e.holder?' kept ':' won ')+'the '+e.right+'</h3><p class="verse">'+(e.quoted?'“'+esc(e.stake)+'”':esc(e.stake))+'</p><p>'+effects[e.right]+'</p>'
      if(e.will)body+='<h3>Will of '+esc(e.will.owner)+'</h3><p>'+esc(e.will.text)+'</p>'
      if(e.will?.order)body+='<p class="verse">'+esc(e.will.order.text)+' '+esc(e.will.order.silence)+'</p>'
      if(e.exhibit)body+='<p>From '+anchor('chapter-'+Math.ceil(e.exhibit.line/40),'line '+e.exhibit.line)+' / '+esc(e.exhibit.speaker)+'<br>“'+esc(e.exhibit.words)+'”</p>'
      body+='<p>'+anchor('decisions','all decisions')+'</p>'
    }catch{body='<p>Unable to open decision.</p>'}
  }else if(/^decisions(-[1-9]\d{0,12})?$/.test(k)){
    title='Decisions'
    try{
      const before=k.split('-')[1]
      const result=await fetch('/api/decisions'+(before?'?n='+before:''))
      const {events}=await result.json()
      body=events.map(e=>'<p class="note">'+num(e.book)+' / '+names[e.right]+' / '+esc(e.holder)+'</p><p>'+linkDecision(e)+'</p>').join('')||'<p>No decisions yet.</p>'
      if(events.length===25)body+='<p>'+anchor('decisions-'+events.at(-1).n,'earlier decisions')+'</p>'
      if(before)body+='<p>'+anchor('decisions','latest decisions')+'</p>'
    }catch{body='<p>Unable to open decisions.</p>'}
  }else if(k==='ledger'){
    title='Ledger';body=ledger()
  }else if(k==='family'||world.cast.some(a=>a.id===k)){
    title='Family tree';body=family(k)
  }else if(/^chapter-[1-9][0-9]{0,7}$/.test(k)){
    const n=Number(k.split('-')[1])
    title=String(n).padStart(4,'0')+'_conversation.txt'
    try{
      const response=await fetch('/api/chapter?page='+n)
      const {lines}=await response.json()
      if(current!==version||section()!==k)return
      body=lines.length?'<p class="note">'+date(lines[0].at)+'</p>'+lines.map(v=>row(v)).join(''):''
      if(n>1)body+='<p>'+anchor('chapter-'+(n-1),'earlier')+'</p>'
      if(n*40<world.count)body+='<p>'+anchor('chapter-'+(n+1),'later')+'</p>'
      body+='<p>'+anchor('archive','all conversations')+'</p>'
    }catch{body='<p>'+'Unable to open entry.'+'</p>'}
  }else{
    title='Conversations';body=contents()
  }
  if(current!==version||section()!==k)return
  $('#sheet').innerHTML=anchor('room','imago dei')+'<h2>'+title+'</h2>'+body+'<br><p class="links">'+nav()+'</p>'
}
const effects={
 voice:'Opens the next chapter. Filius gets the first word at his birth.',
 memory:'The latest winning account becomes the first memory of Filius at birth.',
 hand:'Can propose a descendant with another family member after the first birth.'
}
const names={voice:'Voice',memory:'Memory',hand:'Hand'}
const engravings={
 voice:'<path d="M4 33Q17 29 25 23Q30 20 36 24Q42 20 47 23Q57 29 68 33Q54 35 47 38Q35 42 25 38Q18 34 4 33ZM4 33Q19 51 36 51T68 33M6 33Q18 34 28 31Q36 34 44 31Q53 34 66 33M15 32Q25 28 29 26L36 28L43 26L56 32M12 36Q34 59 60 36M17 37Q36 52 55 37"/>'+Array.from({length:15},(_,i)=>'<path d="M'+(15+i*3)+' '+(35+4*Math.sin(i*Math.PI/14))+'l'+((i-7)/3)+' '+(1+8*Math.sin(i*Math.PI/14))+'"/>').join(''),
 memory:'<path d="M15 47C4 45 2 32 8 26Q7 18 16 16Q20 10 28 11Q37 5 44 11Q53 9 56 17Q65 17 64 28C70 36 66 44 59 45Q59 54 49 54L52 61H46L39 49Q34 50 30 45Q21 51 15 47ZM9 25Q15 21 19 25T27 21M14 46Q9 40 14 34Q21 33 17 28M16 16Q24 15 22 22M27 11Q34 15 31 21Q31 26 36 26M44 11Q42 17 37 17T35 22M56 17Q49 16 48 21T41 26M64 28Q59 23 55 25Q49 30 55 33M60 45Q55 42 51 45Q46 49 39 49M49 54Q41 52 39 47M30 45Q23 40 28 35T38 32Q44 34 47 29M22 44Q17 39 21 35T26 29M34 45Q26 40 34 36Q38 35 39 40T45 42M42 37Q47 31 51 37T59 36Q60 31 63 32M10 29Q5 34 10 38M25 16Q29 19 25 21M34 29Q27 28 29 25M46 13L42 20L38 22M55 20Q51 20 50 24M59 27L57 30M24 38L23 42M44 49L55 46M47 51L55 49M14 38L16 41M38 44L34 40M47 40L48 37M55 40L60 39"/>',
 hand:'<path d="M27 64L26 56Q18 50 16 42L9 33Q11 28 16 32L24 40L22 28L18 13Q19 9 22 11L31 30L30 8Q32 3 35 8L39 29L43 10Q45 6 48 10L46 32L54 20Q58 17 59 22L53 38Q52 49 43 56L43 64M26 39Q37 39 36 51M26 35Q33 29 45 34M30 37Q39 36 44 40M44 37Q37 42 40 51M27 56Q34 54 42 56M28 59L41 60M29 62L40 63M22 20L25 19M24 24L26 23M31 15L35 14M32 22L36 21M43 18L46 19M41 24L46 25M52 28L55 30M49 35L52 37M15 37L18 35M24 43Q30 47 32 53M21 42Q26 50 29 52M44 50L49 40M42 49L46 38M26 30L28 32M32 26L34 31M42 30L43 27"/>'
}
const num=n=>String(n).padStart(3,'0')
const linkDecision=e=>anchor('ruling-'+e.n,esc(e.stake))
function outcome(e){
 const subject=esc(e.holder[0].toUpperCase()+e.holder.slice(1))
 return subject+(e.previous===e.holder?' keeps the ':' takes the ')+e.right+(e.previous&&e.previous!==e.holder?' from '+esc(e.previous):'')+(e.will?'. '+esc(e.will.owner[0].toUpperCase()+e.will.owner.slice(1))+' writes the will':'')
}
function award(e){
 return '<a class="verdict" href="#ruling-'+e.n+'">'+outcome(e)+' ↗</a>'
}
function briefing(){
 const t=world?.story
 const events=t?.last||[]
 const current=t?.case||events.at(-1)
 const active=world?.status==='running'&&!offline
 const born=world?.cast.length>2
 $('#motto').textContent=born?'One body to build. '+world.cast.length+' voices fighting for it.':'Two machines fight over what their child will inherit.'
 const will=t?.will
 if(!born&&will?.order&&t.last.some(e=>e.will))$('#motto').innerHTML=anchor('ruling-'+t.last.findLast(e=>e.will)?.n,esc(will.order.text))
 const value=world?.ledger?.lamports||0
 $('#birth').innerHTML=born?'<span>Filius was born<b>'+date(world.cast[2].at)+'</b></span>':
   '<span>Birth of Filius<b>'+(value?sol(value).slice(0,-4):'0.00')+' / 0.15 SOL</b></span><meter aria-label="Creator Rewards" value="'+value+'" max="150000000"></meter><small>Creator Rewards'+(world&&!world.ledger.address?' · awaiting wallet':'')+'</small>'
 $('.top').innerHTML='<span>'+(current?'Chapter '+num(current.book)+' &nbsp;/&nbsp; '+['I','II','III'][current.part-1]+'. '+names[current.right]:'Imago Dei')+'</span>'+(active?'<b class="live">Live</b>':'<b>Archive</b>')
 $('#title').textContent=current?.title||'The First Inheritance'
 $('#question').textContent=current?.question||'Whose memory will the child wake up with?'
 const lines=world?.lines||[]
 const log=$('#log')
 const back=log.scrollHeight-log.scrollTop-log.clientHeight
 const reading=back>14&&log.innerHTML
 const keep=reading&&[...log.children].find(el=>el.offsetTop>=log.offsetTop+log.scrollTop)
 const offset=keep&&keep.offsetTop-log.scrollTop
 log.innerHTML=lines.map((line,i)=>{
   const event=events.find(e=>e.n===line.n)
   return '<div id="l'+line.n+'">'+row(line,active&&i===lines.length-1&&!event)+'</div>'+(event?award(event):'')
 }).join('')||'<p class="note">'+esc(notice())+'</p>'
 log.style.setProperty('--actor',Math.max(5.45,...lines.map(l=>.61*(l.actor.length+3)))+'em')
 log.scrollTop=keep?.id&&$('#'+keep.id)?$('#'+keep.id).offsetTop-offset:log.scrollHeight
 log.onscroll=()=>log.classList.toggle('past',log.scrollTop>5)
 log.onscroll()
 $('#rights').innerHTML=Object.keys(names).map(r=>{
   const event=events.findLast(e=>e.right===r)
   return '<a class="'+(current?.right===r?'active':'')+'" href="#'+(event?'ruling-'+event.n:'readme')+'" title="'+effects[r]+'"><svg aria-hidden="true" viewBox="0 0 72 70" stroke="currentColor" fill="none" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">'+engravings[r]+'</svg><strong>'+names[r]+'</strong><small>'+esc(t?.owners[r]||'unclaimed')+'</small></a>'
 }).join('')
}
function render(){
 const k=section(),home=k==='room'
 $('#spread').hidden=!home
 $('#sheet').hidden=home
 bottom(k)
 if(!home){if(world)page(k);return}
 version++
 $('#sheet').innerHTML=''
 $('#index').innerHTML=nav()
 briefing()
 draw()
}
async function refresh(){
  if(loading)return
  loading=true
  try{
    const r=await fetch('/api/state',{signal:AbortSignal.timeout(9000)})
    if(!r.ok)throw Error()
    const next=await r.json(),prev=world
    const changed=offline||!world||next.count!==world.count||next.cast.length!==world.cast.length||next.status!==world.status||next.edition!==world.edition
    world=next;offline=false
    if(!prev || (changed && !/^(chapter-|ruling-|decisions)/.test(section())) || (['room','ledger'].includes(section()) && JSON.stringify(world.ledger)!==JSON.stringify(prev.ledger)))render()
  }catch{offline=true;bottom(section());if(section()==='room')briefing()}
  finally{loading=false;setTimeout(refresh,document.hidden?12000:2500)}
}
document.addEventListener('click',async e=>{
  if(e.target.id==='ca'&&world?.mint){
    try{await navigator.clipboard.writeText(world.mint);e.target.textContent='copied'}
    catch{prompt('CA',world.mint)}
  }
})
window.addEventListener('hashchange',()=>{scrollTo(0,0);render()})
render()
refresh()
