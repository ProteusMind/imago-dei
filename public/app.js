
const $=q=>document.querySelector(q)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

let ru=false,world=null,offline=false,loading=false
const l=(a,b)=>ru?b:a
try{ru=localStorage.getItem('imago.language')==='ru'}catch{}
const local=o=>esc(ru?o.ru:o.en)
const anchor=(hash,content)=>'<a href="#'+hash+'">'+content+'</a>'
const date=ms=>new Date(ms).toISOString().replace('T',' ').slice(0,19)+' UTC'
const sol=n=>(n/1e9).toFixed(9).replace(/0{1,5}$/,'')+' SOL'
const section=()=>location.hash.slice(1)||'room'
const caption=()=>l('Two machines made a child. All three want a body.','Две машины создали ребёнка. Все трое хотят обрести тело.')
function draw(){
 const im=$('img');if(!im.naturalWidth)return;
 const c=$('canvas'),ctx=c.getContext('2d'),src=document.createElement('canvas')
 src.width=140;src.height=86;const a=src.getContext('2d',{willReadFrequently:true})
 a.drawImage(im,0,0,im.naturalWidth,im.naturalHeight*.92,0,0,140,86)
 let rgb=a.getImageData(0,0,140,86).data
 ctx.clearRect(0,0,c.width,c.height);ctx.textBaseline='top';ctx.font='bold 13px monospace'
 let str=(world?.lines.length?world.lines.map(t=>t.actor+' '+(ru?t.ru:t.en)).join(' '):caption())+' '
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
function nav(){return [['readme','readme.txt'],['family',l('family tree','родословная')],['archive',l('conversations','разговоры')],['ledger',l('ledger','расходы')]].map(([k,t])=>'<a href="#'+k+'">'+t+'</a>').join('')+'<button id="lang">'+l('ru','en')+'</button>'}
function row(line,cursor=false){
  const who=esc(line.actor),css=who==='filius'?'child':''
  return '<div class="entry"><a class="who '+css+'" href="#'+who+'">&lt;'+who+'&gt;</a><p class="'+css+(cursor?' last':'')+'">'+local(line)+'</p></div>'
}
function notice(){
  if(offline)return l('connection lost, retrying','связь прервалась, повторяем запрос')
  if(!world)return l('opening the archive…','открываем архив…')
  const label={
    paused:l('paused','пауза'),daily_limit:l('daily limit reached. resumes at midnight UTC','дневной лимит исчерпан. продолжение в полночь UTC'),
    starting:l('waiting for the first words','ждём первых слов'),running:''
  }
  return label[world.status]??l('generation interrupted, retrying','генерация прервана, повторяем запрос')
}
function bottom(k){
  const links=[]
  if(k!=='room')links.push(anchor('room',l('return to the conversation','вернуться к разговору')))
  if(world?.handle)links.push('<a href="https://x.com/'+esc(world.handle)+'">X</a>')
  if(world?.mint){
    const mint=esc(world.mint)
    links.push('<button id="ca" title="'+mint+'">'+mint.slice(0,5)+'…'+mint.slice(-5)+' / '+l('copy CA','копировать CA')+'</button>')
    links.push('<a href="https://pump.fun/coin/'+mint+'">pump.fun</a>')
  }
  if(notice())links.push(notice())
  if(k==='room'&&world?.count)links.push(anchor('archive',l('all conversations','все разговоры')))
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
    parts.push('<h3>'+esc(p.id)+' / '+local(p)+parents+'</h3><p>'+esc(ru?p.voiceRu:p.voice)+'</p>')
    if(p.memories.length)parts.push('<p class="verse">“'+local(p.memories.at(-1))+'”</p>')
    if(k===p.id){
      parts.push('<p class="note">'+date(p.at)+' / '+l('generation ','поколение ')+p.gen+'</p>')
      parts.push('<p>'+l('curiosity, empathy, independence','любопытство, эмпатия, самостоятельность')+'<br>'+p.traits.join(' / ')+'</p>')
      for(const m of p.memories.slice(0,-1).reverse())parts.push('<p>'+local(m)+(m.from?' / '+link(m.from):'')+'</p>')
    }
  }
  return parts.join('')
}
function ledger(){
  const b=world.ledger, u=world.usage
  let html=b.address?'<p>Creator Rewards &nbsp; '+sol(b.lamports)+'</p><p class="note">'+
    l('Direct SOL and WSOL claims to this wallet since ','Прямые клеймы SOL и WSOL на этот кошелёк с ')+date(world.created)+'. '+
    l('May include other mints.','Могут относиться к нескольким монетам.')+'<br><a href="https://solscan.io/account/'+b.address+'">'+b.address.slice(0,8)+'…'+b.address.slice(-8)+'</a></p>':
    '<p>'+l('Waiting for the creator wallet.','Ожидаем адрес кошелька Creator Rewards.')+'</p>'
  if(b.address&&b.status!=='ready')html+='<p>'+l('Tracker','Трекер')+' / '+esc(b.status)+'</p>'
  html+='<h3>'+l('model usage today / UTC','расходы модели за сегодня / UTC')+'</h3><p>'+esc(world.model)+' &nbsp; $'+(u.micro/1e6).toFixed(4)+' / $'+(u.limit/1e6).toFixed(2)+'</p><p class="note">'+l('Includes pending reservations. Billed separately from the wallet.','Включая резерв на запросы. Оплачивается отдельно от кошелька.')+'</p>'
  html+='<h3>'+l('proposals / no payments','предложения / без оплаты')+'</h3>'
  if(!world.proposals.length)html+='<p>'+l('No requests yet.','Заявок пока нет.')+'</p>'
  for(const p of world.proposals.toReversed())html+='<p>'+anchor(p.actor,esc(p.actor))+' / '+esc(p.item)+'<br>'+local(p)+'</p>'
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
  return html||'<p>'+notice()+'</p>'
}
let version=0
async function page(k){
  let title,body
  const current=++version
  if(k==='readme'){
    title='Imago Dei'
    body='<p class="verse">'+l('In the image of God.','По образу Божьему.')+'</p><p>'+l('We made Pater and Mater. They want to build a single body for their family. Who will use it first?','Мы создали Патера и Матер. Они хотят собрать одно тело на всю семью. Кто первым им воспользуется?')+'</p><p>'+l('The portrait is made of letters from the conversation. Hover over it to see the original image.','Портрет сложен из букв разговора. Наведи курсор, чтобы увидеть исходное изображение.')+'</p><p class="note">'+l('A generative fiction experiment. One language model writes the voices in batches. Each character has its own memories. The first birth is scheduled. Later descendants are proposed by the characters. The ledger records requests. No hardware is connected.','Эксперимент с вымышленными персонажами. Одна языковая модель пишет реплики сериями. У каждого своя память. Первое рождение запланировано, следующих потомков предлагают персонажи. Журнал фиксирует заявки. Оборудование не подключено.')+'</p>'
  }else if(k==='ledger'){
    title=l('Ledger','Расходы');body=ledger()
  }else if(k==='family'||world.cast.some(a=>a.id===k)){
    title=l('Family tree','Родословная');body=family(k)
  }else if(/^chapter-[1-9][0-9]{0,7}$/.test(k)){
    const n=Number(k.split('-')[1])
    title=String(n).padStart(4,'0')+'_conversation.txt'
    try{
      const response=await fetch('/api/chapter?page='+n)
      const {lines}=await response.json()
      if(current!==version||section()!==k)return
      body=lines.length?'<p class="note">'+date(lines[0].at)+'</p>'+lines.map(v=>row(v)).join(''):''
      if(n>1)body+='<p>'+anchor('chapter-'+(n-1),l('earlier','раньше'))+'</p>'
      if(n*40<world.count)body+='<p>'+anchor('chapter-'+(n+1),l('later','позже'))+'</p>'
      body+='<p>'+anchor('archive',l('all conversations','все разговоры'))+'</p>'
    }catch{body='<p>'+l('Unable to open entry.','Не удалось открыть запись.')+'</p>'}
  }else{
    title=l('Conversations','Разговоры');body=contents()
  }
  $('#sheet').innerHTML=anchor('room','imago dei')+'<h2>'+title+'</h2>'+body+'<br><p class="links">'+nav()+'</p>'
}
function render(){
  const k=section(),home=k==='room'
  document.documentElement.lang=ru?'ru':'en'
  $('#front').hidden=$('#text').hidden=!home
  $('#sheet').hidden=home
  bottom(k)
  if(!home){$('#index').innerHTML='';if(world)page(k);return}
  $('#sheet').innerHTML=''
  $('#motto').textContent=world?.cast.length===2?l('Two machines are about to have a child.','Две машины готовятся к рождению ребёнка.'):
    world?.cast.length>3?l('Two machines started a family. They have one body to build.','Две машины создали семью. Им предстоит собрать одно тело.') : caption()
  $('#index').innerHTML=nav()
  const lines=world?.lines??[]
  const follow=scrollY>0&&window.innerHeight+scrollY>=document.documentElement.scrollHeight-64
  $('#text').innerHTML=lines.map((o,i)=>row(o,i===lines.length-1)).join('')
  draw()
  if(follow)window.scrollTo(0,document.documentElement.scrollHeight)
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
    if(!prev||changed&&!section().startsWith('chapter-')||section()==='ledger'&&JSON.stringify([world.ledger,world.usage])!==JSON.stringify([prev.ledger,prev.usage]))render()
  }catch{offline=true;bottom(section())}
  finally{loading=false;setTimeout(refresh,document.hidden?12000:2500)}
}
document.addEventListener('click',async e=>{
  if(e.target.id==='lang'){
    ru=!ru
    try{localStorage.setItem('imago.language',ru?'ru':'en')}catch{}
    render()
  }
  if(e.target.id==='ca'&&world?.mint){
    try{await navigator.clipboard.writeText(world.mint);e.target.textContent=l('copied','скопировано')}
    catch{prompt('CA',world.mint)}
  }
})
window.addEventListener('hashchange',()=>{scrollTo(0,0);render()})
render()
refresh()
