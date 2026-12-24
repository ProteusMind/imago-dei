import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { settings,serve } from '../server.js'
import { engine,createChild } from '../lib/engine.js'
import { openArchive } from '../lib/store.js'
import { makeModel,price,dayOf } from '../lib/model.js'
import { claimAmount,tracker } from '../lib/rewards.js'
const opts=settings({ENGINE_MODE:'active',OPENAI_API_KEY:'only-a-test'})
const db=()=>openArchive(null,'test')
const part={en:'lens',ru:'линза'}
let serial=0
function make(ctx){
 const seq=++serial
 return {title:'book '+seq,scenes:['voice','memory','hand'].map((right,i)=>({
    question:'who wins '+right+'?',holder:i===1?ctx.rival:ctx.lead,
    turns:[1,2,3,4].map(n=>right+' '+seq+' '+n)})),
 proposal:{...part,item:'camera'},
 birth:{name:'oculus',other:ctx.cast.find(c=>c.id!==(ctx.rights.hand||ctx.lead)).id,...part}}
}
test('two founders, one funded birth, then model-driven children, memories and proposals',async()=>{
 let now=0
 const store=db(),e=engine(store,{...opts,address:'a'},make,()=>now)
 await e.tick();assert.equal(e.snapshot().cast.length,2)
 for(now=1000;now<30000;now+=1000)await e.tick()
 assert.equal(e.snapshot().cast.length,2)
 store.sync('a',{},[{signature:'s1',at:now,lamports:150000000}])
 await e.tick();assert.equal(e.snapshot().cast[2].at,30000)
 assert.equal(e.snapshot().cast[2].memories[0].from,'pater')
 for(;now<150000;now+=1000)await e.tick()
 const s=e.snapshot()
 assert.equal(s.cast.length,4)
 assert.equal(s.proposals.length,1)
 assert.equal(s.cast[3].id,'oculus')
 assert.ok(s.cast[3].traits.every(v=>v>=0&&v<=100))
 for(const name of ['filius','<img>','ledger'])assert.equal(createChild(s.cast,'mater',{...part,name,other:'pater'},now),null)
 assert.deepEqual(store.chapter(1).map(l=>l.n),Array.from({length:s.count},(_,i)=>i+1))
})
test('a slow provider never starts parallel generation',async()=>{
 let resolve,calls=0
 const e=engine(db(),opts,ctx=>new Promise(r=>{calls++;resolve=()=>r(make(ctx))}))
 const first=e.tick()
 await e.tick();await e.tick();resolve();await first
 assert.equal(calls,1)
})
test('disk restart restores world and queue; separate archives share daily cap',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'imago-'))
 try{
 let d=openArchive(dir,'a')
 await engine(d,opts,make).tick()
 assert.equal(d.reserve('day',50,65,2),true)
 d.close();d=openArchive(dir,'a')
 assert.equal(d.load().pending.length,11)
 assert.equal(d.recent()[0].n,1)
 d.close();d=openArchive(dir,'b')
 assert.equal(d.reserve('day',20,65,2),false)
 assert.equal(d.load(),null)
 assert.equal(d.reserve('tomorrow',20,65,2),true)
 d.close()
 }finally{rmSync(dir,{recursive:true})}
})
test('meter reconciles usage and blocks calls at cap, including unreconciled timeouts',async()=>{
 const d=db()
 let calls=0
 const model=makeModel(d,{...opts,maxCalls:1},async()=>{
  calls++;return Response.json({status:'completed',usage:{input_tokens:200,output_tokens:100},output:[{content:[{type:'output_text',text:'{}'}]}]})
 })
 await model({},0)
 assert.equal(d.usage(dayOf(0)).micro,price(200,100))
 await assert.rejects(model({},0),/daily_limit/)
 assert.equal(calls,1)
 await assert.rejects(makeModel(d,opts,async()=>{throw Error('timeout')})({},86400000))
 assert.ok(d.usage(dayOf(86400000)).micro>0)
 await assert.rejects(makeModel(d,{...opts,limit:1})({},0),/daily_limit/)
 assert.throws(()=>settings({DAILY_USD_LIMIT:'2.1'}))
})
test('unknown actor, missing English text and empty response cannot publish',async()=>{
 const e=engine(db(),opts,()=>({lines:[{actor:'fake',...part},{actor:'pater',en:'тест'}]}))
 await e.tick()
 assert.equal(e.snapshot().status,'invalid_output')
 assert.equal(e.snapshot().count,0)
})
test('read-only HTTP, no keys or preview interaction, chronological API',async t=>{
 const app=serve(db(),opts,make)
 await app.family.tick()
 await new Promise(r=>app.http.listen(0,'127.0.0.1',r))
 t.after(()=>app.stop())
 const call=path=>fetch('http://127.0.0.1:'+app.http.address().port+path)
 assert.equal((await call('/healthz')).status,200)
 assert.equal((await call('/.env')).status,404)
 const html=await (await call('/')).text()
 assert.match(html,/data:image\/webp;base64,/)
 assert.doesNotMatch(await (await call('/app.js')).text(),/alone|nickname|interactive draft|model usage today|pending reservations|расходы модели|world.usage|imago.language|id="lang"|[а-яё]/i)
 const response=await call('/api/state')
 assert.equal(response.headers.get('access-control-allow-origin'),'*')
 assert.equal((await call('/api/chapter?page=1')).headers.get('access-control-allow-origin'),'*')
 assert.equal((await call('/')).headers.get('access-control-allow-origin'),null)
 assert.equal(response.headers.get('access-control-allow-credentials'),null)
 const state=await response.json()
 assert.equal(state.lines.length,1)
 assert.equal('usage' in state,false)
 assert.equal('model' in state,false)
 assert.equal(state.ledger.status,'awaiting_wallet')
 assert.ok(!JSON.stringify(state).includes('only-a-test'))
 assert.equal((await call('/api/chapter?page=-1')).status,400)
 assert.equal((await (await call('/api/chapter?page=1')).json()).lines.length,1)
})
function encode(hex){
 let n=BigInt('0x'+hex),v=''
 while(n){v='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n%58n)]+v;n/=58n}
 return v
}
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const amm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const sol='So11111111111111111111111111111111111111112'
function sample(){
 return {transaction:{message:{accountKeys:['a','vault'],instructions:[{accounts:['a','vault'],programId:pump,data:encode('1416567bc61cdb84')}]}},
 meta:{preBalances:[1000,1000],postBalances:[1095,900],fee:5}}
}
test('native vault amount, fee payer correction, irrelevant transfers and duplicates',async()=>{
 const tx=sample()
 assert.equal(claimAmount(tx,'a'),100)
 assert.equal(claimAmount(tx,'other'),0)
 assert.equal(claimAmount({...tx,meta:{err:'failed'}},'a'),0)
 const d=db()
 const tr=tracker(d,{address:'a',helius:'fake'},0,async(_url,{body})=>Response.json({result:JSON.parse(body).method==='getTransaction'?tx:[{signature:'test',blockTime:10}]}))
 await tr.tick();await tr.tick()
 assert.equal(tr.ledger().lamports,100)
 tx.transaction.message.instructions[0].programId='other'
 assert.equal(claimAmount(tx,'a'),0)
})
test('Pump v2 and PumpSwap receipts require real WSOL accounts owned by the recipient',()=>{
 for(const isSwap of [false,true]){
 const tx=sample(),m=tx.transaction.message
 m.accountKeys=['a','vault','source','dest']
 m.instructions=[isSwap?{programId:amm,data:encode('a039592ab58b2b42'),accounts:[sol,'token','a','vault','source','dest']}:
 {programId:pump,data:encode('cf118af204221338'),accounts:['a','dest','vault','source']}]
 tx.meta.preTokenBalances=[{accountIndex:2,mint:sol,owner:'vault'},{accountIndex:3,mint:sol,owner:'a'}]
 tx.meta.preBalances=tx.meta.postBalances
 tx.meta.innerInstructions=[{index:0,instructions:[{programId:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',parsed:{type:'transferChecked',info:{source:'source',destination:'dest',tokenAmount:{amount:'120'}}}}]}]
 assert.equal(claimAmount(tx,'a'),120)
 tx.meta.preTokenBalances[1].owner='other'
 assert.equal(claimAmount(tx,'a'),0)
 }
})

test('time, other wallets, duplicate receipts and even 149999999 lamports do not trigger birth',async()=>{
 let at=0
 const d=db(),o={...opts,address:'target'}
 const build=()=>engine(d,o,make,()=>at)
 const e=build()
 await e.tick()
 at=86400000
 await e.tick()
 assert.equal(e.snapshot().cast.length,2)
 const credit=(address,signature,lamports)=>d.sync(address,{},[{signature,lamports,at}])
 credit('other','a',500000000)
 credit('target','b',149999999)
 credit('target','b',149999999)
 await e.tick()
 assert.equal(e.snapshot().cast.length,2)
 assert.equal(e.snapshot().capacity,2)
 credit('target','c',1)
 await e.tick()
 assert.equal(e.snapshot().cast[2].trigger.lamports,150000000)
 assert.equal(e.snapshot().cast[2].id,'filius')
 const after=build()
 credit('target','d',150000000)
 await after.tick()
 assert.equal(after.snapshot().cast.filter(c=>c.id==='filius').length,1)
})
test('crossing the threshold while generation is in flight discards the obsolete scene',async()=>{
 const d=db()
 let resolve
 const e=engine(d,{...opts,address:'target'},ctx=>new Promise(done=>{resolve=()=>done(make(ctx))}))
 const old=e.tick()
 await Promise.resolve()
 d.sync('target',{},[{signature:'one',at:0,lamports:151000000}])
 await e.tick();resolve();await old
 assert.equal(e.snapshot().cast.length,3)
 assert.equal(e.snapshot().count,0)
})

test('every four lines award a right, archive the evidence and enforce the will on birth',async()=>{
 let now=0
 const d=db(),options={...opts,address:'a'}
 const build=()=>engine(d,options,make,()=>now)
 let e=build()
 for(let i=1;i<=12;i++){
   await e.tick()
   assert.equal(d.decisions(100).length,Math.floor(i/4))
   if(i===6){e.stop();e=build()}
   now+=7000
 }
 const state=e.snapshot()
 assert.deepEqual(state.story.owners,{voice:'pater',memory:'mater',hand:'pater'})
 assert.equal(state.story.will.owner,'pater')
 assert.equal(d.decision(8).lines.length,4)
 for(const event of d.decisions(100)){
   const quote=d.decision(event.n).lines.findLast(l=>l.actor===event.holder)
   assert.equal(event.stake,quote.en)
 }
 assert.deepEqual(d.decisions(12).map(x=>x.n),[8,4])
 assert.equal(d.load().pending[0].actor,'pater')
 d.sync('a',{},[{signature:'s1',at:now,lamports:150000000}])
 await e.tick()
 const born=e.snapshot()
 assert.equal(born.lines.at(-1).actor,'filius')
 assert.equal(born.cast[2].memories[0].en,d.decision(8).event.stake)
 assert.equal(born.cast[2].inheritance.source,12)
})
test('a repeated exchange or invented winner cannot award a right',async()=>{
 for(const mutate of [s=>s.holder='filius',s=>s.turns.fill('say that again')]){
  const d=db()
  const e=engine(d,opts,ctx=>{const out=make(ctx);mutate(out.scenes[2]);return out})
  await e.tick()
  assert.equal(e.snapshot().count,0)
  assert.deepEqual(d.decisions(12),[])
 }
})

test('the will locks out one parent for the entire birth chapter, even on restart',async()=>{
 for(const order of ['accuse','disown','summon']){
   let now=0
   const d=db(),run=()=>engine(d,{...opts,address:'a'},ctx=>({...make(ctx),order}),()=>now)
   let e=run()
   for(let i=0;i<12;i++){await e.tick();now+=7000}
   const w=e.snapshot().story.will.order
   assert.equal(w.target,order==='summon'?'pater':'mater')
   d.sync('a',{},[{signature:'s1',at:now,lamports:150000000}])
   for(let i=0;i<12;i++){
     if(i===4){e.stop();e=run()}
     await e.tick();now+=7000
   }
   const {lines}=e.snapshot()
   assert.equal(lines.length,12)
   assert.equal(lines[0].actor,'filius')
   assert.ok(lines.every(l=>l.actor!==w.excluded))
 }
})

test('when an old line is repeated, change the brief and retry without losing a scene',async()=>{
 let now=0,calls=0
 const d=db()
 const e=engine(d,opts,ctx=>{
   const out=make(ctx)
   calls++
   if(calls===2)out.scenes[1].turns[2]=d.recent()[0].en
   if(calls===3){assert.ok(ctx.retry);assert.deepEqual(ctx.previous,[]);assert.equal(ctx.exhibit,null)}
   return out
 },()=>now)
 for(let i=0;i<12;i++){await e.tick();now+=7000}
 assert.equal(e.snapshot().status,'invalid_output')
 await e.tick()
 assert.equal(e.snapshot().status,'running')
 assert.equal(e.snapshot().count,13)
 assert.equal(d.decisions(100).length,3)
})
